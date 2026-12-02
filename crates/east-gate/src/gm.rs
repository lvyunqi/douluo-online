use crate::{
    progression::{valid_id, valid_text, AwakeningConfig},
    store::{credential_digest, Store},
};
use axum::{
    extract::{DefaultBodyLimit, Extension, Path, Query, Request, State},
    http::{header, HeaderValue, StatusCode},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::{get, put},
    Json, Router,
};
use serde::Deserialize;
use serde_json::{json, Value};
use std::sync::Arc;
use subtle::ConstantTimeEq;
use tokio_postgres::{types::Json as PgJson, Client};

#[derive(Clone)]
struct Gm {
    db: Arc<Store>,
    tokens: Arc<Vec<(String, [u8; 32])>>,
}

#[derive(Clone)]
struct Operator(String);

struct Error(StatusCode, &'static str);
type Reply = Result<Json<Value>, Error>;

const UNAVAILABLE: Error = Error(StatusCode::SERVICE_UNAVAILABLE, "数据库暂不可用，请重试");
const CONFLICT: Error = Error(StatusCode::CONFLICT, "记录已变更，请刷新后重新操作");
const MISSING: Error = Error(StatusCode::NOT_FOUND, "记录不存在");

impl IntoResponse for Error {
    fn into_response(self) -> Response {
        (self.0, Json(json!({"error": self.1}))).into_response()
    }
}

impl From<tokio_postgres::Error> for Error {
    fn from(error: tokio_postgres::Error) -> Self {
        if let Some(code) = error.code() {
            eprintln!("GM database request failed: {}", code.code());
        } else {
            eprintln!("GM database request failed: {error}");
        }
        UNAVAILABLE
    }
}

fn invalid(message: &'static str) -> Error {
    Error(StatusCode::UNPROCESSABLE_ENTITY, message)
}

fn reason(input: &str) -> Result<&str, Error> {
    let input = input.trim();
    if !valid_text(input, 280) {
        return Err(invalid("请填写 1–280 字的操作原因"));
    }
    Ok(input)
}

fn parse_tokens(input: &str) -> Option<Vec<(String, [u8; 32])>> {
    let mut tokens = Vec::new();
    for pair in input.split(',') {
        let (name, secret) = pair.trim().split_once('=')?;
        if !valid_id(name) || secret.len() != 64 || !secret.bytes().all(|c| c.is_ascii_hexdigit()) {
            return None;
        }
        let digest = credential_digest(secret.as_bytes());
        if tokens
            .iter()
            .any(|(other, hash)| other == name || hash == &digest)
        {
            return None;
        }
        tokens.push((name.to_owned(), digest));
    }
    Some(tokens)
}

pub(crate) fn router() -> Option<Router> {
    let tokens = parse_tokens(&std::env::var("DOULUO_GM_TOKENS").ok()?)?;
    let gm = Gm {
        db: Arc::default(),
        tokens: Arc::new(tokens),
    };
    Some(
        Router::new()
            .route("/api/gm/overview", get(overview))
            .route("/api/gm/players", get(players))
            .route("/api/gm/players/{id}", get(player))
            .route("/api/gm/players/{id}/note", put(save_note))
            .route(
                "/api/gm/players/{id}/experience",
                axum::routing::post(grant_experience),
            )
            .route("/api/gm/awakening", get(awakening).put(save_awakening))
            .route("/api/gm/catalog/{kind}", get(catalog))
            .route(
                "/api/gm/catalog/{kind}/{id}",
                put(save_entry).delete(delete_entry),
            )
            .route("/api/gm/audit", get(audit))
            .route("/api/gm/audit/{id}", get(audit_record))
            .layer(DefaultBodyLimit::max(256 * 1024))
            .route_layer(middleware::from_fn_with_state(gm.clone(), authorize))
            .with_state(gm),
    )
}

async fn authorize(State(gm): State<Gm>, mut request: Request, next: Next) -> Response {
    let bearer = request
        .headers()
        .get(header::AUTHORIZATION)
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.strip_prefix("Bearer "));
    let operator = bearer.and_then(|secret| {
        let digest = credential_digest(secret.as_bytes());
        gm.tokens
            .iter()
            .find(|(_, hash)| bool::from(hash.ct_eq(&digest)))
            .map(|(name, _)| Operator(name.clone()))
    });
    let mut response = if let Some(operator) = operator {
        request.extensions_mut().insert(operator);
        next.run(request).await
    } else {
        Error(StatusCode::UNAUTHORIZED, "GM 凭据无效").into_response()
    };
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    response
}

