mod flight;
mod navigation;
mod store;
mod terrain;
mod video;

use axum::{
    body::Bytes,
    extract::{
        ws::{Message, WebSocket},
        State, WebSocketUpgrade,
    },
    http::StatusCode,
    response::{IntoResponse, Response},
    routing::get,
    Router,
};
use std::{
    collections::{BTreeMap, VecDeque},
    sync::{Arc, Mutex},
    time::Duration,
};
use tokio::sync::{broadcast, watch, Semaphore};
use tokio::task::JoinSet;
use tokio::time::{interval, timeout, Instant, MissedTickBehavior};

const LIMIT: usize = 32;
const TRAVEL: u8 = 9;
const JUMP: u8 = 11;
const FLIGHT: u8 = 13;
// The shortest flight is 520 ms. Leave room for arrival jitter between two
// ground jumps while rejecting duplicate inputs sent in the same burst.
const JUMP_INTERVAL: Duration = Duration::from_millis(400);
// Limit catch-up to 400 ms. Supersede old commands if WebSocket stalls.
const INPUT_BACKLOG: usize = 12;
use navigation::Navigation;

#[derive(Clone, Copy, Debug, PartialEq)]
enum Command {
    Walk([i8; 2]),
    Fly(flight::Input),
}

#[derive(Default)]
struct SequencedInput {
    received: u16,
    acknowledged: u16,
    queue: VecDeque<(u16, Command)>,
    last_jump: Option<Instant>,
}

impl SequencedInput {
    fn enqueue(&mut self, seq: u16, command: Command) -> bool {
        if seq != self.received.wrapping_add(1) {
            return false;
        }
        self.received = seq;
        if self.queue.len() == INPUT_BACKLOG {
            self.acknowledged = self.queue.pop_front().unwrap().0;
        }
        self.queue.push_back((seq, command));
        true
    }

    fn take(&mut self) -> Option<Command> {
        let (seq, command) = self.queue.pop_front()?;
        self.acknowledged = seq;
        Some(command)
    }
}

#[derive(Default)]
struct Player {
    x: i32,
    z: i32,
    axes: [i8; 2],
    last_input: Option<Instant>,
    sequenced: Option<SequencedInput>,
    flight: Option<flight::State>,
    speed: i16,
    takeoff_point: Option<(i32, i32)>,
}

impl Player {
    fn advance(&mut self, nav: &Navigation, space: &flight::Space) -> bool {
        let (command, acknowledged) = if let Some(input) = &mut self.sequenced {
            let Some(command) = input.take() else {
                self.speed = 0;
                return false;
            };
            (command, true)
        } else {
            if self
                .last_input
                .is_none_or(|t| t.elapsed() > Duration::from_millis(450))
            {
                self.axes = [0, 0];
            }
            (Command::Walk(self.axes), false)
        };
        let axes = match command {
            Command::Fly(input) => {
                let mut pos = (self.x, self.z);
                let was_grounded = self.flight.is_none_or(|state| state.mode == 0);
                flight::advance(&mut pos, &mut self.flight, space, input, self.speed * 4 / 5);
                if self.flight.is_some_and(|state| state.mode != 0) {
                    if was_grounded {
                        self.takeoff_point = Some((self.x, self.z));
                    }
                } else {
                    self.takeoff_point = None;
                }
                self.speed = 0;
                (self.x, self.z) = pos;
                return true;
            }
            Command::Walk(axes) => axes,
        };
        if self.flight.is_some_and(|f| f.mode != 0) {
            return acknowledged;
        }
        let [x, z] = axes.map(f64::from);
        if x == 0.0 && z == 0.0 {
            self.speed = 0;
            return acknowledged;
        }
        let scale = (500.0 / 30.0) / x.hypot(z).max(127.0);
        let (next_x, next_z) = nav.advance(
            self.x,
            self.z,
            (x * scale).round() as i32,
            (z * scale).round() as i32,
        );
        let changed = (self.x, self.z) != (next_x, next_z);
        self.speed =
            (f64::from(next_x - self.x).hypot(f64::from(next_z - self.z)) * 30.0).round() as i16;
        if changed {
            self.flight = None;
        }
        (self.x, self.z) = (next_x, next_z);
        changed || acknowledged
    }

    fn position_for_save(&self) -> (i32, i32) {
        self.takeoff_point.unwrap_or((self.x, self.z))
    }
}

