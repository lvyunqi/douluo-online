use super::test_guest::{decode, TestGuests};
use super::{
    profile, spawn,
    store::{credential_digest, Store},
};
use argon2::{
    password_hash::{PasswordHash, SaltString},
    Argon2, PasswordHasher, PasswordVerifier,
};
use axum::{
    extract::{DefaultBodyLimit, State},
    http::{header, HeaderMap, HeaderValue, StatusCode, Uri},
    response::{IntoResponse, Response},
    routing::{get, post},
    Json, Router,
};
use rand::random;
use serde::{Deserialize, Serialize};
use std::{sync::Arc, time::Duration};
use tokio::{
    sync::Semaphore,
    time::{interval, timeout, MissedTickBehavior},
};
use tokio_postgres::{error::SqlState, types::Json as PgJson, Client};
use unicode_normalization::UnicodeNormalization;

const COOKIE: &str = "__Host-douluo";
const DUMMY_HASH: &str = "$argon2id$v=19$m=19456,t=2,p=1$MDEyMzQ1Njc4OWFiY2RlZg$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
const DB_TIMEOUT: Duration = Duration::from_secs(4);

#[derive(Clone)]
struct Auth {
    db: Arc<Store>,
    hashes: Arc<Semaphore>,
    test_guests: TestGuests,
}

#[derive(Clone, Copy)]
struct Failure(StatusCode, &'static str);

const UNAVAILABLE: Failure = Failure(StatusCode::SERVICE_UNAVAILABLE, "服务暂时不可用");
const FORBIDDEN: Failure = Failure(StatusCode::FORBIDDEN, "请求来源无效");
const LOGIN: Failure = Failure(StatusCode::UNAUTHORIZED, "请登录");
const INVALID: Failure = Failure(StatusCode::UNAUTHORIZED, "账号或凭据错误");
const CONFLICT: Failure = Failure(StatusCode::CONFLICT, "账号或角色已存在");
const LOCKED: Failure = Failure(StatusCode::TOO_MANY_REQUESTS, "请求过多，请稍后再试");
const BAD_INPUT: Failure = Failure(StatusCode::BAD_REQUEST, "请检查输入格式");

impl From<tokio_postgres::Error> for Failure {
    fn from(error: tokio_postgres::Error) -> Self {
        if error.code() == Some(&SqlState::UNIQUE_VIOLATION) {
            CONFLICT
        } else {
            UNAVAILABLE
        }
    }
}

impl IntoResponse for Failure {
    fn into_response(self) -> Response {
        (self.0, Json(ErrorBody { error: self.1 })).into_response()
    }
}

#[derive(Serialize)]
struct ErrorBody {
    error: &'static str,
}

pub(crate) fn router(db: Arc<Store>, test_guests: TestGuests) -> Router {
    let state = Auth {
        db,
        hashes: Arc::new(Semaphore::new(4)),
        test_guests,
    };
    let cleanup = state.clone();
    tokio::spawn(async move {
        // Stagger initial schema access against the world coordinator.
        tokio::time::sleep(Duration::from_secs(60)).await;
        let mut clock = interval(Duration::from_secs(3600));
        clock.set_missed_tick_behavior(MissedTickBehavior::Skip);
        loop {
            clock.tick().await;
            if let Ok(db) = cleanup.connection().await {
                let _ = db.batch_execute(
                    "DELETE FROM east_gate_play_ticket WHERE expires_at <= now();
                     DELETE FROM east_gate_session s USING east_gate_account a
                     WHERE a.id=s.account_id AND (s.expires_at<=now() OR s.auth_version<>a.auth_version);
                     DELETE FROM east_gate_auth_quota WHERE window_no < floor(extract(epoch from now()) / 300)::bigint - 1"
                ).await;
            }
        }
    });
    Router::new()
        .route("/api/v1/auth/register", post(register))
        .route("/api/v1/auth/login", post(login))
        .route("/api/v1/auth/me", get(me))
        .route("/api/v1/auth/logout", post(logout))
        .route("/api/v1/auth/recovery-code", post(recovery_code))
        .route("/api/v1/auth/reset-password", post(reset_password))
        .route("/api/v1/characters", post(create_character))
        .route("/api/v1/characters/appearance", post(update_appearance))
        .route("/api/v1/characters/claim-guest", post(claim_guest))
        .route("/api/v1/characters/play-ticket", post(issue_ticket))
        .layer(DefaultBodyLimit::max(4096))
        .layer(axum::middleware::map_response(
            |mut response: Response| async move {
                response
                    .headers_mut()
                    .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
                response
            },
        ))
        .with_state(state)
}

impl Auth {
    async fn connection(&self) -> Result<Arc<Client>, Failure> {
        timeout(DB_TIMEOUT, self.db.connection())
            .await
            .map_err(|_| UNAVAILABLE)?
            .map_err(|_| UNAVAILABLE)
    }

    async fn charge(&self, db: &Client, key: &str, limit: i32) -> Result<(), Failure> {
        db.execute(
            "INSERT INTO east_gate_auth_quota VALUES ($1, floor(extract(epoch from now())/300)::bigint,1)
             ON CONFLICT (key) DO UPDATE SET window_no=EXCLUDED.window_no,
              attempts=CASE WHEN east_gate_auth_quota.window_no < EXCLUDED.window_no
                            THEN 1 ELSE east_gate_auth_quota.attempts+1 END
             WHERE east_gate_auth_quota.window_no < EXCLUDED.window_no OR east_gate_auth_quota.attempts < $2",
            &[&key, &limit],
        ).await?.eq(&1).then_some(()).ok_or(LOCKED)
    }

    async fn hash(&self, password: String, verify: Option<String>) -> Result<String, Failure> {
        let permit = self
            .hashes
            .clone()
            .try_acquire_owned()
            .map_err(|_| LOCKED)?;
        tokio::task::spawn_blocking(move || {
            let _permit = permit;
            if let Some(phc) = verify {
                let parsed = PasswordHash::new(&phc).map_err(|_| UNAVAILABLE)?;
                Argon2::default()
                    .verify_password(password.as_bytes(), &parsed)
                    .map_err(|_| INVALID)?;
                return Ok(phc);
            }
            let salt = SaltString::encode_b64(&random::<[u8; 16]>()).map_err(|_| UNAVAILABLE)?;
            Argon2::default()
                .hash_password(password.as_bytes(), &salt)
                .map(|hash| hash.to_string())
                .map_err(|_| UNAVAILABLE)
        })
        .await
        .map_err(|_| UNAVAILABLE)?
    }
}

fn trusted(headers: &HeaderMap) -> Result<(), Failure> {
    if headers.get("x-douluo-request").is_none_or(|v| v != "1") {
        return Err(FORBIDDEN);
    }
    let origin = headers
        .get(header::ORIGIN)
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.parse::<Uri>().ok());
    let host = headers.get(header::HOST).and_then(|v| v.to_str().ok());
    if origin.as_ref().is_some_and(|origin| {
        matches!(origin.scheme_str(), Some("https" | "http"))
            && host.is_some()
            && origin.authority().map(|a| a.as_str()) == host
    }) && headers
        .get("sec-fetch-site")
        .is_none_or(|v| v == "same-origin")
    {
        Ok(())
    } else {
        Err(FORBIDDEN)
    }
}

