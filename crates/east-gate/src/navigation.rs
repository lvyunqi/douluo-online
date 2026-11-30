use std::collections::HashMap;

const CELL: i32 = 1600;
const RADIUS: f64 = 32.0;
// Continental chart in centimetres relative to the east gate.
const X: (i32, i32) = (-3_675_000, 4_025_000);
const Z: (i32, i32) = (-3_690_000, 6_510_000);
const ARRIVALS: &[u8] = include_bytes!("../map/arrivals.bin");

pub(crate) fn arrival(route: u8) -> Option<(i32, i32)> {
    let offset = usize::from(route) * 8;
    let row = ARRIVALS.get(offset..offset + 8)?;
    Some((
        i32::from_le_bytes(row[..4].try_into().unwrap()),
        i32::from_le_bytes(row[4..].try_into().unwrap()),
    ))
}

#[derive(Clone, Copy)]
struct Wall {
    x: f64,
    z: f64,
    half_x: f64,
    half_z: f64,
    cos: f64,
    sin: f64,
}

impl Wall {
    fn blocks(self, x: i32, z: i32) -> bool {
        let x = f64::from(x) - self.x;
        let z = f64::from(z) - self.z;
        if self.half_z == 0.0 {
            return x * x + z * z < (self.half_x + RADIUS).powi(2);
        }
        let u = ((x * self.cos - z * self.sin).abs() - self.half_x).max(0.0);
        let v = ((x * self.sin + z * self.cos).abs() - self.half_z).max(0.0);
        u * u + v * v < RADIUS * RADIUS
    }
}

pub(crate) struct Navigation(HashMap<(i32, i32), Vec<Wall>>);

impl Navigation {
    pub(crate) fn load() -> Self {
        let mut grid = HashMap::new();
        for bytes in [
            include_bytes!("../map/majo-walls.bin").as_slice(),
            include_bytes!("../map/district-walls.bin").as_slice(),
        ] {
            assert_eq!(&bytes[..4], b"DLW1");
            let count = u32::from_le_bytes(bytes[4..8].try_into().unwrap()) as usize;
            assert_eq!(bytes.len(), 8 + 16 * count);
            Self::index_walls(&mut grid, &bytes[8..]);
        }
        Self(grid)
    }

    fn index_walls(grid: &mut HashMap<(i32, i32), Vec<Wall>>, bytes: &[u8]) {
        for row in bytes.chunks_exact(16) {
            let x = i32::from_le_bytes(row[..4].try_into().unwrap());
            let z = i32::from_le_bytes(row[4..8].try_into().unwrap());
            let half_x = f64::from(u16::from_le_bytes(row[8..10].try_into().unwrap()));
            let half_z = f64::from(u16::from_le_bytes(row[10..12].try_into().unwrap()));
            let yaw = f64::from(f32::from_le_bytes(row[12..16].try_into().unwrap()));
            let (sin, cos) = yaw.sin_cos();
            let wall = Wall {
                x: f64::from(x),
                z: f64::from(z),
                half_x,
                half_z,
                cos,
                sin,
            };
            let (ex, ez) = if half_z == 0.0 {
                (half_x, half_x)
            } else {
                (
                    half_x * cos.abs() + half_z * sin.abs(),
                    half_x * sin.abs() + half_z * cos.abs(),
                )
            };
            let ex = (ex + RADIUS).ceil() as i32;
            let ez = (ez + RADIUS).ceil() as i32;
            for i in (x - ex).div_euclid(CELL)..=(x + ex).div_euclid(CELL) {
                for j in (z - ez).div_euclid(CELL)..=(z + ez).div_euclid(CELL) {
                    grid.entry((i, j)).or_default().push(wall);
                }
            }
        }
    }

    fn free(&self, x: i32, z: i32) -> bool {
        self.0
            .get(&(x.div_euclid(CELL), z.div_euclid(CELL)))
            .is_none_or(|walls| !walls.iter().any(|wall| wall.blocks(x, z)))
    }