#[derive(Default)]
struct Frame {
    legacy: Bytes,
    tick: u32,
    acknowledgments: Vec<(i32, u16)>,
    flight: Vec<u8>,
}

impl Frame {
    fn packet(&self, id: i32, sequenced: bool, flight: bool) -> Bytes {
        if !sequenced {
            return self.legacy.clone();
        }
        let ack = self
            .acknowledgments
            .binary_search_by_key(&id, |&(id, _)| id)
            .map_or(0, |i| self.acknowledgments[i].1);
        let extended = flight && !self.flight.is_empty();
        let mut bytes = Vec::with_capacity(
            self.legacy.len() + if extended { 7 + self.flight.len() } else { 6 },
        );
        bytes.push(if extended { FLIGHT } else { 8 });
        bytes.extend_from_slice(&self.tick.to_le_bytes());
        bytes.extend_from_slice(&ack.to_le_bytes());
        if extended {
            bytes.push(((self.legacy.len() - 1) / 12) as u8);
        }
        bytes.extend_from_slice(&self.legacy[1..]);
        if extended {
            bytes.extend_from_slice(&self.flight);
        }
        bytes.into()
    }
}

#[derive(Default)]
struct Room {
    players: BTreeMap<i32, Player>,
    dirty: bool,
    tick: u32,
}

impl Room {
    fn jump(&mut self, id: i32, now: Instant) -> Option<Bytes> {
        let player = self.players.get_mut(&id)?;
        if player.flight.is_some_and(|f| f.mode != 0) {
            return None;
        }
        let input = player.sequenced.as_mut()?;
        if input
            .last_jump
            .is_some_and(|last| now.duration_since(last) < JUMP_INTERVAL)
        {
            return None;
        }
        input.last_jump = Some(now);
        let mut packet = [JUMP; 9];
        packet[1..5].copy_from_slice(&id.to_le_bytes());
        packet[5..9].copy_from_slice(&self.tick.to_le_bytes());
        Some(Bytes::copy_from_slice(&packet))
    }

    fn travel(&mut self, id: i32, route: u8, nav: &Navigation) -> Option<((i32, i32), u16)> {
        let (x, z) = navigation::arrival(route)?;
        let player = self.players.get_mut(&id)?;
        let input = player.sequenced.as_mut()?;
        (player.x, player.z) = nav.recover(x, z);
        player.flight = None;
        player.speed = 0;
        player.takeoff_point = None;
        input.queue.clear();
        input.acknowledged = input.received;
        self.dirty = true;
        Some(((player.x, player.z), input.acknowledged))
    }

    fn snapshot(&self) -> Arc<Frame> {
        let mut bytes = Vec::with_capacity(1 + self.players.len() * 12);
        bytes.push(2);
        let mut acknowledgments = Vec::new();
        let mut flight = Vec::new();
        for (id, player) in &self.players {
            bytes.extend(id.to_le_bytes());
            bytes.extend(player.x.to_le_bytes());
            bytes.extend(player.z.to_le_bytes());
            if let Some(state) = player.flight {
                state.pack(*id, &mut flight);
            }
            if let Some(input) = &player.sequenced {
                acknowledgments.push((*id, input.acknowledged));
            }
        }
        Arc::new(Frame {
            legacy: bytes.into(),
            tick: self.tick,
            acknowledgments,
            flight,
        })
    }
}

#[derive(Clone)]
struct Realm {
    room: Arc<Mutex<Room>>,
    db: Arc<store::Store>,
    frames: watch::Receiver<Arc<Frame>>,
    jumps: broadcast::Sender<Bytes>,
    navigation: Arc<Navigation>,
    terrain: Arc<terrain::TerrainEvents>,
    slots: Arc<Semaphore>,
    // Serialize admission with final saving so a refresh sees the last position.
    admission: Arc<tokio::sync::Mutex<()>>,
}

