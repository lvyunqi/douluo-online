use axum::body::Bytes;
use std::sync::atomic::{AtomicU32, Ordering};
use std::time::Duration;
use tokio::sync::watch;
use tokio::time::Instant;

const WORLD_HALF_CM: i32 = 245_000;
const TEST_MEADOW: (i32, i32) = (-24_900, 31_400);
const TEST_REACH_CM: i32 = 1900;
const MAX_ACTIVE: usize = 12;
const LIFE: Duration = Duration::from_secs(8);
const WIND_SLASH: u8 = 1;
const EVENT_HEADER_SIZE: usize = 3;
const EVENT_SIZE: usize = 25;

#[derive(Clone, Copy)]
pub(crate) struct Crater {
    id: u32,
    x: i32,
    z: i32,
    from_x: i32,
    from_z: i32,
    yaw_millirad: i16,
    kind: u8,
    until: Instant,
}

#[derive(Default)]
pub(crate) struct TerrainEvents {
    next: AtomicU32,
    active: watch::Sender<Vec<Crater>>,
}

impl TerrainEvents {
    pub(crate) fn subscribe(&self) -> watch::Receiver<Vec<Crater>> {
        self.active.subscribe()
    }

    pub(crate) fn strike(&self, x: i32, z: i32) -> bool {
        let dx = i64::from(x) - i64::from(TEST_MEADOW.0);
        let dz = i64::from(z) - i64::from(TEST_MEADOW.1);
        let reach = i64::from(TEST_REACH_CM);
        if dx.abs() > reach || dz.abs() > reach || dx * dx + dz * dz > reach * reach {
            return false;
        }
        self.push(x, z, x, z, 0, 0)
    }

    pub(crate) fn wind_slash(
        &self,
        from: (i32, i32),
        to: (i32, i32),
        yaw_millirad: i16,
    ) -> bool {
        self.push(to.0, to.1, from.0, from.1, yaw_millirad, WIND_SLASH)
    }

    fn push(
        &self,
        x: i32,
        z: i32,
        from_x: i32,
        from_z: i32,
        yaw_millirad: i16,
        kind: u8,
    ) -> bool {
        if [x, z, from_x, from_z]
            .into_iter()
            .any(|coordinate| coordinate.unsigned_abs() > WORLD_HALF_CM as u32)
        {
            return false;
        }

        let now = Instant::now();
        let mut inserted = false;
        self.active.send_if_modified(|current| {
            current.retain(|event| now < event.until);
            if current.len() >= MAX_ACTIVE {
                return false;
            }

            let id = self.next.fetch_add(1, Ordering::Relaxed).wrapping_add(1);
            current.push(Crater {
                id: id.max(1),
                x,
                z,
                from_x,
                from_z,
                yaw_millirad,
                kind,
                until: now + LIFE,
            });
            inserted = true;
            true
        });
        inserted
    }

    pub(crate) fn packet(events: &[Crater]) -> Option<Bytes> {
        let now = Instant::now();
        let active = events
            .iter()
            .filter_map(|event| {
                let milliseconds = event.until.checked_duration_since(now)?.as_millis();
                let milliseconds = u16::try_from(milliseconds).ok()?;
                (milliseconds > 0).then_some((event, milliseconds))
            })
            .collect::<Vec<_>>();
        if active.is_empty() {
            return None;
        }

        let mut bytes = vec![0; EVENT_HEADER_SIZE + EVENT_SIZE * active.len()];
        bytes[0] = 6;
        bytes[1] = 1;
        bytes[2] = active.len() as u8;
        for (index, (event, milliseconds)) in active.into_iter().enumerate() {
            let at = EVENT_HEADER_SIZE + index * EVENT_SIZE;
            bytes[at..at + 4].copy_from_slice(&event.id.to_le_bytes());
            bytes[at + 4..at + 8].copy_from_slice(&event.x.to_le_bytes());
            bytes[at + 8..at + 12].copy_from_slice(&event.z.to_le_bytes());
            bytes[at + 12..at + 14].copy_from_slice(&milliseconds.to_le_bytes());
            bytes[at + 14] = event.kind;
            bytes[at + 15..at + 17].copy_from_slice(&event.yaw_millirad.to_le_bytes());
            bytes[at + 17..at + 21].copy_from_slice(&event.from_x.to_le_bytes());
            bytes[at + 21..at + 25].copy_from_slice(&event.from_z.to_le_bytes());
        }
        Some(Bytes::from(bytes))
    }
}

#[cfg(test)]
mod tests {
    use super::{TerrainEvents, MAX_ACTIVE, TEST_MEADOW, WORLD_HALF_CM};

    #[test]
    fn packs_seeded_terrain_events_at_their_world_positions() {
        let events = TerrainEvents::default();
        let receiver = events.subscribe();
        assert!(events.strike(TEST_MEADOW.0, TEST_MEADOW.1));
        assert!(events.wind_slash((77_000, 38_400), (82_000, 38_400), 0));

        let current = receiver.borrow();
        let packet = TerrainEvents::packet(&current).unwrap();
        assert_eq!(packet.len(), 3 + 2 * 25);
        assert_eq!(&packet[..3], &[6, 1, 2]);
        assert_eq!(&packet[3..7], &1_u32.to_le_bytes());
        assert_eq!(&packet[7..11], &(-24_900_i32).to_le_bytes());
        assert_eq!(&packet[11..15], &31_400_i32.to_le_bytes());
        assert_eq!(packet[3 + 25 + 14], 1);
        assert_eq!(
            &packet[3 + 25 + 17..3 + 25 + 21],
            &77_000_i32.to_le_bytes()
        );
    }

    #[test]
    fn limits_active_scars_and_world_coordinates() {
        let events = TerrainEvents::default();
        assert!(!events.strike(WORLD_HALF_CM + 1, 0));
        assert!(!events.wind_slash((WORLD_HALF_CM + 1, 0), (0, 0), 0));
        for index in 0..MAX_ACTIVE {
            let point = (index as i32, index as i32);
            assert!(events.wind_slash(point, (point.0 + 1, point.1), 0));
        }
        assert!(!events.wind_slash((100, 100), (101, 100), 0));
    }
}
