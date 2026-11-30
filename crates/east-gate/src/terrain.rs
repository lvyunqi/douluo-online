use axum::body::Bytes;
use std::sync::atomic::{AtomicU32, Ordering};
use std::time::Duration;
use tokio::sync::watch;
use tokio::time::Instant;

const MEADOW: (i32, i32) = (-24_900, 31_400);
const REACH_CM: i32 = 1900;
const LIFE: Duration = Duration::from_secs(8);

#[derive(Clone, Copy)]
pub(crate) struct Crater {
    id: u32,
    until: Instant,
}

impl Crater {
    pub(crate) fn packet(self) -> Option<Bytes> {
        let left = self.until.checked_duration_since(Instant::now())?;
        let milliseconds = u16::try_from(left.as_millis()).ok()?;
        if milliseconds == 0 {
            return None;
        }
        let mut bytes = [0; 15];
        bytes[0] = 6;
        bytes[1..5].copy_from_slice(&self.id.to_le_bytes());
        bytes[5..9].copy_from_slice(&MEADOW.0.to_le_bytes());
        bytes[9..13].copy_from_slice(&MEADOW.1.to_le_bytes());
        bytes[13..].copy_from_slice(&milliseconds.to_le_bytes());
        Some(Bytes::copy_from_slice(&bytes))
    }
}

#[derive(Default)]
pub(crate) struct TerrainEvents {
    next: AtomicU32,
    active: watch::Sender<Option<Crater>>,
}

impl TerrainEvents {
    pub(crate) fn subscribe(&self) -> watch::Receiver<Option<Crater>> {
        self.active.subscribe()
    }

    pub(crate) fn strike(&self, x: i32, z: i32) -> bool {
        let dx = i64::from(x) - i64::from(MEADOW.0);
        let dz = i64::from(z) - i64::from(MEADOW.1);
        let reach = i64::from(REACH_CM);
        if dx.abs() > reach || dz.abs() > reach || dx * dx + dz * dz > reach * reach {
            return false;
        }
        let now = Instant::now();
        self.active.send_if_modified(|current| {
            if current.is_some_and(|crater| now < crater.until) {
                return false;
            }
            let id = self.next.fetch_add(1, Ordering::Relaxed).wrapping_add(1);
            *current = Some(Crater {
                id: id.max(1),
                until: now + LIFE,
            });
            true
        })
    }
}

#[cfg(test)]
mod tests {
    use super::{TerrainEvents, MEADOW};

    #[test]
    fn accepts_only_one_crater_near_the_meadow() {
        let events = TerrainEvents::default();
        let receiver = events.subscribe();
        assert!(!events.strike(0, 0));
        assert!(events.strike(MEADOW.0, MEADOW.1));
        assert!(!events.strike(MEADOW.0, MEADOW.1));
        let packet = receiver.borrow().unwrap().packet().unwrap();
        assert_eq!(packet.len(), 15);
        assert_eq!(&packet[..5], &[6, 1, 0, 0, 0]);
        assert_eq!(&packet[5..9], &MEADOW.0.to_le_bytes());
        assert_eq!(&packet[9..13], &MEADOW.1.to_le_bytes());
    }
}