pub fn router() -> Router {
    let room = Arc::new(Mutex::new(Room::default()));
    let (publish, frames) = watch::channel(Arc::new(Frame::default()));
    let (jumps, _) = broadcast::channel(LIMIT * 2);
    let world = Arc::clone(&room);
    let navigation = Arc::new(Navigation::load());
    let nav = Arc::clone(&navigation);
    let flight_space = flight::Space::load();
    tokio::spawn(async move {
        let mut clock = interval(Duration::from_nanos(1_000_000_000 / 30));
        clock.set_missed_tick_behavior(MissedTickBehavior::Skip);
        let mut phase = 0;
        loop {
            clock.tick().await;
            let mut room = world.lock().unwrap();
            let mut moved = false;
            for p in room.players.values_mut() {
                moved |= p.advance(&nav, &flight_space);
            }
            room.tick = room.tick.wrapping_add(1);
            room.dirty |= moved;
            phase = (phase + 1) % 3;
            if phase == 0 && room.dirty {
                publish.send_replace(room.snapshot());
                room.dirty = false;
            }
        }
    });
    Router::new()
        .route("/alpha/play", get(upgrade))
        .with_state(Realm {
            room,
            db: Arc::default(),
            frames,
            jumps,
            navigation,
            terrain: Arc::default(),
            slots: Arc::new(Semaphore::new(LIMIT)),
            admission: Arc::default(),
        })
}

async fn upgrade(State(realm): State<Realm>, ws: WebSocketUpgrade) -> Response {
    let Ok(slot) = realm.slots.clone().try_acquire_owned() else {
        return StatusCode::SERVICE_UNAVAILABLE.into_response();
    };
    ws.max_message_size(64)
        .max_frame_size(64)
        .on_upgrade(move |socket| async move {
            play(socket, realm).await;
            drop(slot);
        })
}

async fn send(socket: &mut WebSocket, bytes: Bytes) -> bool {
    matches!(
        timeout(Duration::from_secs(3), socket.send(Message::Binary(bytes))).await,
        Ok(Ok(()))
    )
}

fn travel_reply(request: [u8; 2], arrival: Option<((i32, i32), u16)>) -> Bytes {
    let [lo, hi] = request;
    let Some(((x, z), ack)) = arrival else {
        return Bytes::copy_from_slice(&[TRAVEL, lo, hi, 1]);
    };
    let mut bytes = Vec::with_capacity(14);
    bytes.extend_from_slice(&[TRAVEL, lo, hi, 0]);
    bytes.extend_from_slice(&x.to_le_bytes());
    bytes.extend_from_slice(&z.to_le_bytes());
    bytes.extend_from_slice(&ack.to_le_bytes());
    bytes.into()
}

async fn save_position(db: &store::Store, id: i32, pos: (i32, i32)) -> bool {
    matches!(
        timeout(Duration::from_secs(3), db.save(id, pos)).await,
        Ok(Ok(()))
    )
}

