use super::{accept, create_realm, store, Realm, WorldMap, LIMIT, MAX_NAMEPLATE_PACKET};
use axum::{
    body::Bytes,
    extract::{
        ws::{Message, WebSocket},
        State, WebSocketUpgrade,
    },
    http::{
        header::{AUTHORIZATION, CACHE_CONTROL, HOST},
        HeaderMap, HeaderValue, Request, StatusCode,
    },
    response::{IntoResponse, Response},
    routing::get,
    Router,
};
use futures_util::{SinkExt, StreamExt};
use http_body_util::Empty;
use hyper_util::rt::TokioIo;
use std::{
    collections::HashMap,
    env,
    net::{IpAddr, SocketAddr},
    sync::{Arc, Mutex},
    time::Duration,
};
use tokio::{
    net::TcpStream,
    sync::{watch, Semaphore},
    time::{interval, sleep_until, timeout, Instant, MissedTickBehavior},
};
use tokio_postgres::Row;
use tokio_tungstenite::{
    client_async_with_config,
    tungstenite::{
        client::IntoClientRequest,
        protocol::{Message as PeerMessage, WebSocketConfig},
    },
    WebSocketStream,
};

const REFRESH: Duration = Duration::from_millis(750);
const QUERY_TIMEOUT: Duration = Duration::from_millis(650);
const LEASE_MARGIN: Duration = Duration::from_millis(250);
const PEER_TIMEOUT: Duration = Duration::from_secs(2);
const INTERNAL_PATH: &str = "/alpha/internal/play";
const INTERNAL_READY: &str = "/alpha/internal/ready";

pub(crate) struct Config {
    node: String,
    peers: HashMap<String, SocketAddr>,
    auth: HeaderValue,
    digest: [u8; 32],
}

fn name(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 32
        && value
            .bytes()
            .all(|ch| ch.is_ascii_alphanumeric() || ch == b'-')
}

fn internal_address(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(ip) => ip.is_loopback() || ip.is_private(),
        IpAddr::V6(ip) => ip.is_loopback() || ip.is_unique_local(),
    }
}

impl Config {
    pub(crate) fn from_env() -> Result<Option<Self>, &'static str> {
        let node = env::var("DOULUO_CLUSTER_NODE").ok();
        let peers = env::var("DOULUO_CLUSTER_PEERS").ok();
        let token = env::var("DOULUO_CLUSTER_TOKEN").ok();
        let (node, peers, token) = match (node, peers, token) {
            (None, None, None) => return Ok(None),
            (Some(node), Some(peers), Some(token)) => (node, peers, token),
            _ => return Err("set NODE, PEERS and TOKEN together"),
        };
        if !name(&node)
            || !(32..=256).contains(&token.len())
            || !token
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_'))
            || env::var_os("DOULUO_DATABASE_URL").is_none()
        {
            return Err("invalid node, token or PostgreSQL configuration");
        }
        let auth =
            HeaderValue::from_str(&format!("Bearer {token}")).map_err(|_| "invalid token")?;
        let digest = store::credential_digest(auth.as_bytes());
        let mut directory = HashMap::new();
        for peer in peers.split(',') {
            let (key, value) = peer
                .trim()
                .split_once('=')
                .ok_or("invalid peer directory")?;
            let address: SocketAddr = value.parse().map_err(|_| "invalid peer address")?;
            if !name(key)
                || address.port() == 0
                || !internal_address(address.ip())
                || directory.values().any(|other| *other == address)
                || directory.insert(key.into(), address).is_some()
            {
                return Err("peer names and private addresses must be unique");
            }
        }
        if !directory.contains_key(&node) {
            return Err("peer directory must include the local node");
        }
        Ok(Some(Self {
            node,
            peers: directory,
            auth,
            digest,
        }))
    }

    fn authorizes(&self, headers: &HeaderMap) -> bool {
        let Some(header) = headers.get(AUTHORIZATION) else {
            return false;
        };
        let incoming = store::credential_digest(header.as_bytes());
        incoming
            .iter()
            .zip(self.digest)
            .fold(0, |diff, (a, b)| diff | (a ^ b))
            == 0
    }
}

