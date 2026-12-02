use crate::{navigation::expand_saved_position, profile, video};
use rand::random_range;
use sha2::{Digest, Sha256};
use std::sync::Arc;
use tokio::sync::Mutex;
use tokio_postgres::{error::SqlState, Client, NoTls, Row};

pub(crate) const CLAIMED_GUEST: &str = "guest credential already claimed";

#[derive(Default)]
pub(crate) struct Store(Mutex<Option<Arc<Client>>>);

pub(crate) struct Guest {
    pub id: i32,
    pub display_name: Option<String>,
    pub position: (i32, i32),
    pub video_settings: video::Settings,
    pub first_entry_pending: bool,
}

impl Guest {
    fn from_row(row: Row) -> Self {
        let position = match (row.get(3), row.get(4)) {
            (Some(x), Some(z)) => (x, z),
            _ => expand_saved_position(row.get(1), row.get(2)),
        };
        let stored: Option<&[u8]> = row.get(5);
        Self {
            id: row.get(0),
            display_name: row.get(7),
            position,
            video_settings: stored.and_then(video::parse).unwrap_or_default(),
            first_entry_pending: row.get(6),
        }
    }
}

pub(crate) struct Ticket {
    pub id: i32,
    pub session: Vec<u8>,
    pub credential: [u8; 32],
}

pub(crate) struct CombatProfile {
    pub(crate) elements: [profile::ElementStat; 9],
    pub(crate) stats: profile::Stats,
    pub(crate) current_hp_centi: i64,
    pub(crate) current_sp_centi: i64,
    pub(crate) resource_revision: i64,
    pub(crate) revision: i64,
}

pub(crate) fn credential_digest(secret: &[u8]) -> [u8; 32] {
    Sha256::digest(secret).into()
}

impl Store {
    pub(crate) async fn connection(&self) -> Result<Arc<Client>, String> {
        let mut slot = self.0.lock().await;
        if let Some(client) = slot.as_ref().filter(|c| !c.is_closed()) {
            return Ok(client.clone());
        }
        let url = std::env::var("DOULUO_DATABASE_URL").map_err(|_| "database configuration")?;
        let (mut client, connection) = tokio_postgres::connect(&url, NoTls)
            .await
            .map_err(|_| "database connection")?;
        tokio::spawn(async move {
            let _ = connection.await;
        });
        client
            .batch_execute("SET statement_timeout = '2500ms'")
            .await
            .map_err(|_| "database session")?;
        // Other nodes may already be serving characters when this connection opens.
        let migration = client
            .transaction()
            .await
            .map_err(|_| "schema transaction")?;
        migration
            .batch_execute(
                "SELECT pg_advisory_xact_lock(35220471,1);
            CREATE TABLE IF NOT EXISTS east_gate_schema_migration(digest bytea PRIMARY KEY)",
            )
            .await
            .map_err(|_| "schema lock")?;
        let schema = include_str!("../schema.sql");
        let digest = credential_digest(schema.as_bytes());
        let fresh = migration
            .execute(
                "INSERT INTO east_gate_schema_migration VALUES ($1) ON CONFLICT DO NOTHING",
                &[&digest.as_slice()],
            )
            .await
            .map_err(|_| "schema version")?;
        if fresh == 1 {
            migration
                .batch_execute(schema)
                .await
                .map_err(|_| "guest schema")?;
        }
        migration.commit().await.map_err(|_| "schema commit")?;
        let client = Arc::new(client);
        *slot = Some(client.clone());
        Ok(client)
    }