async fn play(mut socket: WebSocket, mut realm: Realm) {
    let Ok(Some(Ok(Message::Binary(key)))) = timeout(Duration::from_secs(6), socket.recv()).await
    else {
        return;
    };
    if !matches!(key.len(), 33 | 34) || !matches!(key[0], 1 | 7) {
        return;
    }
    let sequenced = key[0] == 7;
    let destination = if let Some(&route) = key.get(33) {
        let Some(point) = navigation::arrival(route) else {
            return;
        };
        Some(point)
    } else {
        None
    };
    let admission = realm.admission.lock().await;
    let identity = timeout(Duration::from_secs(5), realm.db.identify(&key[1..33])).await;
    let Ok(Ok(guest)) = identity else {
        drop(admission);
        let _ = send(&mut socket, Bytes::from_static(&[4, 1])).await;
        return;
    };
    let id = guest.id;
    let (x, z) = guest.position;
    let first = {
        let mut room = realm.room.lock().unwrap();
        if let std::collections::btree_map::Entry::Vacant(slot) = room.players.entry(id) {
            let (target_x, target_z) = destination.unwrap_or((x, z));
            let (x, z) = realm.navigation.recover(target_x, target_z);
            slot.insert(Player {
                x,
                z,
                sequenced: sequenced.then(SequencedInput::default),
                ..Player::default()
            });
            room.dirty = true;
            realm.frames.borrow_and_update();
            Some(room.snapshot())
        } else {
            None
        }
    };
    drop(admission);
    let Some(first) = first else {
        let _ = send(&mut socket, Bytes::from_static(&[4, 2])).await;
        return;
    };
    let mut hello = vec![1];
    hello.extend(id.to_le_bytes());
    let mut saved = (x, z);
    let mut saves = JoinSet::new();
    let mut video_saves = JoinSet::new();
    let mut jumps = realm.jumps.subscribe();
    if send(&mut socket, hello.into()).await
        && (!sequenced || send(&mut socket, Bytes::from_static(&[10, 1])).await)
        && (!sequenced || send(&mut socket, Bytes::from_static(&[JUMP, 1])).await)
        && (!sequenced || send(&mut socket, video::loaded(guest.video_settings)).await)
        && (!sequenced || send(&mut socket, Bytes::from_static(&[FLIGHT, 1])).await)
        && send(&mut socket, first.packet(id, sequenced, false)).await
    {
        let mut surface = realm.terrain.subscribe();
        surface.mark_changed();
        let mut flush = interval(Duration::from_secs(10));
        let mut window = Instant::now();
        let mut count = 0;
        let mut wants_flight = false;
        loop {
            tokio::select! {
                incoming = socket.recv() => {
                    let Some(Ok(Message::Binary(data))) = incoming else {break};
                    if window.elapsed() >= Duration::from_secs(1) {window = Instant::now(); count = 0;}
                    count += 1;
                    if count > 90 {break}
                    match data[..] {
                        [2,dx,dz] if !sequenced => {
                            let mut room = realm.room.lock().unwrap();
                            let p = room.players.get_mut(&id).unwrap();
                            p.axes = [dx as i8, dz as i8];
                            p.last_input = Some(Instant::now());
                        }
                        [8,lo,hi,dx,dz] if sequenced => {
                            let seq = u16::from_le_bytes([lo, hi]);
                            let mut room = realm.room.lock().unwrap();
                            let input = room.players.get_mut(&id).unwrap().sequenced.as_mut().unwrap();
                            if !input.enqueue(seq, Command::Walk([dx as i8, dz as i8])) {break;}
                        }
                        [FLIGHT] if sequenced && !wants_flight => {
                            wants_flight = true;
                            let frame = {
                                let room = realm.room.lock().unwrap();
                                realm.frames.borrow_and_update();
                                room.snapshot()
                            };
                            if !send(&mut socket, frame.packet(id, sequenced, true)).await {break}
                        }
                        [FLIGHT, lo, hi, turn, throttle, rise, flags, yaw_lo, yaw_hi] if wants_flight && flags <= 7 => {
                            let seq = u16::from_le_bytes([lo, hi]);
                            let mut room = realm.room.lock().unwrap();
                            let input = room.players.get_mut(&id).unwrap().sequenced.as_mut().unwrap();
                            let command = flight::Input { turn: turn as i8, throttle: throttle as i8, rise: rise as i8,
                                flags, yaw: i16::from_le_bytes([yaw_lo, yaw_hi]) };
                            if !input.enqueue(seq, Command::Fly(command)) {break;}
                        }
                        [JUMP] if sequenced => {
                            let packet = realm.room.lock().unwrap().jump(id, Instant::now());
                            if let Some(packet) = packet {
                                let _ = realm.jumps.send(packet);
                            }
                        }
                        [TRAVEL, lo, hi, route] if sequenced => {
                            let arrival = {
                                let mut room = realm.room.lock().unwrap();
                                let result = room.travel(id, route, &realm.navigation);
                                if result.is_some() {
                                    // The next snapshot sent after the travel reply must come from the new position.
                                    realm.frames.borrow_and_update();
                                }
                                result
                            };
                            if !send(&mut socket, travel_reply([lo, hi], arrival)).await {break}
                        }
                        [video::SETTINGS, lo, hi, ref values @ ..] if sequenced => {
                            let status = match video::parse(values) {
                                Some(settings) if video_saves.is_empty() => {
                                    let db = Arc::clone(&realm.db);
                                    video_saves.spawn(async move {
                                        let status = match timeout(Duration::from_secs(3), db.save_video_settings(id, settings)).await {
                                            Ok(Ok(1)) => video::SAVED,
                                            _ => video::UNAVAILABLE,
                                        };
                                        ([lo, hi], status)
                                    });
                                    continue;
                                }
                                Some(_) => video::UNAVAILABLE,
                                None => video::INVALID,
                            };
                            if !send(&mut socket, video::result([lo, hi], status)).await {break}
                        }
                        [3,_,_] => if !send(&mut socket,data).await {break},
                        [6] => {
                            let (x, z) = { let room = realm.room.lock().unwrap(); let p = &room.players[&id]; (p.x, p.z) };
                            realm.terrain.strike(x, z);
                        }
                        _ => break,
                    }
                }
                result = realm.frames.changed() => {
                    if result.is_err() {break}
                    let frame = realm.frames.borrow_and_update().clone();
                    if !send(&mut socket,frame.packet(id, sequenced, wants_flight)).await {break}
                }
                result = jumps.recv(), if sequenced => {
                    match result {
                        Ok(packet) => if !send(&mut socket, packet).await {break},
                        Err(broadcast::error::RecvError::Lagged(_)) => {}
                        Err(broadcast::error::RecvError::Closed) => break,
                    }
                }
                result = surface.changed() => {
                    if result.is_err() {break}
                    let packet = (*surface.borrow_and_update()).and_then(terrain::Crater::packet);
                    if let Some(packet) = packet {
                        if !send(&mut socket, packet).await {break}
                    }
                }
                result = saves.join_next(), if !saves.is_empty() => {
                    if let Some(Ok((pos, true))) = result {
                        saved = pos;
                    }
                }
                result = video_saves.join_next(), if !video_saves.is_empty() => {
                    if let Some(Ok((request, status))) = result {
                        if !send(&mut socket, video::result(request, status)).await {break}
                    }
                }
                _ = flush.tick(), if saves.is_empty() => {
                    let pos = realm.room.lock().unwrap().players[&id].position_for_save();
                    if pos != saved {
                        let db = Arc::clone(&realm.db);
                        saves.spawn(async move { (pos, save_position(&db, id, pos).await) });
                    }
                }
            }
        }
    }
    // Finish the periodic write before saving the final position or admitting a
    // reconnect for this guest. Keep the slot occupied without blocking other admissions.
    if let Some(Ok((pos, true))) = saves.join_next().await {
        saved = pos;
    }
    // Complete the settings write before releasing this identity to a reconnect.
    let _ = video_saves.join_next().await;
    let _admission = realm.admission.lock().await;
    let player = {
        let mut room = realm.room.lock().unwrap();
        room.dirty = true;
        room.players.remove(&id).unwrap()
    };
    let final_position = player.position_for_save();
    if final_position != saved && !save_position(&realm.db, id, final_position).await {
        eprintln!("east-gate: guest position save unavailable");
    }
}

