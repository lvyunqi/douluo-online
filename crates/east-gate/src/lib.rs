mod auth;
mod cluster;
mod combat;
mod flight;
mod gm;
mod metrics;
mod navigation;
mod profile;
mod progression;
mod spawn;
mod store;
mod terrain;
mod test_guest;
mod video;
mod weather;
mod weather_atlas;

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
use futures_util::{stream::SplitSink, SinkExt, StreamExt};
use metrics::Metrics;
use std::{
    collections::{BTreeMap, HashMap, VecDeque},
    sync::{Arc, Mutex, Weak},
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use tokio::sync::{broadcast, mpsc, oneshot, watch, Mutex as AsyncMutex, Semaphore};
use tokio::task::JoinSet;
use tokio::time::{interval, timeout, Instant, MissedTickBehavior};

const LIMIT: usize = 32;
// Keep peers before they reach the renderer's 108 m visible boundary.
const INTEREST_ENTER_SQ: i64 = 14_000 * 14_000;
const INTEREST_LEAVE_SQ: i64 = 18_000 * 18_000;
const CONTROL_QUEUE: usize = 16;
const TRAVEL: u8 = 9;
const JUMP: u8 = 11;
const FLIGHT: u8 = 13;
const ACCOUNT_ADMISSION: u8 = 14;
const TEST_GUEST_ADMISSION: u8 = 15;
const TEST_GUEST_LEGACY_ADMISSION: u8 = 16;
const NAMEPLATES: u8 = 18;
const WEATHER: u8 = 19;
const WEATHER_INTERVAL: Duration = Duration::from_secs(1);
const MAX_NAME_BYTES: usize = 16 * 4;
const MAX_NAMEPLATE_PACKET: usize = 1 + LIMIT * (5 + MAX_NAME_BYTES);
// The shortest flight is 520 ms. Leave room for arrival jitter between two
// ground jumps while rejecting duplicate inputs sent in the same burst.
const JUMP_INTERVAL: Duration = Duration::from_millis(400);
const COMBAT_JUMP_TIME: Duration = Duration::from_millis(520);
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
    queue: VecDeque<(u16, Command, Instant)>,
    dropped: u64,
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
            self.dropped += 1;
        }
        self.queue.push_back((seq, command, Instant::now()));
        true
    }

    fn take(&mut self) -> Option<Command> {
        let (seq, command, _) = self.queue.pop_front()?;
        self.acknowledged = seq;
        Some(command)
    }
}

#[derive(Default)]
struct Player {
    x: i32,
    z: i32,
    nameplate: Bytes,
    axes: [i8; 2],
    last_input: Option<Instant>,
    sequenced: Option<SequencedInput>,
    flight: Option<flight::State>,
    speed: i16,
    takeoff_point: Option<(i32, i32)>,
    fighter: Option<combat::Fighter>,
    combat_persistent: bool,
    combat_resource_revision: i64,
    growth_revision: i64,
    move_speed_bps: Option<u16>,
    combat_saved_vitals: Option<(u32, u32)>,
    combat_pending_revision: Option<i64>,
}

impl Player {
    fn combat_grounded(&self) -> bool {
        self.flight.is_none_or(|f| f.mode == 0)
            && self
                .sequenced
                .as_ref()
                .and_then(|input| input.last_jump)
                .is_none_or(|jump| jump.elapsed() >= COMBAT_JUMP_TIME)
    }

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
        if self.fighter.as_ref().is_some_and(combat::Fighter::down) {
            self.speed = 0;
            return acknowledged;
        }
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
        let scale = (500.0 / 30.0) * f64::from(self.move_speed_bps.unwrap_or(10_000))
            / 10_000.0
            / x.hypot(z).max(127.0);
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

struct ActorState {
    id: i32,
    x: i32,
    z: i32,
    ack: u16,
    flight: Option<flight::State>,
    nameplate: Bytes,
}

#[derive(Default)]
struct Frame {
    legacy: Bytes,
    tick: u32,
    actors: Vec<ActorState>,
}

impl Frame {
    fn packet(&self, id: i32, sequenced: bool, flight: bool, nearby: &mut Vec<i32>) -> Bytes {
        if !sequenced {
            return self.legacy.clone();
        }
        let own = self
            .actors
            .binary_search_by_key(&id, |actor| actor.id)
            .ok()
            .map(|i| &self.actors[i]);
        let mut visible = 0_u32;
        let mut flyers = 0;
        for (index, actor) in self.actors.iter().enumerate() {
            let in_range = own.is_some_and(|own| {
                let dx = i64::from(actor.x) - i64::from(own.x);
                let dz = i64::from(actor.z) - i64::from(own.z);
                let distance = dx * dx + dz * dz;
                distance <= INTEREST_ENTER_SQ
                    || (distance <= INTEREST_LEAVE_SQ && nearby.binary_search(&actor.id).is_ok())
            });
            if in_range {
                visible |= 1 << index;
                flyers += usize::from(flight && actor.flight.is_some());
            }
        }
        nearby.clear();
        let count = visible.count_ones() as usize;
        let extended = flyers != 0;
        let header = if extended { 8 } else { 7 };
        let mut bytes = Vec::with_capacity(header + 12 * count + 21 * flyers);
        bytes.push(if extended { FLIGHT } else { 8 });
        bytes.extend_from_slice(&self.tick.to_le_bytes());
        bytes.extend_from_slice(&own.map_or(0, |actor| actor.ack).to_le_bytes());
        if extended {
            bytes.push(count as u8);
        }
        for (index, actor) in self.actors.iter().enumerate() {
            if visible & (1 << index) != 0 {
                nearby.push(actor.id);
                let offset = 1 + index * 12;
                bytes.extend_from_slice(&self.legacy[offset..offset + 12]);
            }
        }
        if extended {
            for (index, actor) in self.actors.iter().enumerate() {
                if visible & (1 << index) != 0 {
                    if let Some(state) = actor.flight {
                        state.pack(actor.id, &mut bytes);
                    }
                }
            }
        }
        bytes.into()
    }

