use axum::{
    extract::{
        ws::{Message, WebSocket, WebSocketUpgrade},
        OriginalUri, State,
    },
    http::StatusCode,
    response::{IntoResponse, Response},
    routing::get,
    Router,
};
use soul_field::{Field, Input, HZ, MAX_PACKET, SLOTS};
use std::{
    collections::VecDeque,
    net::SocketAddr,
    sync::Arc,
    time::{Duration, Instant},
};
use tokio::sync::{mpsc, oneshot, watch, Semaphore};
use tower_http::{compression::CompressionLayer, services::ServeDir};

type Snapshot = axum::body::Bytes;
enum Command {
    Join(bool, oneshot::Sender<(usize, watch::Receiver<Snapshot>)>),
    Leave(usize),
    Move(usize, Input),
    Tick(usize, u16, u8, Input),
}
#[derive(Clone)]
struct Hub {
    commands: mpsc::Sender<Command>,
    slots: Arc<Semaphore>,
}

struct Peer {
    tx: watch::Sender<Snapshot>,
    sequenced: bool,
    ack: u16,
    queue: VecDeque<(u16, u8, Input)>,
}

fn encode(
    world: &Field,
    id: usize,
    ack: Option<u16>,
    tick: u32,
    out: &mut [u8; MAX_PACKET + 7],
) -> usize {
    let n = world.snapshot(id, (&mut out[..MAX_PACKET]).try_into().unwrap());
    if let Some(seq) = ack {
        out[0] = 2;
        out[n..n + 2].copy_from_slice(&seq.to_le_bytes());
        out[n + 2] = world.subpixels(id);
        out[n + 3..n + 7].copy_from_slice(&tick.to_le_bytes());
        n + 7
    } else {
        n
    }
}

async fn run_field(mut inbox: mpsc::Receiver<Command>) {
    let mut world = Field::default();
    let mut peers: [Option<Peer>; SLOTS] = std::array::from_fn(|_| None);
    let mut ticks = tokio::time::interval(Duration::from_nanos(1_000_000_000 / u64::from(HZ)));
    ticks.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
    let mut frame = 0u32;
    let mut buffer = [0; MAX_PACKET + 7];
    loop {
        ticks.tick().await;
        for _ in 0..256 {
            let Ok(command) = inbox.try_recv() else {
                break;
            };
            match command {
                Command::Join(sequenced, reply) => {
                    if let Some(id) = world.join() {
                        let n = encode(&world, id, sequenced.then_some(0), frame, &mut buffer);
                        let (tx, rx) = watch::channel(Snapshot::copy_from_slice(&buffer[..n]));
                        if reply.send((id, rx)).is_ok() {
                            peers[id] = Some(Peer {
                                tx,
                                sequenced,
                                ack: 0,
                                queue: VecDeque::new(),
                            });
                        } else {
                            world.leave(id);
                        }
                    }
                }
                Command::Leave(id) => {
                    world.leave(id);
                    peers[id] = None;
                }
                Command::Move(id, input) => world.input(id, input),
                Command::Tick(id, seq, map, input) => {
                    if let Some(peer) = &mut peers[id] {
                        if peer.queue.len() >= 32 {
                            // Expire oldest commands on prolonged backlog without granting extra ticks.
                            peer.ack = peer.queue.pop_front().unwrap().0;
                        }
                        peer.queue.push_back((seq, map, input));
                    }
                }
            }
        }
        for (id, peer) in peers.iter_mut().enumerate() {
            if let Some(peer) = peer.as_mut().filter(|p| p.sequenced) {
                let mut input = Input::default();
                if let Some((seq, map, command)) = peer.queue.pop_front() {
                    peer.ack = seq;
                    if map == world.map(id) {
                        input = command;
                    }
                }
                world.input(id, input);
            }
        }
        world.step();
        frame = frame.wrapping_add(1);
        if !frame.is_multiple_of(3) {
            continue;
        }
        for (id, peer) in peers.iter().enumerate() {
            if let Some(peer) = peer {
                let n = encode(
                    &world,
                    id,
                    peer.sequenced.then_some(peer.ack),
                    frame,
                    &mut buffer,
                );
                let compare = n - if peer.sequenced { 4 } else { 0 };
                let changed = {
                    let last = peer.tx.borrow();
                    last.len() != n || last[..compare] != buffer[..compare]
                };
                if changed {
                    peer.tx
                        .send_replace(Snapshot::copy_from_slice(&buffer[..n]));
                }
            }
        }
    }
}

async fn send_packet(socket: &mut WebSocket, bytes: Snapshot) -> bool {
    matches!(
        tokio::time::timeout(Duration::from_secs(2), socket.send(Message::Binary(bytes))).await,
        Ok(Ok(()))
    )
}