#[cfg(test)]
mod movement_tests {
    use super::{
        flight, navigation, travel_reply, Command, Navigation, Player, Room, SequencedInput,
        INPUT_BACKLOG, JUMP_INTERVAL,
    };
    use std::time::Duration;
    use tokio::time::Instant;

    #[test]
    fn consumes_exactly_one_command_and_confirms_stationary_ticks() {
        let nav = Navigation::load();
        let space = flight::Space::load();
        let mut input = SequencedInput::default();
        assert!(!input.enqueue(2, Command::Walk([127, 0])));
        assert!(input.enqueue(1, Command::Walk([127, 0])));
        assert!(input.enqueue(2, Command::Walk([0, 0])));
        let mut player = Player {
            x: 4_612_500,
            z: -1_755_000,
            sequenced: Some(input),
            ..Player::default()
        };

        assert!(player.advance(&nav, &space));
        assert_eq!(player.x, 4_612_517);
        assert_eq!(player.sequenced.as_ref().unwrap().acknowledged, 1);
        assert!(player.advance(&nav, &space));
        assert_eq!(player.x, 4_612_517);
        assert_eq!(player.sequenced.as_ref().unwrap().acknowledged, 2);
        assert!(!player.advance(&nav, &space));
        assert_eq!(player.x, 4_612_517);
    }

    #[test]
    fn bounds_a_burst_and_wraps_sequence_numbers() {
        let mut input = SequencedInput {
            received: u16::MAX - 1,
            acknowledged: u16::MAX - 1,
            ..SequencedInput::default()
        };
        for n in 0..=INPUT_BACKLOG {
            assert!(input.enqueue(u16::MAX.wrapping_add(n as u16), Command::Walk([1, 0])));
        }
        assert_eq!(input.acknowledged, u16::MAX);
        assert_eq!(input.queue.len(), INPUT_BACKLOG);
        assert_eq!(input.take(), Some(Command::Walk([1, 0])));
        assert_eq!(input.acknowledged, 0);
    }