fn secret() -> (String, [u8; 32]) {
    use std::fmt::Write;
    let raw = random::<[u8; 32]>();
    let mut hex = String::with_capacity(64);
    for byte in &raw {
        let _ = write!(hex, "{byte:02x}");
    }
    (hex, credential_digest(&raw))
}

fn cookie(headers: &HeaderMap) -> Option<[u8; 32]> {
    let raw = headers
        .get(header::COOKIE)?
        .to_str()
        .ok()?
        .split(';')
        .find_map(|part| part.trim().strip_prefix("__Host-douluo="))?;
    decode::<32>(raw).map(|token| credential_digest(&token))
}

fn session_cookie(raw: &str, ttl: u32) -> HeaderValue {
    HeaderValue::from_str(&format!(
        "{COOKIE}={raw}; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age={ttl}"
    ))
    .expect("cookie is generated from hexadecimal bytes")
}

#[derive(Deserialize)]
struct Credentials {
    login: String,
    password: String,
}

fn login_key(input: &str) -> Result<String, Failure> {
    if !(4..=32).contains(&input.len())
        || !input
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || c == b'_')
    {
        return Err(BAD_INPUT);
    }
    Ok(input.to_ascii_lowercase())
}

fn password_valid(password: &str) -> Result<(), Failure> {
    (15..=128)
        .contains(&password.chars().count())
        .then_some(())
        .ok_or(BAD_INPUT)
}

