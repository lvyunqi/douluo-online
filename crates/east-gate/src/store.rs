use crate::{navigation::expand_saved_position, video};
use rand::random_range;
use sha2::{Digest, Sha256};
use std::sync::Arc;
use tokio::sync::Mutex;
use tokio_postgres::{error::SqlState, Client, NoTls};

#[derive(Default)]
pub(crate) struct Store(Mutex<Option<Arc<Client>>>);

pub(crate) struct Guest {
    pub id: i32,
    pub position: (i32, i32),
    pub video_settings: video::Settings,
    pub original_motion: bool,
}

impl Store {
    async fn connection(&self) -> Result<Arc<Client>, String> {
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
            .batch_execute(include_str!("../schema.sql"))
            .await
            .map_err(|_| "guest schema")?;
        let client = Arc::new(client);
        *slot = Some(client.clone());
        Ok(client)
    }

    pub async fn identify(&self, secret: &[u8]) -> Result<Guest, String> {
        let db = self.connection().await?;
        let digest = Sha256::digest(secret).to_vec();
        for _ in 0..10 {
            let id: i32 = random_range(10_000_000..100_000_000);
            let spawn = (id % 7 - 3) * 130;
            let row = db
                .query_one(
                    "INSERT INTO east_gate_guest (id, credential, x) VALUES ($1,$2,$3)
                 ON CONFLICT (credential) DO UPDATE SET credential=EXCLUDED.credential
                 RETURNING id,x,z,expanded_x,expanded_z,video_settings,original_motion",
                    &[&id, &digest, &spawn],
                )
                .await;
            match row {
                Ok(row) => {
                    let position = match (row.get(3), row.get(4)) {
                        (Some(x), Some(z)) => (x, z),
                        _ => expand_saved_position(row.get(1), row.get(2)),
                    };
                    let stored: Option<&[u8]> = row.get(5);
                    return Ok(Guest {
                        id: row.get(0),
                        position,
                        video_settings: stored.and_then(video::parse).unwrap_or_default(),
                        original_motion: row.get(6),
                    });
                }
                Err(e) if e.code() == Some(&SqlState::UNIQUE_VIOLATION) => continue,
                Err(_) => return Err("guest lookup".into()),
            }
        }
        Err("guest allocation".into())
    }

    pub async fn save(&self, id: i32, position: (i32, i32)) -> Result<(), String> {
        self.connection()
            .await?
            .execute(
                "UPDATE east_gate_guest SET expanded_x=$2,expanded_z=$3 WHERE id=$1",
                &[&id, &position.0, &position.1],
            )
            .await
            .map_err(|_| "position save")?;
        Ok(())
    }

    pub async fn save_video_settings(
        &self,
        id: i32,
        settings: video::Settings,
    ) -> Result<u64, String> {
        self.connection()
            .await?
            .execute(
                "UPDATE east_gate_guest SET video_settings=$2 WHERE id=$1",
                &[&id, &settings.as_slice()],
            )
            .await
            .map_err(|_| "video settings save".into())
    }

    pub async fn save_motion_settings(&self, id: i32, original_motion: bool) -> Result<u64, String> {
        self.connection()
            .await?
            .execute(
                "UPDATE east_gate_guest SET original_motion=$2 WHERE id=$1",
                &[&id, &original_motion],
            )
            .await
            .map_err(|_| "motion settings save".into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    #[ignore = "requires PostgreSQL"]
    async fn persists_video_settings_for_the_same_guest() {
        let credential: [u8; 32] = rand::random();
        let other_credential: [u8; 32] = rand::random();
        let store = Store::default();
        let guest = store.identify(&credential).await.unwrap();
        assert_eq!(guest.video_settings, video::Settings::default());

        let preferences = [3, 1, 4, 2, 2, 1, 2, 3, 2, 1, 2, 0, 1, 2];
        assert_eq!(
            store.save_video_settings(guest.id, preferences).await,
            Ok(1)
        );

        let reconnect = Store::default();
        let restored = reconnect.identify(&credential).await.unwrap();
        assert_eq!(restored.id, guest.id);
        assert_eq!(restored.video_settings, preferences);
        let other = reconnect.identify(&other_credential).await.unwrap();
        assert_ne!(other.id, guest.id);
        assert_eq!(other.video_settings, video::Settings::default());
    }

    #[tokio::test]
    #[ignore = "requires PostgreSQL"]
    async fn persists_motion_settings_for_the_same_guest() {
        let credential: [u8; 32] = rand::random();
        let store = Store::default();
        let guest = store.identify(&credential).await.unwrap();
        assert!(!guest.original_motion);
        assert_eq!(store.save_motion_settings(guest.id, true).await, Ok(1));

        let reconnect = Store::default();
        let restored = reconnect.identify(&credential).await.unwrap();
        assert_eq!(restored.id, guest.id);
        assert!(restored.original_motion);
        assert_eq!(restored.video_settings, video::Settings::default());
        let other_credential: [u8; 32] = rand::random();
        let other = reconnect.identify(&other_credential).await.unwrap();
        assert_ne!(other.id, guest.id);
        assert!(!other.original_motion);

        assert_eq!(reconnect.save_motion_settings(guest.id, false).await, Ok(1));
        assert!(!reconnect.identify(&credential).await.unwrap().original_motion);
    }
}