impl Gm {
    async fn connection(&self) -> Result<Arc<Client>, Error> {
        self.db.connection().await.map_err(|_| UNAVAILABLE)
    }
}

async fn overview(State(gm): State<Gm>, Extension(operator): Extension<Operator>) -> Reply {
    let db = gm.connection().await?;
    let (revision, rules) = load_awakening_config(&db).await?;
    let counts = db
        .query_one(
            "SELECT (SELECT count(*) FROM east_gate_guest),
                    (SELECT count(*) FROM east_gate_player_growth WHERE awakening_event_id IS NOT NULL),
                    (SELECT count(*) FROM east_gate_gm_catalog),
                    (SELECT count(*) FROM east_gate_gm_audit)",
            &[],
        )
        .await?;
    Ok(Json(json!({
        "operator": operator.0,
        "players": counts.get::<_, i64>(0),
        "awakened": counts.get::<_, i64>(1),
        "catalog": counts.get::<_, i64>(2),
        "changes": counts.get::<_, i64>(3),
        "souls": rules.souls.len(),
        "revision": revision,
    })))
}

#[derive(Default, Deserialize)]
struct Search {
    #[serde(default)]
    q: String,
    #[serde(default)]
    offset: i64,
    #[serde(default)]
    filter: String,
}

impl Search {
    fn valid(&self) -> bool {
        self.q.chars().count() <= 80 && !self.q.contains('\0') && self.offset >= 0
    }
}

async fn players(State(gm): State<Gm>, Query(search): Query<Search>) -> Reply {
    if !search.valid() || !["", "awake", "pending", "guest"].contains(&search.filter.as_str()) {
        return Err(invalid("玩家筛选条件无效"));
    }
    let db = gm.connection().await?;
    let row = db
        .query_one(
            "WITH matches AS (
                SELECT p.id,p.display_name AS name,p.account_id IS NOT NULL AS registered,
                       g.level,g.awakening_event_id IS NOT NULL AS awakened,p.birth_city_id AS city,m.name AS soul
                FROM east_gate_guest p
                LEFT JOIN east_gate_player_growth g ON g.player_id=p.id
                LEFT JOIN east_gate_player_martial_soul m ON m.player_id=p.id AND m.slot_no=g.active_soul_slot
                WHERE ($1='' OR strpos(p.id::text,$1)>0 OR strpos(lower(p.display_name),lower($1))>0)
                  AND CASE $2::text WHEN 'awake' THEN g.awakening_event_id IS NOT NULL
                      WHEN 'pending' THEN p.account_id IS NOT NULL AND g.awakening_event_id IS NULL
                      WHEN 'guest' THEN p.account_id IS NULL ELSE true END
             ), page AS (SELECT * FROM matches ORDER BY id LIMIT 20 OFFSET $3)
             SELECT jsonb_build_object('total',(SELECT count(*) FROM matches),
                'rows',coalesce((SELECT jsonb_agg(to_jsonb(page) ORDER BY id) FROM page),'[]'))",
            &[&search.q.trim(), &search.filter, &search.offset],
        )
        .await?;
    Ok(Json(row.get(0)))
}