    pub async fn identify(&self, digest: &[u8; 32], epoch: Option<i64>) -> Result<Guest, String> {
        let db = self.connection().await?;
        for _ in 0..10 {
            let id: i32 = random_range(10_000_000..100_000_000);
            let spawn = (id % 7 - 3) * 130;
            let row = db
                .query_opt(
                    "INSERT INTO east_gate_guest (id, credential, x)
                 SELECT $1::integer,$2::bytea,$3::integer
                 WHERE $4::bigint IS NULL OR EXISTS (
                     SELECT 1 FROM east_gate_world_lease WHERE world
                       AND epoch=$4 AND expires_at > clock_timestamp() FOR SHARE
                 )
                 ON CONFLICT (credential) DO UPDATE SET credential=EXCLUDED.credential
                 WHERE east_gate_guest.account_id IS NULL
                 RETURNING id,x,z,expanded_x,expanded_z,video_settings,first_entry_pending,display_name",
                    &[&id, &digest.as_slice(), &spawn, &epoch],
                )
                .await;
            match row {
                Ok(Some(row)) => return Ok(Guest::from_row(row)),
                Ok(None) => {
                    let claimed = db.query_opt(
                        "SELECT 1 FROM east_gate_guest WHERE credential=$1 AND account_id IS NOT NULL",
                        &[&digest.as_slice()],
                    ).await.map_err(|_| "guest lookup")?;
                    return Err(if claimed.is_some() {
                        CLAIMED_GUEST
                    } else {
                        "world authority expired"
                    }
                    .into());
                }
                Err(e) if e.code() == Some(&SqlState::UNIQUE_VIOLATION) => continue,
                Err(_) => return Err("guest lookup".into()),
            }
        }
        Err("guest allocation".into())
    }

    pub async fn redeem_ticket(
        &self,
        digest: &[u8; 32],
        epoch: Option<i64>,
    ) -> Result<Option<Ticket>, String> {
        let row = self.connection().await?.query_opt(
            "DELETE FROM east_gate_play_ticket t USING east_gate_active_session s,east_gate_guest p
             WHERE t.digest=$1 AND t.expires_at>clock_timestamp() AND t.session_digest=s.digest
               AND p.id=t.player_id AND p.account_id=s.account_id
               AND ($2::bigint IS NULL OR EXISTS (
                   SELECT 1 FROM east_gate_world_lease WHERE world AND epoch=$2
                     AND expires_at>clock_timestamp() FOR SHARE
               ))
             RETURNING p.id,s.digest,p.credential",
            &[&digest.as_slice(), &epoch],
        ).await.map_err(|_| "ticket redemption")?;
        row.map(|row| {
            let credential: &[u8] = row.get(2);
            Ok(Ticket {
                id: row.get(0),
                session: row.get(1),
                credential: credential
                    .try_into()
                    .map_err(|_| "invalid character credential")?,
            })
        })
        .transpose()
    }

    pub async fn identify_account(&self, ticket: &Ticket) -> Result<Option<Guest>, String> {
        self.connection()
            .await?
            .query_opt(
                "SELECT p.id,p.x,p.z,p.expanded_x,p.expanded_z,p.video_settings,p.first_entry_pending,p.display_name
             FROM east_gate_guest p JOIN east_gate_active_session s USING(account_id)
             WHERE p.id=$1 AND s.digest=$2",
                &[&ticket.id, &ticket.session],
            )
            .await
            .map(|row| row.map(Guest::from_row))
            .map_err(|_| "character lookup".into())
    }

    pub async fn admission_revision(
        &self,
        id: i32,
        session: Option<&[u8]>,
    ) -> Result<Option<i64>, String> {
        self.connection().await?.query_opt(
            "SELECT coalesce(g.revision,0::bigint) FROM east_gate_guest p LEFT JOIN east_gate_player_growth g ON g.player_id=p.id WHERE p.id=$1 AND
             (($2::bytea IS NULL AND p.account_id IS NULL) OR EXISTS(
                 SELECT 1 FROM east_gate_active_session s WHERE s.digest=$2 AND s.account_id=p.account_id
             ))",
            &[&id, &session],
        ).await.map(|row| row.map(|r| r.get(0))).map_err(|_| "admission check".into())
    }

