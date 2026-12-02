use crate::{navigation::expand_saved_position, video};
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
        let (client, connection) = tokio_postgres::connect(&url, NoTls)
            .await
            .map_err(|_| "database connection")?;
        tokio::spawn(async move {
            let _ = connection.await;
        });
        client
            .batch_execute("SET statement_timeout = '2500ms'")
            .await
            .map_err(|_| "database session")?;
        client
            .batch_execute(include_str!("../schema.sql"))
            .await
            .map_err(|_| "guest schema")?;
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

    pub async fn admission_valid(&self, id: i32, session: Option<&[u8]>) -> Result<bool, String> {
        self.connection().await?.query_opt(
            "SELECT 1 FROM east_gate_guest p WHERE p.id=$1 AND
             (($2::bytea IS NULL AND p.account_id IS NULL) OR EXISTS(
                 SELECT 1 FROM east_gate_active_session s WHERE s.digest=$2 AND s.account_id=p.account_id
             ))",
            &[&id, &session],
        ).await.map(|row| row.is_some()).map_err(|_| "admission check".into())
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
}