#[derive(Clone)]
struct Leader {
    node: String,
    epoch: i64,
    deadline: Instant,
    reachable: bool,
}

#[derive(Clone)]
pub(crate) struct Lease {
    node: String,
    epoch: i64,
    leader: watch::Receiver<Option<Leader>>,
}

impl Lease {
    pub(crate) fn epoch(&self) -> i64 {
        self.epoch
    }

    pub(crate) async fn lost(mut self) {
        loop {
            let deadline = {
                let current = self.leader.borrow_and_update();
                current
                    .as_ref()
                    .filter(|leader| leader.node == self.node && leader.epoch == self.epoch)
                    .map(|leader| leader.deadline)
            };
            let Some(deadline) = deadline else {
                return;
            };
            tokio::select! {
                biased;
                _ = sleep_until(deadline) => return,
                result = self.leader.changed() => if result.is_err() { return; },
            }
        }
    }
}

struct Node {
    config: Config,
    leader: watch::Sender<Option<Leader>>,
    realm: Mutex<Option<(i64, Realm)>>,
    proxy_slots: Arc<Semaphore>,
}

impl Node {
    fn leader(&self) -> Option<Leader> {
        self.leader
            .borrow()
            .as_ref()
            .filter(|leader| leader.deadline > Instant::now())
            .cloned()
    }

    fn local(&self, leader: &Leader) -> Option<(Realm, Lease)> {
        if leader.node != self.config.node {
            return None;
        }
        self.realm
            .lock()
            .unwrap()
            .as_ref()
            .filter(|(epoch, _)| *epoch == leader.epoch)
            .map(|(_, realm)| (realm.clone(), self.lease(leader)))
    }

    fn lease(&self, leader: &Leader) -> Lease {
        Lease {
            node: leader.node.clone(),
            epoch: leader.epoch,
            leader: self.leader.subscribe(),
        }
    }
}

pub(crate) fn routers(
    config: Config,
    map: Arc<WorldMap>,
    db: Arc<store::Store>,
) -> (Router, Router) {
    let (leader, _) = watch::channel(None);
    let node = Arc::new(Node {
        config,
        leader,
        realm: Mutex::new(None),
        proxy_slots: Arc::new(Semaphore::new(LIMIT)),
    });
    tokio::spawn(coordinate(Arc::clone(&node), map, db));
    let public = Router::new()
        .route("/alpha/play", get(public))
        .route("/alpha/ready", get(ready))
        .with_state(Arc::clone(&node));
    let internal = Router::new()
        .route(INTERNAL_PATH, get(internal))
        .route(INTERNAL_READY, get(internal_ready))
        .with_state(node);
    (public, internal)
}

async fn observe(store: &store::Store, node: &str, holder: &[u8]) -> Result<Row, ()> {
    let db = store.connection().await.map_err(|_| ())?;
    let own = db
        .query_opt(
            "UPDATE east_gate_world_lease SET
          epoch=CASE WHEN holder=$1 AND expires_at > clock_timestamp() THEN epoch ELSE epoch+1 END,
          holder=$1, node=$2, expires_at=clock_timestamp() + interval '5 seconds'
         WHERE world AND (holder=$1 OR expires_at <= clock_timestamp())
         RETURNING holder,node,epoch,5000::bigint",
            &[&holder, &node],
        )
        .await
        .map_err(|_| ())?;
    if let Some(row) = own {
        return Ok(row);
    }
    db.query_one(
        "SELECT holder,node,epoch,GREATEST(0, EXTRACT(EPOCH FROM expires_at-clock_timestamp()) * 1000)::bigint
         FROM east_gate_world_lease WHERE world AND expires_at > clock_timestamp()",
        &[],
    ).await.map_err(|_| ())
}