    pub async fn loaded_combat_profile(&self, id: i32) -> Result<Option<CombatProfile>, String> {
        let row = self
            .connection()
            .await?
            .query_opt(
                "SELECT g.level,g.points,s.affinity_bps,g.current_hp_centi,g.current_sp_centi,
                    g.resource_revision,g.revision,east_gate_attribute_bonus(g.player_id)
             FROM east_gate_player_growth g
             JOIN east_gate_player_martial_soul s
               ON s.player_id=g.player_id AND s.slot_no=g.active_soul_slot
             WHERE g.player_id=$1 AND g.level IS NOT NULL",
                &[&id],
            )
            .await
            .map_err(|_| "combat profile")?;
        if row.is_none() {
            return Ok(None);
        }
        let elements = self.connection().await?.query(
            "SELECT element,sum(damage_bps),sum(resistance_bps) FROM east_gate_element_modifier WHERE player_id=$1 GROUP BY element",
            &[&id],
        ).await.map_err(|_| "combat elements")?;
        let totals: Vec<_> = elements
            .iter()
            .map(|r| (r.get(0), r.get(1), r.get(2)))
            .collect();
        row.map(|row| {
            let points: Vec<i16> = row.get(1);
            let points = points.try_into().map_err(|_| "invalid combat attributes")?;
            let bonus: Vec<i64> = row.get(7);
            let stats = profile::derive_modified(
                row.get(0),
                points,
                row.get(2),
                bonus
                    .try_into()
                    .map_err(|_| "invalid attribute modifiers")?,
            );
            Ok(CombatProfile {
                elements: profile::elements(&totals),
                current_hp_centi: row
                    .get::<_, Option<i64>>(3)
                    .unwrap_or(stats.max_hp_centi)
                    .min(stats.max_hp_centi),
                current_sp_centi: row
                    .get::<_, Option<i64>>(4)
                    .unwrap_or(stats.max_sp_centi)
                    .min(stats.max_sp_centi),
                resource_revision: row.get(5),
                revision: row.get(6),
                stats,
            })
        })
        .transpose()
    }

    pub async fn save_combat_resources(
        &self,
        id: i32,
        revision: i64,
        vitals: (u32, u32),
        epoch: Option<i64>,
    ) -> Result<bool, String> {
        self.connection().await?.execute(
            "UPDATE east_gate_player_growth SET
                current_hp_centi=$3,current_sp_centi=$4,resource_revision=$2
             WHERE player_id=$1 AND resource_revision<$2
               AND ($5::bigint IS NULL OR EXISTS (
                   SELECT 1 FROM east_gate_world_lease lease
                   WHERE lease.world AND lease.epoch=$5 AND lease.expires_at>clock_timestamp() FOR SHARE
               ))",
            &[&id,&revision,&i64::from(vitals.0),&i64::from(vitals.1),&epoch],
        ).await.map(|updated| updated == 1).map_err(|_| "combat resource save".into())
    }

    pub async fn award_experience(
        &self,
        id: i32,
        event_id: &[u8; 16],
        source_id: &str,
        amount: i32,
        epoch: Option<i64>,
    ) -> Result<Option<i16>, String> {
        let row = self
            .connection()
            .await?
            .query_opt(
                "SELECT level_after FROM east_gate_award_experience($1,$2,$3,$4,$5)",
                &[&id, &&event_id[..], &source_id, &amount, &epoch],
            )
            .await
            .map_err(|_| "experience award")?;
        Ok(row.map(|r| r.get(0)))
    }

    pub async fn absorb_training_soul_ring(
        &self,
        account: i64,
        session: &[u8],
        event_id: &[u8; 16],
        expected_revision: i64,
    ) -> Result<bool, String> {
        self.connection()
            .await?
            .query_one(
                "SELECT east_gate_absorb_training_soul_ring($1,$2,$3,$4)",
                &[&account, &session, &&event_id[..], &expected_revision],
            )
            .await
            .map(|row| row.get(0))
            .map_err(|_| "soul ring absorption".into())
    }