    #[test]
    fn broadcasts_only_rate_limited_sequenced_jumps_with_the_current_tick() {
        let id = 10_000_000_i32;
        let mut room = Room {
            tick: 123,
            ..Room::default()
        };
        for player_id in [id, id + 1] {
            room.players.insert(
                player_id,
                Player {
                    sequenced: Some(SequencedInput::default()),
                    ..Player::default()
                },
            );
        }
        room.players.insert(id - 1, Player::default());
        let now = Instant::now();
        assert!(room.jump(id - 1, now).is_none());
        let jump = room.jump(id, now).unwrap();
        assert_eq!(jump.len(), 9);
        assert_eq!(jump[0], 11);
        assert_eq!(&jump[1..5], &id.to_le_bytes());
        assert_eq!(&jump[5..], &123_u32.to_le_bytes());
        assert!(room.jump(id + 1, now).is_some());
        assert!(room.jump(id, now + Duration::from_millis(399)).is_none());
        room.tick += 12;
        let next = room.jump(id, now + JUMP_INTERVAL).unwrap();
        assert_eq!(&next[5..], &135_u32.to_le_bytes());
        assert!(room
            .jump(id, now + JUMP_INTERVAL + Duration::from_millis(520))
            .is_some());
        assert!(!room.dirty);
    }

    #[test]
    fn encodes_tick_and_receiver_ack_without_changing_legacy_rows() {
        let id = 10_000_000;
        let tick = 123;
        let mut room = Room {
            tick,
            ..Room::default()
        };
        room.players.insert(
            id,
            Player {
                sequenced: Some(SequencedInput {
                    acknowledged: 456,
                    ..SequencedInput::default()
                }),
                ..Player::default()
            },
        );
        let frame = room.snapshot();
        let legacy = frame.packet(id, false, false);
        let sequenced = frame.packet(id, true, false);
        assert_eq!(legacy[0], 2);
        assert_eq!(sequenced[0], 8);
        assert_eq!(&sequenced[1..5], &tick.to_le_bytes());
        assert_eq!(&sequenced[5..7], &456u16.to_le_bytes());
        assert_eq!(&frame.packet(id + 1, true, false)[5..7], &[0, 0]);
        assert_eq!(&sequenced[7..], &legacy[1..]);
    }

    #[test]
    fn travel_reuses_the_player_and_discards_queued_movement() {
        let nav = Navigation::load();
        let space = flight::Space::load();
        let mut input = SequencedInput {
            received: u16::MAX - 1,
            acknowledged: u16::MAX - 1,
            ..SequencedInput::default()
        };
        assert!(input.enqueue(u16::MAX, Command::Walk([127, 0])));
        let mut room = Room::default();
        room.players.insert(
            1,
            Player {
                sequenced: Some(input),
                ..Player::default()
            },
        );
        room.players.insert(2, Player::default());

        assert_eq!(room.travel(1, u8::MAX, &nav), None);
        assert_eq!(room.travel(2, 4, &nav), None);
        assert!(!room.dirty);
        let point = navigation::arrival(4).unwrap();
        assert_eq!(room.travel(1, 4, &nav), Some((point, u16::MAX)));
        assert!(room.dirty);
        assert_eq!(room.players.len(), 2);
        let player = room.players.get_mut(&1).unwrap();
        assert!(!player.advance(&nav, &space));
        assert_eq!((player.x, player.z), point);
        assert!(player
            .sequenced
            .as_mut()
            .unwrap()
            .enqueue(0, Command::Walk([0, 127])));
        assert!(player.advance(&nav, &space));
        assert_eq!(player.sequenced.as_ref().unwrap().acknowledged, 0);
    }

    #[test]
    fn travel_reply_echoes_the_request_and_carries_authoritative_coordinates() {
        let request = [0x21, 0x43];
        let answer = travel_reply(request, Some(((100, -200), 300)));
        assert_eq!(&answer[..4], &[9, 0x21, 0x43, 0]);
        assert_eq!(&answer[4..8], &100_i32.to_le_bytes());
        assert_eq!(&answer[8..12], &(-200_i32).to_le_bytes());
        assert_eq!(&answer[12..], &300_u16.to_le_bytes());
        assert_eq!(&travel_reply(request, None)[..], &[9, 0x21, 0x43, 1]);
    }
}