async fn play(mut socket: WebSocket, hub: Hub, sequenced: bool) {
    let (reply, joined) = oneshot::channel();
    if hub
        .commands
        .send(Command::Join(sequenced, reply))
        .await
        .is_err()
    {
        return;
    }
    let Ok((id, mut snaps)) = joined.await else {
        return;
    };
    let first = snaps.borrow_and_update().clone();
    if send_packet(&mut socket, first).await {
        let mut rate_start = Instant::now();
        let mut received = 0u16;
        let mut next_seq = 1u16;
        loop {
            tokio::select! {
                packet=socket.recv()=>match packet {
                    Some(Ok(Message::Binary(data)))=>{
                        if rate_start.elapsed()>=Duration::from_secs(1){rate_start=Instant::now();received=0;}
                        received+=1;
                        if received>90 {break;}
                        if sequenced && data.len()==3 && data[0]==3 {
                            if !send_packet(&mut socket,data).await {break;}
                            continue;
                        }
                        let command = if sequenced {
                            if data.len()!=7 || data[0]!=2 || data[3]>1 {break;}
                            let seq=u16::from_le_bytes([data[1],data[2]]);
                            if seq!=next_seq {break;}
                            next_seq=next_seq.wrapping_add(1);
                            let Some(input)=Input::decode(&[1,data[4],data[5],data[6]]) else {break;};
                            Command::Tick(id,seq,data[3],input)
                        } else {
                            let Some(input)=Input::decode(&data) else {break;};
                            Command::Move(id,input)
                        };
                        if hub.commands.try_send(command).is_err(){break;}
                    }
                    Some(Ok(Message::Ping(_) | Message::Pong(_)))=>{},
                    _=>break,
                },
                changed=snaps.changed()=>{
                    if changed.is_err(){break;}
                    let data=snaps.borrow_and_update().clone();
                    if !send_packet(&mut socket,data).await {break;}
                }
            }
        }
    }
    let _ = hub.commands.send(Command::Leave(id)).await;
}

async fn upgrade(
    State(hub): State<Hub>,
    OriginalUri(uri): OriginalUri,
    ws: WebSocketUpgrade,
) -> Response {
    let Ok(slot) = hub.slots.clone().try_acquire_owned() else {
        return StatusCode::SERVICE_UNAVAILABLE.into_response();
    };
    ws.max_message_size(128)
        .max_frame_size(128)
        .on_upgrade(move |socket| async move {
            play(socket, hub, uri.query() == Some("v=2")).await;
            drop(slot);
        })
}

#[tokio::main]
async fn main() {
    let (commands, inbox) = mpsc::channel(256);
    tokio::spawn(run_field(inbox));
    let address = std::env::var("DEMO_BIND").unwrap_or_else(|_| "127.0.0.1:8080".into());
    let root = std::env::var("DEMO_WEB").unwrap_or_else(|_| "dist".into());
    let files = ServeDir::new(root).precompressed_br().precompressed_gzip();
    let (world_api, world_public) = east_gate::routers();
    let app = Router::new()
        .route("/play", get(upgrade))
        .route("/health", get(|| async { "ok" }))
        .layer(CompressionLayer::new())
        .with_state(Hub {
            commands,
            slots: Arc::new(Semaphore::new(SLOTS)),
        })
        .merge(world_api);
    let app = if let Ok(web_address) = std::env::var("DEMO_WEB_BIND") {
        let web = tokio::net::TcpListener::bind(&web_address)
            .await
            .expect("bind DEMO_WEB_BIND");
        let static_app = world_public.fallback_service(files);
        tokio::spawn(async move {
            axum::serve(web, static_app).await.expect("serve web");
        });
        app
    } else {
        app.fallback_service(files)
    };
    if let Ok(gm_address) = std::env::var("DOULUO_GM_BIND") {
        let gm_address: SocketAddr = gm_address.parse().expect("parse DOULUO_GM_BIND");
        assert!(
            gm_address.ip().is_loopback(),
            "DOULUO_GM_BIND must use loopback"
        );
        let gm = east_gate::gm_router().expect("configure DOULUO_GM_TOKENS");
        let gm_root = std::env::var("DOULUO_GM_WEB").unwrap_or_else(|_| "gm-dist".into());
        let gm = gm.fallback_service(ServeDir::new(gm_root));
        let gm_listener = tokio::net::TcpListener::bind(gm_address)
            .await
            .expect("bind DOULUO_GM_BIND");
        tokio::spawn(async move {
            axum::serve(gm_listener, gm).await.expect("serve GM");
        });
    }
    let socket = tokio::net::TcpListener::bind(&address)
        .await
        .expect("bind DEMO_BIND");
    println!("Soul Field demo listening on {address}");
    axum::serve(socket, app).await.expect("serve demo");
}