    pub(crate) fn recover(&self, x: i32, z: i32) -> (i32, i32) {
        let x = x.clamp(X.0, X.1);
        let z = z.clamp(Z.0, Z.1);
        if self.free(x, z) {
            return (x, z);
        }
        // Old database rows can be inside one of the newly introduced structures.
        for radius in (50..=800).step_by(50) {
            for (i, j) in [
                (0, 1),
                (0, -1),
                (1, 0),
                (-1, 0),
                (1, 1),
                (-1, -1),
                (1, -1),
                (-1, 1),
            ] {
                let tx = (x + i * radius).clamp(X.0, X.1);
                let tz = (z + j * radius).clamp(Z.0, Z.1);
                if self.free(tx, tz) {
                    return (tx, tz);
                }
            }
        }
        (0, 0)
    }

    pub(crate) fn advance(&self, x: i32, z: i32, dx: i32, dz: i32) -> (i32, i32) {
        let tx = (x + dx).clamp(X.0, X.1);
        let tz = (z + dz).clamp(Z.0, Z.1);
        if self.free(tx, tz) {
            (tx, tz)
        } else if dx != 0 && self.free(tx, z) {
            (tx, z)
        } else if dz != 0 && self.free(x, tz) {
            (x, tz)
        } else {
            (x, z)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{arrival, Navigation};

    #[test]
    fn legacy_spawn_is_playable_and_a_wall_blocks_the_village_route() {
        let nav = Navigation::load();
        assert!(nav.free(0, 0));
        let mut pos = (0, 0);
        for _ in 0..60 {
            pos = nav.advance(pos.0, pos.1, -15, 0);
        }
        assert!((-650..=-250).contains(&pos.0), "{pos:?}");
    }

    #[test]
    fn admits_the_distant_city_and_clamps_invalid_saved_positions() {
        let nav = Navigation::load();
        assert_eq!(nav.recover(-52_200, 438_400), (-52_200, 438_400));
        let pos = nav.recover(i32::MAX, i32::MIN);
        assert!(nav.free(pos.0, pos.1));
        assert_eq!(pos, (4_025_000, -3_690_000));
    }

    #[test]
    fn map_arrivals_are_bounded_and_have_free_spawn_points() {
        let nav = Navigation::load();
        assert_eq!(arrival(1), Some((125_000, -990_000)));
        assert_eq!(arrival(u8::MAX), None);
        assert_eq!(arrival(6), Some((-23_700, 31_400)));
        assert_eq!(arrival(11), Some((-932_500, 3_835_000)));
        assert_eq!(arrival(12), Some((-933_700, 3_818_600)));
        assert_eq!(arrival(13), Some((-1_433_400, 967_000)));
        assert_eq!(arrival(14), Some((-3_035_000, 785_000)));
        for route in 0..15 {
            let point = arrival(route).unwrap();
            assert_eq!(nav.recover(point.0, point.1), point);
        }
        let (x, z) = arrival(4).unwrap();
        let blocked = nav.advance(x + 800, z, 400, 0);
        assert_eq!(blocked, (x + 800, z));
    }

    #[test]
    fn dongyang_pier_rails_hold_guests_on_the_deck() {
        let nav = Navigation::load();
        let (x, z) = arrival(12).unwrap();
        assert_eq!(nav.advance(x, z - 2000, 0, -16), (x, z - 2016));
        assert_eq!(nav.advance(x + 200, z - 2000, 50, 0), (x + 200, z - 2000));
        assert_eq!(nav.advance(x, z - 3700, 0, -65), (x, z - 3700));
    }

    #[test]
    fn round_market_furniture_is_indexed_on_both_sides_of_a_cell_edge() {
        let nav = Navigation::load();
        // The Xingluo fountain crosses the next Z cell even with yaw at π/2.
        let (x, z) = arrival(4).unwrap();
        assert!(!nav.free(x + 650, z + 3000));
        assert!(nav.free(x, z + 2700));
    }
}
