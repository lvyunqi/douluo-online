//! Fixed-tick kinematics shared by native authorities and WebAssembly clients.

/// Limit diagonal steering, then round once to the caller's fixed-point unit.
pub fn steering(axis_x: i8, axis_z: i8, max_step: f32) -> (i32, i32) {
    let x = f32::from(axis_x);
    let z = f32::from(axis_z);
    let scale = max_step / x.hypot(z).max(127.0);
    ((x * scale).round() as i32, (z * scale).round() as i32)
}

/// Resolve one bounded displacement against a caller-supplied collision query.
pub fn slide(
    (x, z): (i32, i32),
    (dx, dz): (i32, i32),
    open: impl Fn(i32, i32) -> bool,
) -> (i32, i32) {
    let x = if open(x + dx, z) { x + dx } else { x };
    let z = if open(x, z + dz) { z + dz } else { z };
    (x, z)
}

#[derive(Clone, Copy, Default)]
pub struct GroundContact(u8);

impl GroundContact {
    /// Advance the contact timer and start a jump only while grounded.
    pub fn step(&mut self, launch: bool, hang_ticks: u8) {
        self.0 = self.0.saturating_sub(1);
        if launch && self.0 == 0 {
            self.0 = hang_ticks;
        }
    }

    pub fn flight_ticks(self) -> u8 {
        self.0
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn steering_limits_diagonal_speed() {
        assert_eq!(steering(127, 0, 84.0), (84, 0));
        let diagonal = steering(127, 127, 84.0);
        assert_eq!(diagonal, (59, 59));
        assert!(f32::hypot(diagonal.0 as f32, diagonal.1 as f32) <= 84.0);
    }

    #[test]
    fn slides_along_a_blocked_axis() {
        assert_eq!(slide((4, 1), (2, 3), |x, _| x < 5), (4, 4));
    }

    #[test]
    fn cannot_launch_again_until_ground_contact() {
        let mut ground = GroundContact::default();
        ground.step(true, 4);
        for ticks in [3, 2, 1] {
            ground.step(true, 4);
            assert_eq!(ground.flight_ticks(), ticks);
        }
        ground.step(false, 4);
        assert_eq!(ground.flight_ticks(), 0);
    }
}
