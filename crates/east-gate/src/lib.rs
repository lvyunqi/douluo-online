mod navigation;
mod store;
mod terrain;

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
    collections::BTreeMap,
    sync::{Arc, Mutex},
    time::Duration,
};
use tokio::sync::{watch, Semaphore};
use tokio::time::{interval, timeout, Instant, MissedTickBehavior};

const LIMIT: usize = 32;
use navigation::Navigation;

#[derive(Default)]
struct Player {
    x: i32,
    z: i32,
    axes: [i8; 2],
    last_input: Option<Instant>,
}

impl Player {
    fn advance(&mut self, nav: &Navigation) -> bool {
        if self
            .last_input
            .is_none_or(|t| t.elapsed() > Duration::from_millis(450))
        {
            self.axes = [0, 0];
        }
        let [x, z] = self.axes.map(f64::from);
        if x == 0.0 && z == 0.0 {
            return false;
        }
        let scale = (500.0 / 30.0) / x.hypot(z).max(127.0);
        let (next_x, next_z) = nav.advance(
            self.x,
            self.z,
            (x * scale).round() as i32,
            (z * scale).round() as i32,
        );
        let changed = (self.x, self.z) != (next_x, next_z);
        (self.x, self.z) = (next_x, next_z);
        changed
    }
}

#[derive(Default)]
struct Room {
    players: BTreeMap<i32, Player>,
    dirty: bool,
}

impl Room {
    fn snapshot(&self) -> Bytes {
        let mut bytes = Vec::with_capacity(1 + self.players.len() * 12);
        bytes.push(2);
        for (id, player) in &self.players {
            bytes.extend(id.to_le_bytes());
            bytes.extend(player.x.to_le_bytes());
            bytes.extend(player.z.to_le_bytes());
        }
        bytes.into()
    }
}

#[derive(Clone)]
struct Realm {
    room: Arc<Mutex<Room>>,
    db: Arc<store::Store>,
    frames: watch::Receiver<Bytes>,
    navigation: Arc<Navigation>,
    terrain: Arc<terrain::TerrainEvents>,
    slots: Arc<Semaphore>,
    // Serialize admission with final saving so a refresh sees the last position.
    admission: Arc<tokio::sync::Mutex<()>>,
}

pub fn router() -> Router {
    let room = Arc::new(Mutex::new(Room::default()));
    let (publish, frames) = watch::channel(Bytes::new());
    let world = Arc::clone(&room);
    let navigation = Arc::new(Navigation::load());
    let nav = Arc::clone(&navigation);
    tokio::spawn(async move {
        let mut clock = interval(Duration::from_nanos(1_000_000_000 / 30));
        clock.set_missed_tick_behavior(MissedTickBehavior::Skip);
        let mut phase = 0;
        loop {
            clock.tick().await;
            let mut room = world.lock().unwrap();
            let mut moved = false;
            for p in room.players.values_mut() {
                moved |= p.advance(&nav);
            }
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

async fn play(mut socket: WebSocket, mut realm: Realm) {
    let Ok(Some(Ok(Message::Binary(key)))) = timeout(Duration::from_secs(6), socket.recv()).await
    else {
        return;
    };
    if !matches!(key.len(), 33 | 34) || key[0] != 1 {
        return;
    }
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
    let Ok(Ok((id, x, z))) = identity else {
        drop(admission);
        let _ = send(&mut socket, Bytes::from_static(&[4, 1])).await;
        return;
    };
    let first = {
        let mut room = realm.room.lock().unwrap();
        if let std::collections::btree_map::Entry::Vacant(slot) = room.players.entry(id) {
            let (target_x, target_z) = destination.unwrap_or((x, z));
            let (x, z) = realm.navigation.recover(target_x, target_z);
            slot.insert(Player {
                x,
                z,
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
    if send(&mut socket, hello.into()).await && send(&mut socket, first).await {
        let mut surface = realm.terrain.subscribe();
        surface.mark_changed();
        let mut flush = interval(Duration::from_secs(10));
        let mut window = Instant::now();
        let mut count = 0;
        loop {
            tokio::select! {
                incoming = socket.recv() => {
                    let Some(Ok(Message::Binary(data))) = incoming else {break};
                    if window.elapsed() >= Duration::from_secs(1) {window = Instant::now(); count = 0;}
                    count += 1;
                    if count > 90 {break}
                    match data[..] {
                        [2,dx,dz] => {
                            let mut room = realm.room.lock().unwrap();
                            let p = room.players.get_mut(&id).unwrap();
                            p.axes = [dx as i8, dz as i8];
                            p.last_input = Some(Instant::now());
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
                    if !send(&mut socket,frame).await {break}
                }
                result = surface.changed() => {
                    if result.is_err() {break}
                    let packet = (*surface.borrow_and_update()).and_then(terrain::Crater::packet);
                    if let Some(packet) = packet {
                        if !send(&mut socket, packet).await {break}
                    }
                }
                _ = flush.tick() => {
                    let pos = {let room = realm.room.lock().unwrap(); let p = &room.players[&id]; (p.x,p.z)};
                    if pos != saved && matches!(timeout(Duration::from_secs(3), realm.db.save(id,pos)).await, Ok(Ok(()))) {saved = pos;}
                }
            }
        }
    }
    let _admission = realm.admission.lock().await;
    let player = {
        let mut room = realm.room.lock().unwrap();
        room.dirty = true;
        room.players.remove(&id).unwrap()
    };
    if (player.x, player.z) != saved
        && !matches!(
            timeout(
                Duration::from_secs(3),
                realm.db.save(id, (player.x, player.z))
            )
            .await,
            Ok(Ok(()))
        )
    {
        eprintln!("east-gate: guest position save unavailable");
    }
}
