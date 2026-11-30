use std::collections::HashMap;

const CELL: i32 = 1600;
const RADIUS: f64 = 32.0;
// Upstream FIELD_LIMIT = 2450 m. Converted through the web map's east gate origin.
const X: (i32, i32) = (-251_168, 238_768);
const Z: (i32, i32) = (-22_568, 467_368);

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
        let bytes = include_bytes!("../map/majo-walls.bin");
        assert_eq!(&bytes[..4], b"DLW1");
        let count = u32::from_le_bytes(bytes[4..8].try_into().unwrap()) as usize;
        assert_eq!(bytes.len(), 8 + 16 * count);
        let mut grid: HashMap<_, Vec<_>> = HashMap::new();
        for row in bytes[8..].chunks_exact(16) {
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
            let ex = (half_x * cos.abs() + half_z * sin.abs() + RADIUS).ceil() as i32;
            let ez = (if half_z == 0.0 {
                half_x
            } else {
                half_x * sin.abs() + half_z * cos.abs()
            } + RADIUS)
                .ceil() as i32;
            for i in (x - ex).div_euclid(CELL)..=(x + ex).div_euclid(CELL) {
                for j in (z - ez).div_euclid(CELL)..=(z + ez).div_euclid(CELL) {
                    grid.entry((i, j)).or_default().push(wall);
                }
            }
        }
        Self(grid)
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
    use super::Navigation;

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
        assert!((-251_168..=238_768).contains(&pos.0));
        assert!((-22_568..=467_368).contains(&pos.1));
    }
}
