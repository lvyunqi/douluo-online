use std::collections::HashMap;

const CELL: i32 = 1600;
const RADIUS: f64 = 32.0;
// Continental chart in centimetres relative to the east gate.
const LEGACY_X: (i32, i32) = (-3_675_000, 4_025_000);
const LEGACY_Z: (i32, i32) = (-3_690_000, 6_510_000);
const fn expand(value: i32) -> i32 {
    value * 9 / 2
}
pub(crate) const X: (i32, i32) = (expand(LEGACY_X.0), expand(LEGACY_X.1));
pub(crate) const Z: (i32, i32) = (expand(LEGACY_Z.0), expand(LEGACY_Z.1));
const ARRIVALS: &[u8] = include_bytes!("../map/arrivals.bin");
const LEGACY_ARRIVALS: [(i32, i32); 15] = [
    (0, 0),
    (125_000, -990_000),
    (-1_175_000, 1_210_000),
    (-1_075_000, -1_890_000),
    (1_025_000, -390_000),
    (725_000, 4_110_000),
    (-23_700, 31_400),
    (-2_055_000, -90_000),
    (-1_460_000, 960_000),
    (848_200, -213_200),
    (-725_000, 4_610_000),
    (-932_500, 3_835_000),
    (-933_700, 3_818_600),
    (-1_433_400, 967_000),
    (-3_035_000, 785_000),
];

pub(crate) fn expand_saved_position(x: i32, z: i32) -> (i32, i32) {
    let x = x.clamp(LEGACY_X.0, LEGACY_X.1);
    let z = z.clamp(LEGACY_Z.0, LEGACY_Z.1);
    let strongest_axis = (x + 6_200).abs().max((222_400 - z).abs());
    if strongest_axis <= 237_000 {
        return (x, z);
    }

    // Towns and set pieces keep their original dimensions around their new arrivals.
    let mut offset = (0.0, 0.0);
    let mut nearest = i64::MAX;
    for (route, &(old_x, old_z)) in LEGACY_ARRIVALS.iter().enumerate().skip(1) {
        if route == 6 {
            continue;
        }
        let (dx, dz) = (x - old_x, z - old_z);
        let distance = i64::from(dx).pow(2) + i64::from(dz).pow(2);
        if distance >= nearest || distance >= 48_000_i64.pow(2) {
            continue;
        }
        nearest = distance;
        let (new_x, new_z) = arrival(route as u8).unwrap();
        let weight = ((48_000.0 - (distance as f64).sqrt()) / 24_000.0).min(1.0);
        offset = (
            f64::from(new_x + dx - expand(x)) * weight,
            f64::from(new_z + dz - expand(z)) * weight,
        );
    }
    let blend = (f64::from(strongest_axis - 237_000) / 114_000.0).min(1.0);
    (
        x + ((f64::from(expand(x) - x) + offset.0) * blend).round() as i32,
        z + ((f64::from(expand(z) - z) + offset.1) * blend).round() as i32,
    )
}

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

    pub(crate) fn clear_segment(&self, from: (i32, i32), to: (i32, i32)) -> bool {
        let (dx, dz) = (to.0 - from.0, to.1 - from.1);
        let steps = dx.unsigned_abs().max(dz.unsigned_abs()).div_ceil(24).max(1) as i32;
        (0..=steps).all(|i| self.free(from.0 + dx * i / steps, from.1 + dz * i / steps))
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
    use super::{arrival, expand_saved_position, Navigation, LEGACY_ARRIVALS, X, Z};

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
        assert_eq!(pos, (X.1, Z.0));
    }

    #[test]
    fn map_arrivals_are_bounded_and_have_free_spawn_points() {
        let nav = Navigation::load();
        assert_eq!(arrival(1), Some((562_500, -4_455_000)));
        assert_eq!(arrival(u8::MAX), None);
        assert_eq!(arrival(6), Some((-23_700, 31_400)));
        assert_eq!(arrival(11), Some((-4_196_250, 17_257_500)));
        assert_eq!(arrival(12), Some((-4_197_450, 17_241_100)));
        assert_eq!(arrival(13), Some((-6_543_400, 4_327_000)));
        assert_eq!(arrival(14), Some((-13_657_500, 3_532_500)));
        for route in 0..(super::ARRIVALS.len() / 8) as u8 {
            let point = arrival(route).unwrap();
            assert_eq!(nav.recover(point.0, point.1), point);
        }
        let (x, z) = arrival(4).unwrap();
        let blocked = nav.advance(x + 800, z, 400, 0);
        assert_eq!(blocked, (x + 800, z));
    }

    #[test]
    fn existing_saves_follow_their_map_locations() {
        for (route, &(x, z)) in LEGACY_ARRIVALS.iter().enumerate() {
            assert_eq!(Some(expand_saved_position(x, z)), arrival(route as u8));
        }
        assert_eq!(expand_saved_position(130, 0), (130, 0));
        assert_eq!(
            expand_saved_position(-500_000, 600_000),
            (-2_250_000, 2_700_000)
        );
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