async fn session(db: &Client, headers: &HeaderMap) -> Result<(i64, [u8; 32]), Failure> {
    let digest = cookie(headers).ok_or(LOGIN)?;
    let row = db
        .query_opt(
            "SELECT account_id FROM east_gate_active_session WHERE digest=$1",
            &[&digest.as_slice()],
        )
        .await?
        .ok_or(LOGIN)?;
    Ok((row.get(0), digest))
}

async fn new_session(
    db: &Client,
    account: i64,
    phc: &str,
    headers: &HeaderMap,
) -> Result<Response, Failure> {
    let (raw, digest) = secret();
    let old = cookie(headers).map(|v| v.to_vec());
    let changed = db.execute(
        "WITH active AS (
            SELECT id,auth_version FROM east_gate_account WHERE id=$1 AND password_phc=$2 FOR SHARE
         ), retired AS (DELETE FROM east_gate_session WHERE digest=$4 AND EXISTS(SELECT 1 FROM active))
         INSERT INTO east_gate_session(digest,account_id,expires_at,auth_version)
         SELECT $3,id,now()+interval '30 days',auth_version FROM active",
        &[&account, &phc, &digest.as_slice(), &old],
    ).await?;
    if changed == 0 {
        return Err(INVALID);
    }
    Ok((
        StatusCode::NO_CONTENT,
        [(header::SET_COOKIE, session_cookie(&raw, 2592000))],
    )
        .into_response())
}

#[derive(Deserialize)]
struct Registration {
    #[serde(flatten)]
    credentials: Credentials,
    claim: Option<Claim>,
}

async fn register(
    State(auth): State<Auth>,
    headers: HeaderMap,
    Json(input): Json<Registration>,
) -> Result<Response, Failure> {
    trusted(&headers)?;
    let key = login_key(&input.credentials.login)?;
    password_valid(&input.credentials.password)?;
    let (guest, name) = match input.claim {
        Some(_) if !auth.test_guests.authorizes(&headers) => return Err(FORBIDDEN),
        Some(claim) => (
            Some(credential_digest(&decode::<32>(&claim.credential).ok_or(BAD_INPUT)?).to_vec()),
            Some(display_name(&claim.name)?),
        ),
        None => (None, None),
    };
    let db = auth.connection().await?;
    auth.charge(&db, "!register", 120).await?;
    let phc = auth.hash(input.credentials.password, None).await?;
    let (raw, digest) = secret();
    let old = cookie(&headers).map(|v| v.to_vec());
    let written = db.execute(
        "WITH target AS (
            SELECT id FROM east_gate_guest WHERE credential=$4 AND account_id IS NULL FOR UPDATE
         ), created AS (
            INSERT INTO east_gate_account(login_key,password_phc)
            SELECT $1,$2 WHERE $4::bytea IS NULL OR EXISTS(SELECT 1 FROM target)
            RETURNING id,auth_version
         ), claimed AS (
            UPDATE east_gate_guest p SET account_id=created.id,display_name=$5
            FROM created,target WHERE p.id=target.id RETURNING p.id
         ), growth AS (
            INSERT INTO east_gate_player_growth(player_id) SELECT id FROM claimed ON CONFLICT DO NOTHING
         ), retired AS (
            DELETE FROM east_gate_session WHERE digest=$6 AND EXISTS(SELECT 1 FROM created)
         ) INSERT INTO east_gate_session(digest,account_id,expires_at,auth_version)
         SELECT $3,id,now()+interval '30 days',auth_version FROM created",
        &[&key, &phc, &digest.as_slice(), &guest, &name, &old],
    ).await?;
    if written == 0 {
        return Err(CONFLICT);
    }
    Ok((
        StatusCode::NO_CONTENT,
        [(header::SET_COOKIE, session_cookie(&raw, 2592000))],
    )
        .into_response())
}

async fn login(
    State(auth): State<Auth>,
    headers: HeaderMap,
    Json(input): Json<Credentials>,
) -> Result<Response, Failure> {
    trusted(&headers)?;
    let key = login_key(&input.login).map_err(|_| INVALID)?;
    password_valid(&input.password).map_err(|_| INVALID)?;
    let db = auth.connection().await?;
    auth.charge(&db, &key, 20).await?;
    let row = db
        .query_opt(
            "SELECT id,password_phc FROM east_gate_account WHERE login_key=$1",
            &[&key],
        )
        .await?;
    let phc = row
        .as_ref()
        .map_or_else(|| DUMMY_HASH.to_owned(), |row| row.get::<_, String>(1));
    let phc = auth.hash(input.password, Some(phc)).await?;
    let id: i64 = row.ok_or(INVALID)?.get(0);
    new_session(&db, id, &phc, &headers).await
}