async fn coordinate(node: Arc<Node>, map: Arc<WorldMap>, db: Arc<store::Store>) {
    let coordinator = store::Store::default();
    let mut clock = interval(REFRESH);
    clock.set_missed_tick_behavior(MissedTickBehavior::Skip);
    let mut holder = rand::random::<[u8; 16]>();
    let mut last_local_deadline = None;
    loop {
        let _ = clock.tick().await;
        let started = Instant::now();
        if last_local_deadline.is_some_and(|deadline| started >= deadline) {
            holder = rand::random::<[u8; 16]>();
            last_local_deadline = None;
        }
        let Ok(Ok(row)) = timeout(
            QUERY_TIMEOUT,
            observe(&coordinator, &node.config.node, &holder),
        )
        .await
        else {
            continue;
        };
        let selected: String = row.get(1);
        let epoch: i64 = row.get(2);
        let remaining_ms: i64 = row.get(3);
        let deadline = started
            + Duration::from_millis(remaining_ms.clamp(0, 5000) as u64)
                .saturating_sub(LEASE_MARGIN);
        let now = Instant::now();
        if deadline <= now {
            continue;
        }
        let local = row.get::<_, &[u8]>(0) == holder;
        if local && last_local_deadline.is_some_and(|previous| previous <= now) {
            holder = rand::random::<[u8; 16]>();
            last_local_deadline = None;
            continue;
        }
        // An equal name on another process is never local authority.
        if !local && selected == node.config.node {
            continue;
        }
        let reachable = if local {
            true
        } else if let Some(address) = node.config.peers.get(&selected) {
            matches!(
                timeout(
                    Duration::from_millis(500),
                    check_peer(*address, node.config.auth.clone())
                )
                .await,
                Ok(Ok(true))
            )
        } else {
            false
        };
        let leader = Leader {
            node: selected,
            epoch,
            deadline,
            reachable,
        };
        if local {
            last_local_deadline = Some(deadline);
            let mut realm = node.realm.lock().unwrap();
            let new_term = realm.as_ref().is_none_or(|(old, _)| *old != epoch);
            // Publish first so the new Realm's tick can observe its own lease.
            let lease = new_term.then(|| node.lease(&leader));
            node.leader.send_replace(Some(leader));
            if let Some(lease) = lease {
                *realm = Some((
                    epoch,
                    create_realm(Arc::clone(&map), Arc::clone(&db), Some(lease)),
                ));
                eprintln!(
                    "east-gate authority node={} epoch={epoch}",
                    node.config.node
                );
            }
        } else {
            node.leader.send_replace(Some(leader));
            node.realm.lock().unwrap().take();
        }
    }
}

pub(crate) fn readiness(usable: bool) -> Response {
    let code = if usable {
        StatusCode::OK
    } else {
        StatusCode::SERVICE_UNAVAILABLE
    };
    ([(CACHE_CONTROL, "no-store")], code).into_response()
}

async fn ready(State(node): State<Arc<Node>>) -> Response {
    let Some(leader) = node.leader() else {
        return readiness(false);
    };
    let usable = if leader.node == node.config.node {
        node.local(&leader).is_some()
    } else {
        leader.reachable
    };
    readiness(usable)
}

async fn internal_ready(State(node): State<Arc<Node>>, headers: HeaderMap) -> Response {
    if !node.config.authorizes(&headers) {
        return StatusCode::UNAUTHORIZED.into_response();
    }
    readiness(
        node.leader()
            .and_then(|leader| node.local(&leader))
            .is_some(),
    )
}

async fn check_peer(address: SocketAddr, auth: HeaderValue) -> Result<bool, ()> {
    let tcp = TcpStream::connect(address).await.map_err(|_| ())?;
    let (mut sender, connection) = hyper::client::conn::http1::handshake(TokioIo::new(tcp))
        .await
        .map_err(|_| ())?;
    let request = Request::get(INTERNAL_READY)
        .header(HOST, address.to_string())
        .header(AUTHORIZATION, auth)
        .body(Empty::<Bytes>::new())
        .map_err(|_| ())?;
    tokio::select! {
        biased;
        response = sender.send_request(request) => Ok(response.map_err(|_| ())?.status() == StatusCode::OK),
        _ = connection => Err(()),
    }
}