async fn player(State(gm): State<Gm>, Path(id): Path<i32>) -> Reply {
    let db = gm.connection().await?;
    let row = db.query_opt(
        "SELECT jsonb_build_object('id',p.id,'name',p.display_name,'registered',p.account_id IS NOT NULL,
            'city',p.birth_city_id,'spawn',p.birth_point_id,'level',g.level,'xp',g.xp_into_level,
            'awakened',g.awakening_event_id IS NOT NULL,
            'points',g.points,'active_slot',g.active_soul_slot,'rules_version',g.awakening_rules_version,
            'note',coalesce(n.note,''),'note_revision',coalesce(n.revision,0),
            'souls',coalesce((SELECT jsonb_agg(to_jsonb(m)-'player_id'-'created_at' ORDER BY slot_no)
                FROM east_gate_player_martial_soul m WHERE m.player_id=p.id),'[]'),
            'rings',coalesce((SELECT jsonb_agg(jsonb_build_object('slot',ring_slot,'weapon',weapon_slot,
                'years',years,'beast',beast_id) ORDER BY weapon_slot,ring_slot)
                FROM east_gate_player_soul_ring r WHERE r.player_id=p.id),'[]'))
         FROM east_gate_guest p LEFT JOIN east_gate_player_growth g ON g.player_id=p.id
         LEFT JOIN east_gate_gm_player_note n ON n.player_id=p.id WHERE p.id=$1",
        &[&id],
    ).await?.ok_or(MISSING)?;
    Ok(Json(row.get(0)))
}

#[derive(Deserialize)]
struct Note {
    revision: i64,
    note: String,
    reason: String,
}

async fn save_note(
    State(gm): State<Gm>,
    Extension(operator): Extension<Operator>,
    Path(id): Path<i32>,
    Json(input): Json<Note>,
) -> Reply {
    let note = input.note.trim();
    let reason = reason(&input.reason)?;
    if note.chars().count() > 2000 || note.contains('\0') || input.revision < 0 {
        return Err(invalid("玩家备注最多 2000 字"));
    }
    let db = gm.connection().await?;
    let row = db
        .query_opt(
            "WITH previous AS (
            SELECT note,revision FROM east_gate_gm_player_note WHERE player_id=$1
         ), changed AS (
            INSERT INTO east_gate_gm_player_note AS target(player_id,note,revision)
            SELECT id,$2,1 FROM east_gate_guest WHERE id=$1
              AND ($3::bigint=0 OR EXISTS(SELECT 1 FROM previous WHERE revision=$3))
            ON CONFLICT (player_id) DO UPDATE SET note=excluded.note,revision=target.revision+1
              WHERE target.revision=$3
            RETURNING note,revision
         ), logged AS (
            INSERT INTO east_gate_gm_audit(operator,action,target,reason,previous,resulting)
            SELECT $4,'player.note','player/'||$1::text,$5,
                (SELECT to_jsonb(previous) FROM previous),to_jsonb(changed) FROM changed
         ) SELECT to_jsonb(changed) FROM changed",
            &[&id, &note, &input.revision, &operator.0, &reason],
        )
        .await?
        .ok_or(CONFLICT)?;
    Ok(Json(row.get(0)))
}

#[derive(Deserialize)]
struct Experience {
    amount: i32,
    request_id: String,
    reason: String,
}

async fn grant_experience(
    State(gm): State<Gm>,
    Extension(operator): Extension<Operator>,
    Path(id): Path<i32>,
    Json(input): Json<Experience>,
) -> Reply {
    let reason = reason(&input.reason)?;
    if !(1..=1_000_000).contains(&input.amount)
        || input.request_id.len() != 32
        || !input.request_id.bytes().all(|c| c.is_ascii_hexdigit())
    {
        return Err(invalid(
            "经验须为 1–1,000,000 的整数，操作编号须为 32 位十六进制",
        ));
    }
    let db = gm.connection().await?;
    let request_id = input.request_id.to_ascii_lowercase();
    let row = db
        .query_opt(
            "WITH awarded AS MATERIALIZED (
            SELECT a.level_after,a.xp_after,a.block_reason
            FROM east_gate_award_experience($1,decode($2,'hex'),'gm', $3,NULL) a
         ), result AS (
            SELECT to_jsonb(awarded) AS value FROM awarded
         ), logged AS (
            INSERT INTO east_gate_gm_audit(operator,action,target,reason,resulting,request_id)
            SELECT $4,'player.experience','player/'||$1::text,$5,
                value||jsonb_build_object('requested',$3::integer),$2 FROM result
            ON CONFLICT (target,request_id) DO NOTHING
         ) SELECT value FROM result",
            &[&id, &request_id, &input.amount, &operator.0, &reason],
        )
        .await?
        .ok_or_else(|| invalid("只有完成武魂觉醒的角色可以接收经验"))?;
    Ok(Json(row.get(0)))
}