async fn logout(State(auth): State<Auth>, headers: HeaderMap) -> Result<Response, Failure> {
    trusted(&headers)?;
    if let Some(digest) = cookie(&headers) {
        auth.connection()
            .await?
            .execute(
                "DELETE FROM east_gate_session WHERE digest=$1",
                &[&digest.as_slice()],
            )
            .await?;
    }
    Ok((
        StatusCode::NO_CONTENT,
        [(header::SET_COOKIE, session_cookie("", 0))],
    )
        .into_response())
}

#[derive(Deserialize)]
struct Password {
    password: String,
}

#[derive(Serialize)]
struct SecretBody {
    secret: String,
}

async fn recovery_code(
    State(auth): State<Auth>,
    headers: HeaderMap,
    Json(input): Json<Password>,
) -> Result<Json<SecretBody>, Failure> {
    trusted(&headers)?;
    password_valid(&input.password)?;
    let db = auth.connection().await?;
    let (account, session_digest) = session(&db, &headers).await?;
    auth.charge(&db, &format!("!recovery:{account}"), 10)
        .await?;
    let row = db
        .query_one(
            "SELECT password_phc FROM east_gate_account WHERE id=$1",
            &[&account],
        )
        .await?;
    let phc = auth.hash(input.password, Some(row.get(0))).await?;
    let (raw, digest) = secret();
    let written = db
        .execute(
            "WITH owner AS (
            SELECT id FROM east_gate_account WHERE id=$1 AND password_phc=$2 FOR SHARE
         ), active AS (
            SELECT account_id FROM east_gate_active_session
            WHERE account_id IN (SELECT id FROM owner) AND digest=$3 FOR SHARE
         ) INSERT INTO east_gate_recovery_code SELECT $4,account_id FROM active
         ON CONFLICT(account_id) DO UPDATE SET digest=EXCLUDED.digest",
            &[
                &account,
                &phc,
                &session_digest.as_slice(),
                &digest.as_slice(),
            ],
        )
        .await?;
    if written == 0 {
        return Err(INVALID);
    }
    Ok(Json(SecretBody { secret: raw }))
}

#[derive(Deserialize)]
struct Reset {
    login: String,
    code: String,
    password: String,
}

async fn reset_password(
    State(auth): State<Auth>,
    headers: HeaderMap,
    Json(input): Json<Reset>,
) -> Result<StatusCode, Failure> {
    trusted(&headers)?;
    let key = login_key(&input.login)?;
    password_valid(&input.password)?;
    let digest = decode::<32>(&input.code)
        .map(|raw| credential_digest(&raw))
        .ok_or(INVALID)?;
    let db = auth.connection().await?;
    auth.charge(&db, &format!("!reset:{key}"), 10).await?;
    let eligible = db
        .query_opt(
            "SELECT 1 FROM east_gate_recovery_code r JOIN east_gate_account a ON a.id=r.account_id
         WHERE r.digest=$1 AND a.login_key=$2",
            &[&digest.as_slice(), &key],
        )
        .await?;
    if eligible.is_none() {
        return Err(INVALID);
    }
    let phc = auth.hash(input.password, None).await?;
    let changed = db.execute(
        "WITH owner AS (
             SELECT id FROM east_gate_account WHERE login_key=$1 FOR UPDATE
         ), consumed AS (
             DELETE FROM east_gate_recovery_code WHERE digest=$2 AND account_id IN (SELECT id FROM owner)
             RETURNING account_id
         ) UPDATE east_gate_account SET password_phc=$3,auth_version=auth_version+1
           WHERE id IN (SELECT account_id FROM consumed)",
        &[&key, &digest.as_slice(), &phc],
    ).await?;
    if changed == 0 {
        return Err(INVALID);
    }
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Serialize)]
struct Birth {
    city_id: String,
    point_id: String,
    catalog_version: i16,
}

#[derive(Serialize)]
struct Character {
    id: i32,
    name: String,
    appearance: Option<profile::Appearance>,
    level: Option<i16>,
    xp_into_level: i32,
    revision: i64,
    rules_version: i16,
    stats: Option<profile::Stats>,
    elements: [profile::ElementStat; 9],
    birth: Option<Birth>,
    respawn_point_id: Option<String>,
}

#[derive(Serialize)]
struct Me {
    character: Option<Character>,
}