    fn nameplates(&self, nearby: &[i32], known: &mut Vec<Bytes>) -> Option<Bytes> {
        let visible = self
            .actors
            .iter()
            .filter(|actor| !actor.nameplate.is_empty() && nearby.binary_search(&actor.id).is_ok())
            .map(|actor| &actor.nameplate);
        if visible.clone().eq(known.iter()) {
            return None;
        }
        let mut packet = vec![NAMEPLATES];
        known.clear();
        for row in visible {
            packet.extend_from_slice(row);
            known.push(row.clone());
        }
        Some(packet.into())
    }
}

fn nameplate(id: i32, name: Option<&str>) -> Bytes {
    let Some(name) = name.filter(|name| (1..=MAX_NAME_BYTES).contains(&name.len())) else {
        return Bytes::new();
    };
    let mut row = Vec::with_capacity(5 + name.len());
    row.extend_from_slice(&id.to_le_bytes());
    row.push(name.len() as u8);
    row.extend_from_slice(name.as_bytes());
    row.into()
}

#[derive(Default)]
struct Room {
    players: BTreeMap<i32, Player>,
    dirty: bool,
    tick: u32,
    combat: combat::Trial,
}

impl Room {
    fn jump(&mut self, id: i32, now: Instant) -> Option<Bytes> {
        let player = self.players.get_mut(&id)?;
        if player.flight.is_some_and(|f| f.mode != 0)
            || player.fighter.as_ref().is_some_and(combat::Fighter::down)
        {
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

    fn combat_view(&self, id: i32) -> Option<combat::View> {
        self.combat.view(self.players.get(&id)?.fighter.as_ref()?)
    }

    fn travel(&mut self, id: i32, route: u8, nav: &Navigation) -> Option<((i32, i32), u16)> {
        let (x, z) = navigation::arrival(route)?;
        let player = self.players.get_mut(&id)?;
        if player.fighter.as_ref().is_some_and(combat::Fighter::down) {
            return None;
        }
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
        let mut actors = Vec::with_capacity(self.players.len());
        for (id, player) in &self.players {
            bytes.extend(id.to_le_bytes());
            bytes.extend(player.x.to_le_bytes());
            bytes.extend(player.z.to_le_bytes());
            actors.push(ActorState {
                id: *id,
                x: player.x,
                z: player.z,
                ack: player
                    .sequenced
                    .as_ref()
                    .map_or(0, |input| input.acknowledged),
                flight: player.flight,
                nameplate: player.nameplate.clone(),
            });
        }
        Arc::new(Frame {
            legacy: bytes.into(),
            tick: self.tick,
            actors,
        })
    }
}

type GuestGate = AsyncMutex<()>;

#[derive(Default)]
struct Admission(Mutex<HashMap<[u8; 32], Weak<GuestGate>>>);

impl Admission {
    fn for_guest(&self, digest: [u8; 32]) -> Arc<GuestGate> {
        let mut locks = self.0.lock().unwrap();
        locks.retain(|_, gate| gate.strong_count() != 0);
        if let Some(gate) = locks.get(&digest).and_then(Weak::upgrade) {
            return gate;
        }
        let gate = Arc::new(GuestGate::default());
        locks.insert(digest, Arc::downgrade(&gate));
        gate
    }
}

#[derive(Clone)]
struct Realm {
    room: Arc<Mutex<Room>>,
    db: Arc<store::Store>,
    frames: watch::Receiver<Arc<Frame>>,
    weather: watch::Receiver<u32>,
    jumps: broadcast::Sender<Bytes>,
    combat_changes: watch::Sender<()>,
    navigation: Arc<Navigation>,
    flight: Arc<flight::Space>,
    terrain: Arc<terrain::TerrainEvents>,
    slots: Arc<Semaphore>,
    // Serialize admission with final saving so a refresh sees the last position.
    admission: Arc<Admission>,
    metrics: Arc<Metrics>,
    epoch: Option<i64>,
    test_guests: test_guest::TestGuests,
}

struct WorldMap {
    navigation: Arc<Navigation>,
    flight: Arc<flight::Space>,
    test_guests: test_guest::TestGuests,
}

impl WorldMap {
    fn load() -> Self {
        Self {
            navigation: Arc::new(Navigation::load()),
            flight: Arc::new(flight::Space::load()),
            test_guests: test_guest::TestGuests::from_env(),
        }
    }
}

/// Administration is served on the optional, separate loopback listener.
pub fn gm_router() -> Option<Router> {
    gm::router()
}

pub fn routers() -> (Router, Router) {
    let map = Arc::new(WorldMap::load());
    let db = Arc::new(store::Store::default());
    let accounts = auth::router(Arc::clone(&db), map.test_guests);
    let clouds = weather_atlas::router(Arc::clone(&map));
    let (public, internal) =
        match cluster::Config::from_env().expect("invalid Douluo cluster configuration") {
            Some(config) => cluster::routers(config, map, db),
            None => (
                Router::new()
                    .route("/alpha/play", get(upgrade))
                    .route("/alpha/ready", get(|| async { cluster::readiness(true) }))
                    .with_state(create_realm(map, db, None)),
                Router::new(),
            ),
        };
    let public = public.merge(accounts).merge(clouds);
    (public.clone().merge(internal), public)
}

fn create_realm(map: Arc<WorldMap>, db: Arc<store::Store>, lease: Option<cluster::Lease>) -> Realm {
    let navigation = Arc::clone(&map.navigation);
    let flight = Arc::clone(&map.flight);
    let test_guests = map.test_guests;
    let epoch = lease.as_ref().map(cluster::Lease::epoch);
    let room = Arc::new(Mutex::new(Room::default()));
    let (publish, frames) = watch::channel(Arc::new(Frame::default()));
    let (publish_weather, weather) = watch::channel(weather_second());
    let (jumps, _) = broadcast::channel(LIMIT * 2);
    let (combat_changes, _) = watch::channel(());
    let combat_updates = combat_changes.clone();
    let terrain = Arc::new(terrain::TerrainEvents::default());
    let combat_terrain = Arc::clone(&terrain);
    let world = Arc::clone(&room);
    let metrics = Arc::new(Metrics::default());
    let world_metrics = Arc::clone(&metrics);
    let growth_db = Arc::clone(&db);
    let growth_world = Arc::clone(&room);
    tokio::spawn(async move {
        let mut clock = interval(Duration::from_nanos(1_000_000_000 / 30));
        clock.set_missed_tick_behavior(MissedTickBehavior::Skip);
        let mut phase = 0;
        let mut weather_at = Instant::now() + WEATHER_INTERVAL;
        let mut report_at = Instant::now() + Duration::from_secs(60);
        let expired = async {
            if let Some(lease) = lease {
                lease.lost().await;
            } else {
                std::future::pending::<()>().await;
            }
        };
        tokio::pin!(expired);
        loop {
            let scheduled = tokio::select! {
                biased;
                _ = &mut expired => break,
                scheduled = clock.tick() => scheduled,
            };
            let start = Instant::now();
            let mut room = world.lock().unwrap();
            let players = room.players.len();
            let mut moved = false;
            let mut defeated_players = Vec::new();
            let mut resource_saves = Vec::new();
            let persist_combat_resources = room.tick.is_multiple_of(150);
            let Room {
                players: fighters,
                combat,
                ..
            } = &mut *room;
            let previous_combat = combat.snapshot();
            let beast_strikes = combat.begin_tick();
            let mut combat_changed = false;
            for player in fighters.values_mut() {
                if let Some(input) = &mut player.sequenced {
                    if let Some((_, _, queued)) = input.queue.front() {
                        world_metrics
                            .input
                            .record(start.saturating_duration_since(*queued));
                    }
                    world_metrics.dropped_inputs(std::mem::take(&mut input.dropped));
                }
                moved |= player.advance(&map.navigation, &map.flight);
            }
            combat.advance_wolf(
                fighters.iter().filter_map(|(&id, player)| {
                    let fighter = player.fighter.as_ref()?;
                    let on_foot = player.flight.is_none_or(|flight| flight.mode == 0);
                    (!fighter.down() && on_foot).then_some(combat::Target {
                        id,
                        point: (player.x, player.z),
                    })
                }),
                &map.navigation,
                &combat_terrain,
            );
            for (player_id, player) in fighters.iter_mut() {
                let grounded = player.combat_grounded();
                if let Some(fighter) = &mut player.fighter {
                    let update = combat.update(
                        fighter,
                        (player.x, player.z),
                        grounded,
                        beast_strikes,
                        &map.navigation,
                    );
                    combat_changed |= update.changed;
                    if update.defeated && player.combat_persistent {
                        defeated_players.push(*player_id);
                    }
                }
                if persist_combat_resources
                    && player.combat_persistent
                    && player.combat_pending_revision.is_none()
                {
                    if let Some(fighter) = &player.fighter {
                        let vitals = fighter.vitals();
                        if player.combat_saved_vitals != Some(vitals) {
                            player.combat_resource_revision =
                                player.combat_resource_revision.saturating_add(1);
                            let revision = player.combat_resource_revision;
                            player.combat_pending_revision = Some(revision);

                            resource_saves.push((*player_id, revision, vitals));
                        }
                    }
                }
            }
            if combat_changed || combat.should_publish(previous_combat) {
                combat_updates.send_replace(());
            }
            room.tick = room.tick.wrapping_add(1);
            room.dirty |= moved;
            phase = (phase + 1) % 3;
            let frame = if phase == 0 && room.dirty {
                room.dirty = false;
                Some(room.snapshot())
            } else {
                None
            };
            // Admission, travel and reads use the same lock to pair positions
            // with their published version. A frame must be published in order.
            if let Some(frame) = frame {
                publish.send_replace(frame);
            }
            drop(room);
            if start >= weather_at {
                let now = weather_second();
                publish_weather.send_if_modified(|second| {
                    if now <= *second {
                        return false;
                    }
                    *second = now;
                    true
                });
                weather_at = start + WEATHER_INTERVAL;
            }
            for (player_id, revision, vitals) in resource_saves {
                let db = Arc::clone(&growth_db);
                let world = Arc::clone(&growth_world);
                tokio::spawn(async move {
                    let saved = db
                        .save_combat_resources(player_id, revision, vitals, epoch)
                        .await
                        .unwrap_or(false);
                    let mut room = world.lock().unwrap();
                    if let Some(player) = room.players.get_mut(&player_id) {
                        if player.combat_pending_revision == Some(revision) {
                            player.combat_pending_revision = None;
                            if saved {
                                player.combat_saved_vitals = Some(vitals);
                            }
                        }
                    }
                });
            }
            for player_id in defeated_players {
                let db = Arc::clone(&growth_db);
                let event_id = rand::random::<[u8; 16]>();
                tokio::spawn(async move {
                    for attempt in 0..3 {
                        if db
                            .award_experience(
                                player_id,
                                &event_id,
                                "training-meadow-wind-spirit-rabbit",
                                combat::Trial::defeat_experience(),
                                epoch,
                            )
                            .await
                            .is_ok()
                        {
                            return;
                        }
                        tokio::time::sleep(Duration::from_millis(100 << attempt)).await;
                    }
                    eprintln!("east-gate: experience award unavailable for {player_id}");
                });
            }
            if players != 0 {
                world_metrics
                    .lateness
                    .record(start.saturating_duration_since(scheduled));
                world_metrics.tick.record(start.elapsed());
            }
            if start >= report_at {
                world_metrics.report(players);
                report_at = start + Duration::from_secs(60);
            }
        }
    });
    Realm {
        room,
        db,
        frames,
        weather,
        jumps,
        combat_changes,
        navigation,
        flight,
        terrain,
        slots: Arc::new(Semaphore::new(LIMIT)),
        admission: Arc::default(),
        metrics,
        epoch,
        test_guests,
    }
}

async fn upgrade(State(realm): State<Realm>, ws: WebSocketUpgrade) -> Response {
    accept(realm, ws, None)
}

fn accept(realm: Realm, ws: WebSocketUpgrade, lease: Option<cluster::Lease>) -> Response {
    let Ok(slot) = realm.slots.clone().try_acquire_owned() else {
        return StatusCode::SERVICE_UNAVAILABLE.into_response();
    };
    ws.max_message_size(64)
        .max_frame_size(64)
        .on_upgrade(move |socket| async move {
            if let Some(lease) = lease {
                tokio::select! {
                    biased;
                    _ = lease.lost() => {}
                    _ = play(socket, realm) => {}
                }
            } else {
                play(socket, realm).await;
            }
            drop(slot);
        })
}

async fn send(socket: &mut (impl futures_util::Sink<Message> + Unpin), bytes: Bytes) -> bool {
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

fn weather_second() -> u32 {
    u32::try_from(
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_secs(),
    )
    .unwrap_or(u32::MAX)
}

fn weather_packet(space: &flight::Space, (x, z): (i32, i32), second: u32, snap: bool) -> Bytes {
    let elevation = space.weather_elevation(x, z);
    // Ground chart metres, matching mapPosition in the browser.
    let chart_x = 2224.0 - f64::from(z) / 100.0;
    let chart_z = 62.0 + f64::from(x) / 100.0;
    let state = weather::sample(chart_x, chart_z, elevation, u64::from(second));
    let mut packet = [0; 46];
    packet[0] = WEATHER;
    packet[1] = u8::from(snap);
    packet[2..6].copy_from_slice(&second.to_le_bytes());
    let fields = [
        state.cover,
        state.rain,
        state.snow,
        state.mist,
        state.dust,
        state.wind,
        state.wind_x,
        state.wind_z,
        elevation.max(0.0) as f32,
        state.temperature,
    ];
    for (field, bytes) in fields.into_iter().zip(packet[6..].chunks_exact_mut(4)) {
        bytes.copy_from_slice(&field.to_le_bytes());
    }
    Bytes::copy_from_slice(&packet)
}

async fn save_position(db: &store::Store, id: i32, pos: (i32, i32), epoch: Option<i64>) -> bool {
    matches!(
        timeout(Duration::from_secs(3), db.save(id, pos, epoch)).await,
        Ok(Ok(1))
    )
}

enum ControlMessage {
    Reply(Bytes),
    Flight,
    Combat(Bytes),
    Travel {
        request: [u8; 2],
        route: u8,
        applied: oneshot::Sender<()>,
    },
}

struct ClientView {
    nearby: Vec<i32>,
    known_names: Vec<Bytes>,
    last_snapshot: Bytes,
}

async fn write_client(
    mut socket: SplitSink<WebSocket, Message>,
    mut realm: Realm,
    mut controls: mpsc::Receiver<ControlMessage>,
    id: i32,
    sequenced: bool,
    mut view: ClientView,
) {
    let mut jumps = realm.jumps.subscribe();
    let mut surface = realm.terrain.subscribe();
    surface.mark_changed();
    let mut flight = false;
    let mut combat: Option<watch::Receiver<()>> = None;
    let mut last_combat = None;
    loop {
        let mut names = None;
        let mut arrival_weather = None;
        let (packet, snapshot) = tokio::select! {
            biased;
            control = controls.recv() => match control {
                Some(ControlMessage::Reply(packet)) => (packet, false),
                Some(ControlMessage::Flight) => {
                    flight = true;
                    let frame = {
                        let room = realm.room.lock().unwrap();
                        realm.frames.borrow_and_update();
                        room.snapshot()
                    };
                    let packet = frame.packet(id, sequenced, flight, &mut view.nearby);
                    names = frame.nameplates(&view.nearby, &mut view.known_names);
                    (packet, true)
                }
                Some(ControlMessage::Combat(config)) => {
                    let mut updates = realm.combat_changes.subscribe();
                    updates.mark_changed();
                    combat = Some(updates);
                    (config, false)
                }
                Some(ControlMessage::Travel { request, route, applied }) => {
                    let arrival = {
                        let mut room = realm.room.lock().unwrap();
                        let result = room.travel(id, route, &realm.navigation);
                        if result.is_some() {
                            // Skip pre-travel frames. The writer sends the reply
                            // before reading a snapshot from the new position.
                            realm.frames.borrow_and_update();
                            view.nearby.clear();
                            view.last_snapshot = Bytes::new();
                        }
                        result
                    };
                    if let Some((position, _)) = arrival {
                        let second = *realm.weather.borrow_and_update();
                        arrival_weather = Some(weather_packet(&realm.flight, position, second, true));
                    }
                    let _ = applied.send(());
                    (travel_reply(request, arrival), false)
                }
                None => break,
            },
            result = jumps.recv(), if sequenced => match result {
                Ok(packet) => {
                    let player = i32::from_le_bytes(packet[1..5].try_into().unwrap());
                    if view.nearby.binary_search(&player).is_err() {
                        continue;
                    }
                    (packet, false)
                }
                Err(broadcast::error::RecvError::Lagged(_)) => continue,
                Err(broadcast::error::RecvError::Closed) => break,
            },
            result = surface.changed() => {
                if result.is_err() { break; }
                let current = surface.borrow_and_update();
                let Some(packet) = terrain::TerrainEvents::packet(&current) else { continue; };
                (packet, false)
            }
            result = async { combat.as_mut().unwrap().changed().await }, if combat.is_some() => {
                if result.is_err() { break; }
                let (current, now) = {
                    let room = realm.room.lock().unwrap();
                    (room.combat_view(id), room.combat.tick)
                };
                if current == last_combat { continue; }
                last_combat = current;
                (current.map_or_else(combat::leave, |view| view.packet(now)), false)
            }
            result = realm.weather.changed(), if sequenced => {
                if result.is_err() { break; }
                let second = *realm.weather.borrow_and_update();
                let position = {
                    let room = realm.room.lock().unwrap();
                    room.players.get(&id).map(|p| (p.x, p.z))
                };
                let Some(position) = position else { break; };
                (weather_packet(&realm.flight, position, second, false), false)
            }
            result = realm.frames.changed() => {
                if result.is_err() { break; }
                let frame = realm.frames.borrow_and_update().clone();
                let packet = frame.packet(id, sequenced, flight, &mut view.nearby);
                names = frame.nameplates(&view.nearby, &mut view.known_names);
                // Keep stationary views quiet when players elsewhere move.
                let unchanged = if sequenced {
                    packet.first() == view.last_snapshot.first()
                        && packet.get(5..) == view.last_snapshot.get(5..)
                } else {
                    packet == view.last_snapshot
                };
                if unchanged && names.is_none() { continue; }
                (packet, true)
            }
        };
        let started = Instant::now();
        let len = packet.len();
        if snapshot {
            view.last_snapshot = packet.clone();
        }
        let names_written = match names {
            Some(names) => send(&mut socket, names).await,
            None => true,
        };
        let written = names_written
            && send(&mut socket, packet).await
            && match arrival_weather {
                Some(weather) => send(&mut socket, weather).await,
                None => true,
            };
        realm.metrics.write.record(started.elapsed());
        if snapshot && written {
            realm.metrics.snapshot(len);
        }
        if !written {
            realm.metrics.failed_write();
            break;
        }
    }
}

async fn play(mut socket: WebSocket, mut realm: Realm) {
    let Ok(Some(Ok(Message::Binary(key)))) = timeout(Duration::from_secs(6), socket.recv()).await
    else {
        return;
    };
    let credential = match key.as_ref() {
        [ACCOUNT_ADMISSION, data @ ..] if matches!(data.len(), 32 | 33) => data,
        [TEST_GUEST_ADMISSION | TEST_GUEST_LEGACY_ADMISSION, data @ ..]
            if matches!(data.len(), 48 | 49) && realm.test_guests.accepts(&data[..16]) =>
        {
            &data[16..]
        }
        [1 | 7 | TEST_GUEST_ADMISSION | TEST_GUEST_LEGACY_ADMISSION, ..] => {
            let _ = send(&mut socket, Bytes::from_static(&[4, 5])).await;
            return;
        }
        _ => return,
    };
    let sequenced = key[0] != TEST_GUEST_LEGACY_ADMISSION;
    let destination = if let Some(&route) = credential.get(32) {
        let Some(point) = navigation::arrival(route) else {
            return;
        };
        Some(point)
    } else {
        None
    };
    let digest = store::credential_digest(&credential[..32]);
    let ticket = if key[0] == ACCOUNT_ADMISSION {
        match timeout(
            Duration::from_secs(5),
            realm.db.redeem_ticket(&digest, realm.epoch),
        )
        .await
        {
            Ok(Ok(Some(ticket))) => Some(ticket),
            Ok(Ok(None)) => {
                let _ = send(&mut socket, Bytes::from_static(&[4, 4])).await;
                return;
            }
            _ => {
                let _ = send(&mut socket, Bytes::from_static(&[4, 1])).await;
                return;
            }
        }
    } else {
        None
    };
    let digest = ticket.as_ref().map_or(digest, |ticket| ticket.credential);
    let gate = realm.admission.for_guest(digest);
    let admission = gate.lock().await;
    let identity = timeout(Duration::from_secs(5), async {
        if let Some(ticket) = &ticket {
            realm.db.identify_account(ticket).await
        } else {
            realm.db.identify(&digest, realm.epoch).await.map(Some)
        }
    })
    .await;
    let guest = match identity {
        Ok(Ok(Some(guest))) => guest,
        rejected => {
            drop(admission);
            let reason = match rejected {
                Ok(Ok(None)) => 4,
                Ok(Err(error)) if error == store::CLAIMED_GUEST => 3,
                _ => 1,
            };
            let _ = send(&mut socket, Bytes::copy_from_slice(&[4, reason])).await;
            return;
        }
    };
    let id = guest.id;
    let nameplate = nameplate(id, guest.display_name.as_deref());
    let saved_position = guest.position;
    let entry_position = if guest.first_entry_pending {
        saved_position
    } else {
        destination.unwrap_or(saved_position)
    };
    let first = {
        let mut room = realm.room.lock().unwrap();
        if let std::collections::btree_map::Entry::Vacant(slot) = room.players.entry(id) {
            let (x, z) = realm.navigation.recover(entry_position.0, entry_position.1);
            slot.insert(Player {
                x,
                z,
                nameplate,
                sequenced: sequenced.then(SequencedInput::default),
                ..Player::default()
            });
            room.dirty = true;
            realm.frames.borrow_and_update();
            Some((room.snapshot(), (x, z)))
        } else {
            None
        }
    };
    drop(admission);
    let Some((first, position)) = first else {
        let _ = send(&mut socket, Bytes::from_static(&[4, 2])).await;
        return;
    };
    let mut hello = vec![1];
    hello.extend(id.to_le_bytes());
    let mut saved = saved_position;
    let mut saves = JoinSet::new();
    let mut video_saves = JoinSet::new();
    let mut nearby = Vec::with_capacity(LIMIT);
    let initial = first.packet(id, sequenced, false, &mut nearby);
    let initial_weather = sequenced.then(|| {
        let second = *realm.weather.borrow_and_update();
        weather_packet(&realm.flight, position, second, true)
    });
    let mut known_names = Vec::new();
    let names = first.nameplates(&nearby, &mut known_names);
    let epoch = realm.epoch;
    if send(&mut socket, hello.into()).await
        && (!sequenced || send(&mut socket, Bytes::from_static(&[10, 1])).await)
        && (!sequenced || send(&mut socket, Bytes::from_static(&[JUMP, 1])).await)
        && (!sequenced || send(&mut socket, video::loaded(guest.video_settings)).await)
        && (!sequenced || send(&mut socket, Bytes::from_static(&[FLIGHT, 1])).await)
        && (!sequenced || send(&mut socket, Bytes::from_static(&[combat::OPCODE, 4])).await)
        && (match names {
            Some(names) => send(&mut socket, names).await,
            None => true,
        })
        && send(&mut socket, initial.clone()).await
        && match initial_weather {
            Some(weather) => send(&mut socket, weather).await,
            None => true,
        }
        && (!guest.first_entry_pending
            || matches!(
                timeout(
                    Duration::from_secs(3),
                    realm.db.complete_first_entry(id, epoch)
                )
                .await,
                Ok(Ok(1))
            ))
    {
        let (sink, mut incoming) = socket.split();
        let (out, controls) = mpsc::channel(CONTROL_QUEUE);
        let writer = write_client(
            sink,
            realm.clone(),
            controls,
            id,
            sequenced,
            ClientView {
                nearby,
                known_names,
                last_snapshot: initial,
            },
        );
        let reader = async {
            let mut flush = interval(Duration::from_secs(if epoch.is_some() { 2 } else { 10 }));
            let mut window = Instant::now();
            let mut count = 0;
            let mut wants_flight = false;
            loop {
                tokio::select! {
                    message = incoming.next() => {
                        let Some(Ok(message)) = message else {break};
                        let data = match message {
                            Message::Binary(data) => data,
                            Message::Pong(_) | Message::Ping(_) => continue,
                            _ => break,
                        };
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
                                if out.try_send(ControlMessage::Flight).is_err() {break;}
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
                            [combat::OPCODE, 2] if sequenced => {
                                if realm.room.lock().unwrap().players.get(&id).is_some_and(|p| p.fighter.is_some()) { continue; }
                                let profile = match realm.db.loaded_combat_profile(id).await {
                                    Ok(profile) => profile,
                                    Err(_) => continue,
                                };
                                let config = {
                                    let mut room = realm.room.lock().unwrap();
                                    let player = room.players.get_mut(&id).unwrap();
                                    if player.fighter.is_some() { continue; }
                                    player.fighter = Some(profile.as_ref().map_or_else(
                                        combat::Fighter::default,
                                        |profile| combat::Fighter::with_vitals(
                                            profile.stats,
                                            profile.current_hp_centi,
                                            profile.current_sp_centi,
                                            profile.elements,
                                        ),
                                    ));
                                    if let Some(profile) = profile {
                                        let speed = profile.stats.move_speed_bps as u16;
                                        player.move_speed_bps = Some(speed);
                                        player.growth_revision = profile.revision;
                                        if out.try_send(ControlMessage::Reply(combat::movement(speed))).is_err() { break; }
                                        player.combat_persistent = true;
                                        player.combat_resource_revision = profile.resource_revision;
                                        player.combat_saved_vitals = Some((
                                            profile.current_hp_centi as u32,
                                            profile.current_sp_centi as u32,
                                        ));
                                    }
                                    room.combat.config()
                                };
                                if out.try_send(ControlMessage::Combat(config)).is_err() { break; }
                            }
                            [combat::OPCODE, 3, lo, hi, slot] if sequenced => {
                                let reply = {
                                    let mut room = realm.room.lock().unwrap();
                                    let Room { players, combat, .. } = &mut *room;
                                    let player = players.get_mut(&id).unwrap();
                                    let grounded = player.combat_grounded();
                                    let Some(fighter) = &mut player.fighter else { continue; };
                                    combat.cast(
                                        fighter, [lo, hi], slot, (player.x, player.z), grounded,
                                        &realm.navigation,
                                    )
                                };
                                let changed = reply[4] == 0;
                                if out.try_send(ControlMessage::Reply(reply)).is_err() { break; }
                                if changed { realm.combat_changes.send_replace(()); }
                            }
                            [TRAVEL, lo, hi, route] if sequenced => {
                                let (applied, done) = oneshot::channel();
                                if out.try_send(ControlMessage::Travel {
                                    request: [lo, hi], route, applied,
                                }).is_err() || done.await.is_err() {break;}
                            }
                            [video::SETTINGS, lo, hi, ref values @ ..] if sequenced => {
                                let status = match video::parse(values) {
                                    Some(settings) if video_saves.is_empty() => {
                                        let db = Arc::clone(&realm.db);
                                        video_saves.spawn(async move {
                                            let status = match timeout(Duration::from_secs(3), db.save_video_settings(id, settings, epoch)).await {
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
                                if out.try_send(ControlMessage::Reply(video::result([lo, hi], status))).is_err() {break;}
                            }
                            [3,_,_] => if out.try_send(ControlMessage::Reply(data)).is_err() {break;},
                            [6] => {
                                let (x, z) = { let room = realm.room.lock().unwrap(); let p = &room.players[&id]; (p.x, p.z) };
                                realm.terrain.strike(x, z);
                            }
                            _ => break,
                        }
                    }
                    result = saves.join_next(), if !saves.is_empty() => {
                        if let Some(Ok((pos, true))) = result {
                            saved = pos;
                        }
                    }
                    result = video_saves.join_next(), if !video_saves.is_empty() => {
                        if let Some(Ok((request, status))) = result {
                            if out.try_send(ControlMessage::Reply(video::result(request, status))).is_err() {break;}
                        }
                    }
                    _ = flush.tick(), if saves.is_empty() => {
                        let pos = realm.room.lock().unwrap().players[&id].position_for_save();
                        if pos != saved {
                            let db = Arc::clone(&realm.db);
                            saves.spawn(async move { (pos, save_position(&db, id, pos, epoch).await) });
                        }
                    }
                }
            }
        };
        let ownership = async {
            // Spread ownership checks across the period without waiting inside the tick or input loop.
            let period = Duration::from_secs(5);
            let stagger = Duration::from_millis(1 + id as u64 % 5000);
            let mut clock = tokio::time::interval_at(Instant::now() + stagger, period);
            clock.set_missed_tick_behavior(MissedTickBehavior::Skip);
            loop {
                clock.tick().await;
                let session = ticket.as_ref().map(|ticket| ticket.session.as_slice());
                let revision = match timeout(
                    Duration::from_secs(3),
                    realm.db.admission_revision(id, session),
                )
                .await
                {
                    Ok(Ok(Some(revision))) => revision,
                    Ok(Ok(None)) => break,
                    _ if session.is_some() => break,
                    _ => continue,
                };
                let stale = realm
                    .room
                    .lock()
                    .unwrap()
                    .players
                    .get(&id)
                    .is_some_and(|player| {
                        player.combat_persistent && player.growth_revision < revision
                    });
                if stale {
                    if let Ok(Some(profile)) = realm.db.loaded_combat_profile(id).await {
                        let mut room = realm.room.lock().unwrap();
                        if let Some(player) = room.players.get_mut(&id) {
                            if let Some(fighter) = &mut player.fighter {
                                fighter.apply_progression(profile.stats, profile.elements);
                                player.growth_revision = profile.revision;
                                let speed = profile.stats.move_speed_bps as u16;
                                if player.move_speed_bps != Some(speed) {
                                    player.move_speed_bps = Some(speed);
                                    if out
                                        .try_send(ControlMessage::Reply(combat::movement(speed)))
                                        .is_err()
                                    {
                                        break;
                                    }
                                }
                                realm.combat_changes.send_replace(());
                            }
                        }
                    }
                }
            }
        };
        tokio::select! {
            _ = reader => {}
            _ = writer => {}
            _ = ownership => {}
        }
    }
    // Finish the periodic write before saving the final position or admitting a
    // reconnect for this guest. Keep the slot occupied without blocking other admissions.
    if let Some(Ok((pos, true))) = saves.join_next().await {
        saved = pos;
    }
    // Complete the settings write before releasing this identity to a reconnect.
    let _ = video_saves.join_next().await;
    let _admission = gate.lock().await;
    let player = {
        let mut room = realm.room.lock().unwrap();
        room.dirty = true;
        room.players.remove(&id).unwrap()
    };
    if let Some(fighter) = &player.fighter {
        let vitals = fighter.vitals();
        if player.combat_persistent
            && (player.combat_pending_revision.is_some()
                || player.combat_saved_vitals != Some(vitals))
        {
            if realm
                .db
                .save_combat_resources(id, player.combat_resource_revision + 1, vitals, realm.epoch)
                .await
                .is_err()
            {
                eprintln!("east-gate: final combat resource save unavailable");
            }
        }
    }
    let final_position = player.position_for_save();
    if final_position != saved && !save_position(&realm.db, id, final_position, realm.epoch).await {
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
        let mut nearby = Vec::new();
        let legacy = frame.packet(id, false, false, &mut nearby);
        let sequenced = frame.packet(id, true, false, &mut nearby);
        assert_eq!(legacy[0], 2);
        assert_eq!(sequenced[0], 8);
        assert_eq!(&sequenced[1..5], &tick.to_le_bytes());
        assert_eq!(&sequenced[5..7], &456u16.to_le_bytes());
        assert_eq!(
            &frame.packet(id + 1, true, false, &mut nearby)[5..7],
            &[0, 0]
        );
        assert_eq!(&sequenced[7..], &legacy[1..]);
    }

    #[test]
    fn sends_sorted_nearby_rows_and_clears_peers_past_the_leave_radius() {
        let mut room = Room::default();
        room.players.insert(
            1,
            Player {
                x: -13_999,
                ..Player::default()
            },
        );
        room.players.insert(2, Player::default());
        room.players.insert(
            3,
            Player {
                z: 50_000,
                ..Player::default()
            },
        );
        let mut nearby = Vec::new();
        let rows = |packet: &[u8]| {
            packet[7..]
                .chunks_exact(12)
                .map(|row| i32::from_le_bytes(row[..4].try_into().unwrap()))
                .collect::<Vec<_>>()
        };
        assert_eq!(
            rows(&room.snapshot().packet(2, true, false, &mut nearby)),
            [1, 2]
        );
        room.players.get_mut(&1).unwrap().x = -16_000;
        assert_eq!(
            rows(&room.snapshot().packet(2, true, false, &mut nearby)),
            [1, 2]
        );
        room.players.get_mut(&1).unwrap().x = -18_001;
        assert_eq!(
            rows(&room.snapshot().packet(2, true, false, &mut nearby)),
            [2]
        );
        room.players.get_mut(&1).unwrap().x = -16_000;
        assert_eq!(
            rows(&room.snapshot().packet(2, true, false, &mut nearby)),
            [2]
        );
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
