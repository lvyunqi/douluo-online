use axum::{
    extract::{
        ws::{Message, WebSocket, WebSocketUpgrade},
        State,
    },
    http::StatusCode,
    response::{IntoResponse, Response},
    routing::get,
    Router,
};
use soul_field::{Field, Input, HZ, MAX_PACKET, SLOTS};
use std::{
    sync::Arc,
    time::{Duration, Instant},
};
use tokio::sync::{mpsc, oneshot, watch, Semaphore};
use tower_http::{compression::CompressionLayer, services::ServeDir};

type Snapshot = axum::body::Bytes;
enum Command {
    Join(oneshot::Sender<(usize, watch::Receiver<Snapshot>)>),
    Leave(usize),
    Move(usize, Input),
}
#[derive(Clone)]
struct Hub {
    commands: mpsc::Sender<Command>,
    slots: Arc<Semaphore>,
}

async fn run_field(mut inbox: mpsc::Receiver<Command>) {
    let mut world = Field::default();
    let mut peers: [Option<watch::Sender<Snapshot>>; SLOTS] = std::array::from_fn(|_| None);
    let mut ticks = tokio::time::interval(Duration::from_nanos(1_000_000_000 / u64::from(HZ)));
    ticks.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
    let mut frame = 0u32;
    let mut buffer = [0; MAX_PACKET];
    loop {
        ticks.tick().await;
        for _ in 0..256 {
            let Ok(command) = inbox.try_recv() else {
                break;
            };
            match command {
                Command::Join(reply) => {
                    if let Some(id) = world.join() {
                        let n = world.snapshot(id, &mut buffer);
                        let (tx, rx) = watch::channel(Snapshot::copy_from_slice(&buffer[..n]));
                        if reply.send((id, rx)).is_ok() {
                            peers[id] = Some(tx);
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
            }
        }
        world.step();
        frame = frame.wrapping_add(1);
        if !frame.is_multiple_of(3) {
            continue;
        }
        for (id, peer) in peers.iter().enumerate() {
            if let Some(tx) = peer {
                let n = world.snapshot(id, &mut buffer);
                if tx.borrow()[..] != buffer[..n] {
                    tx.send_replace(Snapshot::copy_from_slice(&buffer[..n]));
                }
            }
        }
    }
}

async fn play(mut socket: WebSocket, hub: Hub) {
    let (reply, joined) = oneshot::channel();
    if hub.commands.send(Command::Join(reply)).await.is_err() {
        return;
    }
    let Ok((id, mut snaps)) = joined.await else {
        return;
    };
    let first = snaps.borrow_and_update().clone();
    if socket.send(Message::Binary(first)).await.is_ok() {
        let mut rate_start = Instant::now();
        let mut received = 0u16;
        loop {
            tokio::select! {
                packet=socket.recv()=>match packet {
                    Some(Ok(Message::Binary(data)))=>{
                        if rate_start.elapsed()>=Duration::from_secs(1){rate_start=Instant::now();received=0;}
                        received+=1;
                        let Some(input)=Input::decode(&data) else {break;};
                        if received>90 || hub.commands.try_send(Command::Move(id,input)).is_err(){break;}
                    }
                    Some(Ok(Message::Ping(_) | Message::Pong(_)))=>{},
                    _=>break,
                },
                changed=snaps.changed()=>{
                    if changed.is_err(){break;}
                    let data=snaps.borrow_and_update().clone();
                    if !matches!(tokio::time::timeout(Duration::from_secs(2),socket.send(Message::Binary(data))).await,Ok(Ok(()))){break;}
                }
            }
        }
    }
    let _ = hub.commands.send(Command::Leave(id)).await;
}

async fn upgrade(State(hub): State<Hub>, ws: WebSocketUpgrade) -> Response {
    let Ok(slot) = hub.slots.clone().try_acquire_owned() else {
        return StatusCode::SERVICE_UNAVAILABLE.into_response();
    };
    ws.max_message_size(128)
        .max_frame_size(128)
        .on_upgrade(move |socket| async move {
            play(socket, hub).await;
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
    let app = Router::new()
        .route("/play", get(upgrade))
        .route("/health", get(|| async { "ok" }))
        .layer(CompressionLayer::new())
        .with_state(Hub {
            commands,
            slots: Arc::new(Semaphore::new(SLOTS)),
        });
    let app = if let Ok(web_address) = std::env::var("DEMO_WEB_BIND") {
        let web = tokio::net::TcpListener::bind(&web_address)
            .await
            .expect("bind DEMO_WEB_BIND");
        let static_app = Router::new().fallback_service(files);
        tokio::spawn(async move {
            axum::serve(web, static_app).await.expect("serve web");
        });
        app
    } else {
        app.fallback_service(files)
    };
    let socket = tokio::net::TcpListener::bind(&address)
        .await
        .expect("bind DEMO_BIND");
    println!("Soul Field demo listening on {address}");
    axum::serve(socket, app).await.expect("serve demo");
}