pub(crate) async fn load_awakening_config(
    db: &Client,
) -> Result<(i16, AwakeningConfig), tokio_postgres::Error> {
    match db
        .query_opt("SELECT revision,content FROM east_gate_gm_awakening", &[])
        .await?
    {
        Some(row) => Ok((row.get(0), row.try_get::<_, PgJson<AwakeningConfig>>(1)?.0)),
        None => Ok((1, AwakeningConfig::default())),
    }
}

async fn awakening(State(gm): State<Gm>) -> Reply {
    let db = gm.connection().await?;
    let (revision, config) = load_awakening_config(&db).await?;
    Ok(Json(json!({"revision": revision, "config": config})))
}

#[derive(Deserialize)]
struct AwakeningUpdate {
    revision: i16,
    config: AwakeningConfig,
    reason: String,
}

async fn save_awakening(
    State(gm): State<Gm>,
    Extension(operator): Extension<Operator>,
    Json(input): Json<AwakeningUpdate>,
) -> Reply {
    let reason = reason(&input.reason)?;
    input.config.validate().map_err(invalid)?;
    if !(1..i16::MAX).contains(&input.revision) {
        return Err(invalid("觉醒配置版本超出允许范围"));
    }
    let db = gm.connection().await?;
    let baseline = PgJson(AwakeningConfig::default());
    let row = db.query_opt(
        "WITH previous AS (
            SELECT revision,content FROM east_gate_gm_awakening
         ), changed AS (
            INSERT INTO east_gate_gm_awakening AS target(revision,content)
            SELECT ($1::smallint+1)::smallint,$2::jsonb
            WHERE $1=1 OR EXISTS(SELECT 1 FROM previous WHERE revision=$1)
            ON CONFLICT (singleton) DO UPDATE SET revision=excluded.revision,content=excluded.content
              WHERE target.revision=$1
            RETURNING revision,content
         ), logged AS (
            INSERT INTO east_gate_gm_audit(operator,action,target,reason,previous,resulting)
            SELECT $3,'awakening.publish','awakening',$4,
                coalesce((SELECT to_jsonb(previous) FROM previous),jsonb_build_object('revision',1,'content',$5::jsonb)),
                to_jsonb(changed) FROM changed
         ) SELECT revision FROM changed",
        &[&input.revision, &PgJson(&input.config), &operator.0, &reason, &baseline],
    ).await?.ok_or(CONFLICT)?;
    Ok(Json(
        json!({"revision": row.get::<_, i16>(0), "config": input.config}),
    ))
}

#[derive(Debug, Deserialize, serde::Serialize)]
#[serde(deny_unknown_fields)]
struct Entry {
    name: String,
    category: String,
    level: i32,
    description: String,
}

fn catalog_kind(kind: &str) -> Result<(), Error> {
    if ["skill", "beast", "item", "quest", "ring", "bone"].contains(&kind) {
        Ok(())
    } else {
        Err(MISSING)
    }
}

async fn catalog(
    State(gm): State<Gm>,
    Path(kind): Path<String>,
    Query(search): Query<Search>,
) -> Reply {
    catalog_kind(&kind)?;
    if !search.valid() {
        return Err(invalid("内容搜索条件无效"));
    }
    let db = gm.connection().await?;
    let row = db.query_one(
        "WITH matches AS (
            SELECT id,revision,content FROM east_gate_gm_catalog
            WHERE kind=$1 AND ($2='' OR strpos(id,$2)>0 OR strpos(lower(content->>'name'),lower($2))>0)
         ), page AS (SELECT * FROM matches ORDER BY id LIMIT 20 OFFSET $3)
         SELECT jsonb_build_object('total',(SELECT count(*) FROM matches),
            'rows',coalesce((SELECT jsonb_agg(to_jsonb(page) ORDER BY id) FROM page),'[]'))",
        &[&kind,&search.q.trim(),&search.offset],
    ).await?;
    Ok(Json(row.get(0)))
}

#[derive(Deserialize)]
struct EntryUpdate {
    revision: i64,
    content: Entry,
    reason: String,
}