async fn internal(
    State(node): State<Arc<Node>>,
    headers: HeaderMap,
    ws: WebSocketUpgrade,
) -> Response {
    if !node.config.authorizes(&headers) {
        return StatusCode::UNAUTHORIZED.into_response();
    }
    let Some(leader) = node.leader() else {
        return StatusCode::SERVICE_UNAVAILABLE.into_response();
    };
    match node.local(&leader) {
        Some((realm, lease)) => accept(realm, ws, Some(lease)),
        None => StatusCode::SERVICE_UNAVAILABLE.into_response(),
    }
}

async fn public(State(node): State<Arc<Node>>, ws: WebSocketUpgrade) -> Response {
    let Some(leader) = node.leader() else {
        return StatusCode::SERVICE_UNAVAILABLE.into_response();
    };
    if let Some((realm, lease)) = node.local(&leader) {
        return accept(realm, ws, Some(lease));
    }
    if leader.node == node.config.node {
        return StatusCode::SERVICE_UNAVAILABLE.into_response();
    }
    let Ok(slot) = node.proxy_slots.clone().try_acquire_owned() else {
        return StatusCode::SERVICE_UNAVAILABLE.into_response();
    };
    let Some(&address) = node.config.peers.get(&leader.node) else {
        return StatusCode::SERVICE_UNAVAILABLE.into_response();
    };
    let peer = timeout(PEER_TIMEOUT, connect(address, node.config.auth.clone())).await;
    let Ok(Ok(peer)) = peer else {
        return StatusCode::SERVICE_UNAVAILABLE.into_response();
    };
    let lease = node.lease(&leader);
    ws.max_message_size(64)
        .max_frame_size(64)
        .on_upgrade(move |socket| async move {
            tokio::select! {
                biased;
                _ = lease.lost() => {}
                _ = proxy(socket, peer) => {}
            }
            drop(slot);
        })
}

async fn connect(address: SocketAddr, auth: HeaderValue) -> Result<WebSocketStream<TcpStream>, ()> {
    let tcp = TcpStream::connect(address).await.map_err(|_| ())?;
    tcp.set_nodelay(true).map_err(|_| ())?;
    let mut request = format!("ws://{address}{INTERNAL_PATH}")
        .into_client_request()
        .map_err(|_| ())?;
    request.headers_mut().insert(AUTHORIZATION, auth);
    let limit = 2048.max(MAX_NAMEPLATE_PACKET);
    let limits = WebSocketConfig::default()
        .max_message_size(Some(limit))
        .max_frame_size(Some(limit));
    let (socket, _) = client_async_with_config(request, tcp, Some(limits))
        .await
        .map_err(|_| ())?;
    Ok(socket)
}

async fn proxy(front: WebSocket, back: WebSocketStream<TcpStream>) {
    let (mut to_client, mut from_client) = front.split();
    let (mut to_world, mut from_world) = back.split();
    let upstream = async {
        while let Some(Ok(message)) = from_client.next().await {
            match message {
                Message::Binary(data) => {
                    if !matches!(
                        timeout(PEER_TIMEOUT, to_world.send(PeerMessage::Binary(data))).await,
                        Ok(Ok(()))
                    ) {
                        break;
                    }
                }
                Message::Ping(_) | Message::Pong(_) => {}
                _ => break,
            }
        }
    };
    let downstream = async {
        while let Some(Ok(message)) = from_world.next().await {
            match message {
                PeerMessage::Binary(data) => {
                    if !super::send(&mut to_client, data).await {
                        break;
                    }
                }
                PeerMessage::Ping(_) | PeerMessage::Pong(_) => {}
                _ => break,
            }
        }
    };
    tokio::select! { _ = upstream => {}, _ = downstream => {} }
}