async fn me(State(auth): State<Auth>, headers: HeaderMap) -> Result<Json<Me>, Failure> {
    let db = auth.connection().await?;
    let (account, _) = session(&db, &headers).await?;
    let row = db.query_opt(
        "SELECT p.id,p.display_name,g.level,coalesce(g.xp_into_level,0), coalesce(g.revision,0),
         coalesce(g.rules_version,1::smallint),coalesce(g.points,'{0,0,0,0,0}'::smallint[]),
         p.birth_city_id,p.birth_point_id,p.birth_catalog_version,p.respawn_point_id,p.appearance
         FROM east_gate_guest p LEFT JOIN east_gate_player_growth g ON g.player_id=p.id WHERE p.account_id=$1",
        &[&account],
    ).await?;
    let character = if let Some(row) = row {
        let id: i32 = row.get(0);
        let points: Vec<i16> = row.get(6);
        let points = points.try_into().map_err(|_| UNAVAILABLE)?;
        let level: Option<i16> = row.get(2);
        let birth = match (row.get(7), row.get(8), row.get(9)) {
            (Some(city_id), Some(point_id), Some(catalog_version)) => Some(Birth {
                city_id,
                point_id,
                catalog_version,
            }),
            _ => None,
        };
        let totals = db
            .query(
                "SELECT element,SUM(damage_bps),SUM(resistance_bps)
             FROM east_gate_element_modifier WHERE player_id=$1 GROUP BY element",
                &[&id],
            )
            .await?
            .into_iter()
            .map(|row| (row.get(0), row.get(1), row.get(2)))
            .collect::<Vec<_>>();
        Some(Character {
            id,
            name: row.get(1),
            appearance: row
                .try_get::<_, Option<PgJson<profile::Appearance>>>(11)?
                .map(|PgJson(appearance)| appearance),
            level,
            xp_into_level: row.get(3),
            revision: row.get(4),
            rules_version: row.get(5),
            stats: level.map(|level| profile::derive(level, points)),
            elements: profile::elements(&totals),
            birth,
            respawn_point_id: row.get(10),
        })
    } else {
        None
    };
    Ok(Json(Me { character }))
}

#[derive(Deserialize)]
struct CharacterDraft {
    name: String,
    appearance: Option<profile::Appearance>,
}

fn display_name(input: &str) -> Result<String, Failure> {
    let name: String = input.trim().nfc().collect();
    let valid = (1..=16).contains(&name.chars().count()) && !name.chars()
        .any(|c| c.is_control() || matches!(c, '\u{200b}'..='\u{200f}' | '\u{202a}'..='\u{202e}' | '\u{2060}'..='\u{206f}'));
    valid.then_some(name).ok_or(BAD_INPUT)
}

#[derive(Serialize)]
struct CharacterId {
    id: i32,
}

async fn create_character(
    State(auth): State<Auth>,
    headers: HeaderMap,
    Json(input): Json<CharacterDraft>,
) -> Result<Json<CharacterId>, Failure> {
    trusted(&headers)?;
    let name = display_name(&input.name)?;
    let appearance = input.appearance;
    if appearance.as_ref().is_some_and(|look| !look.is_valid()) {
        return Err(BAD_INPUT);
    }
    let appearance = appearance.map(PgJson);
    let db = auth.connection().await?;
    let (_, session_digest) = session(&db, &headers).await?;
    let spawn = spawn::INITIAL;
    let (x, z) = spawn.position().ok_or(UNAVAILABLE)?;
    for _ in 0..10 {
        let id = rand::random_range(10_000_000_i32..100_000_000);
        let (_, digest) = secret();
        let row = db.query_opt(
            "WITH active AS MATERIALIZED (
                SELECT account_id FROM east_gate_active_session WHERE digest=$1 FOR SHARE
             ), existing AS (
                SELECT p.id FROM east_gate_guest p JOIN active USING(account_id)
             ), created AS (
                INSERT INTO east_gate_guest(
                    id,credential,account_id,display_name,birth_city_id,birth_point_id,
                    birth_catalog_version,respawn_point_id,expanded_x,expanded_z,first_entry_pending,
                    appearance
                )
                  SELECT $2::integer,$3::bytea,account_id,$4::text,$5::text,$6::text,
                    $7::smallint,$6::text,$8::integer,$9::integer,true,$10::jsonb FROM active
                  WHERE NOT EXISTS(SELECT 1 FROM existing)
                  ON CONFLICT DO NOTHING RETURNING id
             ), growth AS (
                INSERT INTO east_gate_player_growth(player_id) SELECT id FROM created RETURNING player_id
             ) SELECT coalesce((SELECT player_id FROM growth),(SELECT id FROM existing)) FROM active",
            &[
                &session_digest.as_slice(), &id, &digest.as_slice(), &name, &spawn.city_id,
                &spawn.point_id, &spawn::CATALOG_VERSION, &x, &z, &appearance,
            ],
        ).await?;
        if let Some(id) = row.ok_or(LOGIN)?.get(0) {
            return Ok(Json(CharacterId { id }));
        }
        // A concurrent insert can win after this statement's snapshot. Read again.
    }
    Err(UNAVAILABLE)
}