async fn save_entry(
    State(gm): State<Gm>,
    Extension(operator): Extension<Operator>,
    Path((kind, id)): Path<(String, String)>,
    Json(input): Json<EntryUpdate>,
) -> Reply {
    catalog_kind(&kind)?;
    let reason = reason(&input.reason)?;
    let entry = &input.content;
    if !valid_id(&id)
        || input.revision < 0
        || !valid_text(&entry.name, 64)
        || !valid_text(&entry.category, 32)
        || !(0..=150).contains(&entry.level)
        || entry.description.chars().count() > 2000
        || entry.description.contains('\0')
    {
        return Err(invalid("请检查编号、名称、分类、等级及描述"));
    }
    let db = gm.connection().await?;
    let row = db.query_opt(
        "WITH previous AS (
            SELECT revision,content FROM east_gate_gm_catalog WHERE kind=$1 AND id=$2
         ), changed AS (
            INSERT INTO east_gate_gm_catalog AS target(kind,id,content)
            SELECT $1,$2,$4::jsonb WHERE $3::bigint=0 OR EXISTS(SELECT 1 FROM previous WHERE revision=$3)
            ON CONFLICT (kind,id) DO UPDATE SET revision=excluded.revision,content=excluded.content
              WHERE target.revision=$3
            RETURNING id,revision,content
         ), logged AS (
            INSERT INTO east_gate_gm_audit(operator,action,target,reason,previous,resulting)
            SELECT $5,CASE WHEN $3=0 THEN 'catalog.create' ELSE 'catalog.update' END,
                $1||'/'||$2,$6,(SELECT to_jsonb(previous) FROM previous),to_jsonb(changed) FROM changed
         ) SELECT to_jsonb(changed) FROM changed",
        &[&kind,&id,&input.revision,&PgJson(entry),&operator.0,&reason],
    ).await?.ok_or(CONFLICT)?;
    Ok(Json(row.get(0)))
}

#[derive(Deserialize)]
struct EntryDeletion {
    revision: i64,
    reason: String,
}

async fn delete_entry(
    State(gm): State<Gm>,
    Extension(operator): Extension<Operator>,
    Path((kind, id)): Path<(String, String)>,
    Json(input): Json<EntryDeletion>,
) -> Reply {
    catalog_kind(&kind)?;
    let reason = reason(&input.reason)?;
    let db = gm.connection().await?;
    let row = db.query_opt(
        "WITH removed AS (
            DELETE FROM east_gate_gm_catalog WHERE kind=$1 AND id=$2 AND revision=$3 RETURNING revision,content
         ), logged AS (
            INSERT INTO east_gate_gm_audit(operator,action,target,reason,previous)
            SELECT $4,'catalog.delete',$1||'/'||$2,$5,to_jsonb(removed) FROM removed
         ) SELECT 1 FROM removed",
        &[&kind,&id,&input.revision,&operator.0,&reason],
    ).await?.ok_or(CONFLICT)?;
    Ok(Json(json!({"deleted": row.get::<_, i32>(0) == 1})))
}

async fn audit(State(gm): State<Gm>, Query(search): Query<Search>) -> Reply {
    if !search.valid() {
        return Err(invalid("日志搜索条件无效"));
    }
    let db = gm.connection().await?;
    let row = db
        .query_one(
            "WITH matches AS (
            SELECT id,created_at,operator,action,target,reason FROM east_gate_gm_audit
            WHERE $1='' OR strpos(lower(operator||' '||target||' '||reason),lower($1))>0
         ), page AS (SELECT * FROM matches ORDER BY id DESC LIMIT 20 OFFSET $2)
         SELECT jsonb_build_object('total',(SELECT count(*) FROM matches),
            'rows',coalesce((SELECT jsonb_agg(to_jsonb(page) ORDER BY id DESC) FROM page),'[]'))",
            &[&search.q.trim(), &search.offset],
        )
        .await?;
    Ok(Json(row.get(0)))
}

async fn audit_record(State(gm): State<Gm>, Path(id): Path<i64>) -> Reply {
    let db = gm.connection().await?;
    let row = db
        .query_opt(
            "SELECT to_jsonb(a)-'request_id' FROM east_gate_gm_audit a WHERE id=$1",
            &[&id],
        )
        .await?
        .ok_or(MISSING)?;
    Ok(Json(row.get(0)))
}
