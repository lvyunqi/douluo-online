use crate::navigation::expand_saved_position;
use rand::random_range;
use sha2::{Digest, Sha256};
use std::sync::Arc;
use tokio::sync::Mutex;
use tokio_postgres::{error::SqlState, Client, NoTls};

#[derive(Default)]
pub(crate) struct Store(Mutex<Option<Arc<Client>>>);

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

    pub async fn identify(&self, secret: &[u8]) -> Result<(i32, i32, i32), String> {
        let db = self.connection().await?;
        let digest = Sha256::digest(secret).to_vec();
        for _ in 0..10 {
            let id: i32 = random_range(10_000_000..100_000_000);
            let spawn = (id % 7 - 3) * 130;
            let row = db
                .query_one(
                    "INSERT INTO east_gate_guest (id, credential, x) VALUES ($1,$2,$3)
                 ON CONFLICT (credential) DO UPDATE SET credential=EXCLUDED.credential
                 RETURNING id,x,z,expanded_x,expanded_z",
                    &[&id, &digest, &spawn],
                )
                .await;
            match row {
                Ok(row) => {
                    let position = match (row.get(3), row.get(4)) {
                        (Some(x), Some(z)) => (x, z),
                        _ => expand_saved_position(row.get(1), row.get(2)),
                    };
                    return Ok((row.get(0), position.0, position.1));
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
}