#[derive(Deserialize)]
struct AppearanceUpdate {
    character_id: i32,
    appearance: profile::Appearance,
}

async fn update_appearance(
    State(auth): State<Auth>,
    headers: HeaderMap,
    Json(input): Json<AppearanceUpdate>,
) -> Result<StatusCode, Failure> {
    trusted(&headers)?;
    let digest = cookie(&headers).ok_or(LOGIN)?;
    if !input.appearance.is_valid() {
        return Err(BAD_INPUT);
    }
    let appearance = PgJson(input.appearance);
    let db = auth.connection().await?;
    let row = db
        .query_opt(
            "WITH active AS MATERIALIZED (
                 SELECT account_id FROM east_gate_active_session WHERE digest=$1 FOR SHARE
             ), updated AS (
                 UPDATE east_gate_guest p SET appearance=$3 FROM active
                 WHERE p.id=$2 AND p.account_id=active.account_id RETURNING p.id
             ) SELECT EXISTS (SELECT 1 FROM updated) FROM active",
            &[&digest.as_slice(), &input.character_id, &appearance],
        )
        .await?
        .ok_or(LOGIN)?;
    if !row.get::<_, bool>(0) {
        return Err(Failure(StatusCode::NOT_FOUND, "当前账号下没有这个角色"));
    }
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Deserialize)]
struct Claim {
    credential: String,
    name: String,
}

async fn claim_guest(
    State(auth): State<Auth>,
    headers: HeaderMap,
    Json(input): Json<Claim>,
) -> Result<Json<CharacterId>, Failure> {
    trusted(&headers)?;
    if !auth.test_guests.authorizes(&headers) {
        return Err(FORBIDDEN);
    }
    let name = display_name(&input.name)?;
    let digest = decode::<32>(&input.credential)
        .map(|raw| credential_digest(&raw))
        .ok_or(BAD_INPUT)?;
    let db = auth.connection().await?;
    let (_, session_digest) = session(&db, &headers).await?;
    let row = db.query_opt(
        "WITH active AS (
             SELECT account_id FROM east_gate_active_session WHERE digest=$1 FOR SHARE
         ), claimed AS (
             UPDATE east_gate_guest p SET account_id=active.account_id,
               display_name=coalesce(p.display_name,$3) FROM active
             WHERE credential=$2 AND (p.account_id IS NULL OR p.account_id=active.account_id)
             RETURNING p.id
         ), growth AS (
             INSERT INTO east_gate_player_growth(player_id) SELECT id FROM claimed ON CONFLICT DO NOTHING
         ) SELECT id FROM claimed",
        &[&session_digest.as_slice(), &digest.as_slice(), &name],
    ).await?.ok_or(CONFLICT)?;
    Ok(Json(CharacterId { id: row.get(0) }))
}

async fn issue_ticket(
    State(auth): State<Auth>,
    headers: HeaderMap,
) -> Result<Json<SecretBody>, Failure> {
    trusted(&headers)?;
    let db = auth.connection().await?;
    let (account, session_digest) = session(&db, &headers).await?;
    auth.charge(&db, &format!("!ticket:{account}"), 120).await?;
    let (raw, digest) = secret();
    let written = db
        .execute(
            "WITH active AS (
            SELECT digest,account_id FROM east_gate_active_session WHERE digest=$1 FOR SHARE
         )
         INSERT INTO east_gate_play_ticket
          SELECT $2,active.digest,p.id,now()+interval '30 seconds' FROM active
          JOIN east_gate_guest p ON p.account_id=active.account_id",
            &[&session_digest.as_slice(), &digest.as_slice()],
        )
        .await?;
    if written == 0 {
        return Err(CONFLICT);
    }
    Ok(Json(SecretBody { secret: raw }))
}