    pub async fn complete_first_entry(&self, id: i32, epoch: Option<i64>) -> Result<u64, String> {
        self.connection()
            .await?
            .execute(
                "UPDATE east_gate_guest SET first_entry_pending=false WHERE id=$1 AND first_entry_pending
                 AND ($2::bigint IS NULL OR EXISTS (
                     SELECT 1 FROM east_gate_world_lease WHERE world
                       AND epoch=$2 AND expires_at > clock_timestamp() FOR SHARE
                 ))",
                &[&id, &epoch],
            )
            .await
            .map_err(|_| "first entry save".into())
    }

    pub async fn save(
        &self,
        id: i32,
        position: (i32, i32),
        epoch: Option<i64>,
    ) -> Result<u64, String> {
        self.connection()
            .await?
            .execute(
                "UPDATE east_gate_guest SET expanded_x=$2,expanded_z=$3 WHERE id=$1
                 AND ($4::bigint IS NULL OR EXISTS (
                     SELECT 1 FROM east_gate_world_lease WHERE world
                       AND epoch=$4 AND expires_at > clock_timestamp() FOR SHARE
                 ))",
                &[&id, &position.0, &position.1, &epoch],
            )
            .await
            .map_err(|_| "position save".into())
    }

    pub async fn save_video_settings(
        &self,
        id: i32,
        settings: video::Settings,
        epoch: Option<i64>,
    ) -> Result<u64, String> {
        self.connection()
            .await?
            .execute(
                "UPDATE east_gate_guest SET video_settings=$2 WHERE id=$1
                 AND ($3::bigint IS NULL OR EXISTS (
                     SELECT 1 FROM east_gate_world_lease WHERE world
                       AND epoch=$3 AND expires_at > clock_timestamp() FOR SHARE
                 ))",
                &[&id, &settings.as_slice(), &epoch],
            )
            .await
            .map_err(|_| "video settings save".into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    #[ignore = "requires PostgreSQL"]
    async fn persists_video_settings_for_the_same_guest() {
        let credential = credential_digest(&rand::random::<[u8; 32]>());
        let other_credential = credential_digest(&rand::random::<[u8; 32]>());
        let store = Store::default();
        let guest = store.identify(&credential, None).await.unwrap();
        assert_eq!(guest.video_settings, video::Settings::default());

        let preferences = [3, 1, 4, 2, 2, 1, 2, 3, 2, 1, 2, 0, 1, 2];
        assert_eq!(
            store.save_video_settings(guest.id, preferences, None).await,
            Ok(1)
        );

        let reconnect = Store::default();
        let restored = reconnect.identify(&credential, None).await.unwrap();
        assert_eq!(restored.id, guest.id);
        assert_eq!(restored.video_settings, preferences);
        let other = reconnect.identify(&other_credential, None).await.unwrap();
        assert_ne!(other.id, guest.id);
        assert_eq!(other.video_settings, video::Settings::default());
    }

    #[tokio::test]
    #[ignore = "requires an isolated PostgreSQL database"]
    async fn rejects_writes_outside_the_current_world_lease() {
        let store = Store::default();
        let db = store.connection().await.unwrap();
        let credential = credential_digest(&rand::random::<[u8; 32]>());
        let epoch: i64 = db
            .query_one(
                "UPDATE east_gate_world_lease SET epoch=epoch+1,
             expires_at=clock_timestamp()+interval '20 seconds' WHERE world RETURNING epoch",
                &[],
            )
            .await
            .unwrap()
            .get(0);
        let player = store.identify(&credential, Some(epoch)).await.unwrap();
        assert_eq!(store.save(player.id, (123, 456), Some(epoch)).await, Ok(1));
        assert_eq!(store.save(player.id, (0, 0), Some(epoch - 1)).await, Ok(0));
        assert_eq!(
            store
                .save_video_settings(player.id, video::Settings::default(), Some(epoch - 1))
                .await,
            Ok(0)
        );
        assert!(store.identify(&credential, Some(epoch - 1)).await.is_err());
        assert_eq!(
            store
                .identify(&credential, Some(epoch))
                .await
                .unwrap()
                .position,
            (123, 456)
        );
        db.execute(
            "UPDATE east_gate_world_lease SET expires_at='-infinity' WHERE world",
            &[],
        )
        .await
        .unwrap();
        assert_eq!(store.save(player.id, (0, 0), Some(epoch)).await, Ok(0));
    }

    #[tokio::test]
    #[ignore = "requires PostgreSQL"]
    async fn progression_rewards_gates_and_soul_ring_absorption_are_idempotent() {
        use rand::random;

        let store = Store::default();
        let db = store.connection().await.unwrap();
        let suffix = random::<u64>();
        let player_id = random_range(10_000_000_i32..100_000_000);
        let login = format!("growth_{suffix:016x}");
        let account: i64 = db
            .query_one(
                "INSERT INTO east_gate_account(login_key,password_phc)
             VALUES($1,'test') RETURNING id",
                &[&login],
            )
            .await
            .unwrap()
            .get(0);
        let credential = credential_digest(&random::<[u8; 32]>());
        let session = credential_digest(&random::<[u8; 32]>());
        let awakening = random::<[u8; 16]>();
        db.execute(
            "INSERT INTO east_gate_guest(id,credential,account_id,display_name)
             VALUES($1,$2,$3,'成长测试')",
            &[&player_id, &credential.as_slice(), &account],
        )
        .await
        .unwrap();
        db.execute(
            "INSERT INTO east_gate_session(digest,account_id,expires_at,auth_version)
             VALUES($1,$2,now()+interval '30 days',0)",
            &[&session.as_slice(), &account],
        )
        .await
        .unwrap();
        db.execute(
            "INSERT INTO east_gate_player_growth(
                player_id,level,awakening_event_id,awakening_rules_version
             ) VALUES($1,9,$2,1)",
            &[&player_id, &&awakening[..]],
        )
        .await
        .unwrap();
        db.execute(
            "INSERT INTO east_gate_player_martial_soul(
                player_id,slot_no,soul_id,name,form,quality,mutation,role,innate_level,
                unringed_level_cap,experience_multiplier_bps,affinity_bps
             ) VALUES($1,1,'test_soul','测试武魂','beast','common','none','强攻系',9,10,10000,10000)",
            &[&player_id],
        ).await.unwrap();

        let experience_event = random::<[u8; 16]>();
        let gate_stats = store
            .award_experience(
                player_id,
                &experience_event,
                "training-meadow-wind-spirit-rabbit",
                1_000,
                None,
            )
            .await
            .unwrap()
            .unwrap();
        assert_eq!(gate_stats, 10);
        let gate = db.query_one(
            "SELECT level,xp_into_level,revision FROM east_gate_player_growth WHERE player_id=$1",
            &[&player_id],
        ).await.unwrap();
        assert_eq!(gate.get::<_, i16>(0), 10);
        assert_eq!(gate.get::<_, i32>(1), 0);
        assert_eq!(gate.get::<_, i64>(2), 1);
        let replay = store
            .award_experience(
                player_id,
                &experience_event,
                "training-meadow-wind-spirit-rabbit",
                1_000,
                None,
            )
            .await
            .unwrap()
            .unwrap();
        assert_eq!(replay, gate_stats);
        assert!(!store
            .absorb_training_soul_ring(account, &session, &experience_event, 0)
            .await
            .unwrap());
        assert!(store
            .absorb_training_soul_ring(account, &session, &experience_event, 1)
            .await
            .unwrap());
        assert!(!store
            .absorb_training_soul_ring(account, &session, &experience_event, 2)
            .await
            .unwrap());

        let ring_count: i64 = db
            .query_one(
                "SELECT count(*) FROM east_gate_player_soul_ring WHERE player_id=$1",
                &[&player_id],
            )
            .await
            .unwrap()
            .get(0);
        assert_eq!(ring_count, 1);
        let next_event = random::<[u8; 16]>();
        let advanced = store
            .award_experience(
                player_id,
                &next_event,
                "training-meadow-wind-spirit-rabbit",
                1_000,
                None,
            )
            .await
            .unwrap()
            .unwrap();
        assert_eq!(advanced, 12);

        let base = store
            .loaded_combat_profile(player_id)
            .await
            .unwrap()
            .unwrap();
        db.execute("INSERT INTO east_gate_attribute_modifier(player_id,source_id,strength) VALUES($1,'bone.test',1)", &[&player_id]).await.unwrap();
        let boosted = store
            .loaded_combat_profile(player_id)
            .await
            .unwrap()
            .unwrap();
        assert_eq!(
            boosted.stats.primary_eighths[0],
            base.stats.primary_eighths[0] + 1
        );
        assert_eq!(
            boosted.stats.physical_attack_centi,
            base.stats.physical_attack_centi + 13
        );
        assert_eq!(boosted.revision, base.revision + 1);
        db.execute(
            "DELETE FROM east_gate_attribute_modifier WHERE player_id=$1",
            &[&player_id],
        )
        .await
        .unwrap();
        let restored = store
            .loaded_combat_profile(player_id)
            .await
            .unwrap()
            .unwrap();
        assert_eq!(
            restored.stats.physical_attack_centi,
            base.stats.physical_attack_centi
        );

        // Exercise both complete progressions, including the delayed ninth ring at 99.
        for delayed in [false, true] {
            db.execute(
                "DELETE FROM east_gate_player_soul_ring WHERE player_id=$1",
                &[&player_id],
            )
            .await
            .unwrap();
            db.execute(
                "DELETE FROM east_gate_divine_trial WHERE player_id=$1",
                &[&player_id],
            )
            .await
            .unwrap();
            db.execute("UPDATE east_gate_player_growth SET level=1,xp_into_level=0,spiritual_seals=0 WHERE player_id=$1",&[&player_id]).await.unwrap();
            let cap: i16 = if delayed { 20 } else { 10 };
            db.execute(
                "UPDATE east_gate_player_martial_soul SET unringed_level_cap=$2 WHERE player_id=$1",
                &[&player_id, &cap],
            )
            .await
            .unwrap();
            for ring in 1..=if delayed { 8 } else { 9 } {
                let event = random::<[u8; 16]>();
                let stats = store
                    .award_experience(
                        player_id,
                        &event,
                        "training-meadow-wind-spirit-rabbit",
                        1_000_000,
                        None,
                    )
                    .await
                    .unwrap()
                    .unwrap();
                assert_eq!(stats, 10 * (ring + i16::from(delayed)));
                let revision: i64 = db
                    .query_one(
                        "SELECT revision FROM east_gate_player_growth WHERE player_id=$1",
                        &[&player_id],
                    )
                    .await
                    .unwrap()
                    .get(0);
                assert!(store
                    .absorb_training_soul_ring(account, &session, &event, revision)
                    .await
                    .unwrap());
            }
            for gate in [99_i32, 109, 119, 129, 139, 149] {
                let event = random::<[u8; 16]>();
                let stats = store
                    .award_experience(player_id, &event, "test.trial", 1_000_000, None)
                    .await
                    .unwrap()
                    .unwrap();
                assert_eq!(i32::from(stats), gate);
                for _ in 0..2 {
                    let granted: bool = db
                        .query_one(
                            "SELECT east_gate_complete_divine_trial($1,$2,$3,NULL)",
                            &[&player_id, &&event[..], &gate],
                        )
                        .await
                        .unwrap()
                        .get(0);
                    assert!(granted);
                }
            }
            let capped = store
                .award_experience(player_id, &random(), "test.trial", 1_000_000, None)
                .await
                .unwrap()
                .unwrap();
            assert_eq!(capped, 150);
        }

        db.execute(
            "DELETE FROM east_gate_player_growth WHERE player_id=$1",
            &[&player_id],
        )
        .await
        .unwrap();
        db.execute("DELETE FROM east_gate_guest WHERE id=$1", &[&player_id])
            .await
            .unwrap();
        db.execute(
            "DELETE FROM east_gate_session WHERE account_id=$1",
            &[&account],
        )
        .await
        .unwrap();
        db.execute("DELETE FROM east_gate_account WHERE id=$1", &[&account])
            .await
            .unwrap();
    }
}
