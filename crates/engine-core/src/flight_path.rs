use std::f32::consts::TAU;

use crate::flight::{angle, mix_point, Flight, FlightSpace, Point};

#[derive(Clone, Copy)]
pub struct LandingPoint {
    /// Position of the moving body's centre at rest, including clearance.
    pub position: Point,
    pub yaw: f32,
}

#[derive(Clone, Copy)]
struct PathNode {
    distance: f32,
    position: Point,
    yaw: f32,
    curvature: f32,
}

pub struct LandingPath {
    nodes: Vec<PathNode>,
}

impl LandingPath {
    pub fn length(&self) -> f32 {
        self.nodes.last().unwrap().distance
    }

    /// Sample by horizontal arc length. Linear height interpolation preserves
    /// the clearance along the exact line segments checked by the planner.
    fn sample(&self, distance: f32) -> PathNode {
        let upper = self
            .nodes
            .partition_point(|node| node.distance < distance)
            .clamp(1, self.nodes.len() - 1);
        let a = self.nodes[upper - 1];
        let b = self.nodes[upper];
        let t = ((distance - a.distance) / (b.distance - a.distance)).clamp(0.0, 1.0);
        PathNode {
            distance,
            position: mix_point(a.position, b.position, t),
            yaw: angle(a.yaw + angle(b.yaw - a.yaw) * t),
            curvature: a.curvature + (b.curvature - a.curvature) * t,
        }
    }
}

#[derive(Clone, Copy)]
struct Turn {
    centre: [f32; 2],
    radius: f32,
    sign: f32,
    yaw: f32,
}

impl Turn {
    fn new(x: f32, z: f32, yaw: f32, radius: f32, sign: f32) -> Self {
        let offset = radius * sign;
        Self {
            centre: [x + offset * yaw.cos(), z + offset * yaw.sin()],
            radius,
            sign,
            yaw,
        }
    }

    fn position(self, yaw: f32) -> [f32; 2] {
        let offset = self.radius * self.sign;
        [
            self.centre[0] - offset * yaw.cos(),
            self.centre[1] - offset * yaw.sin(),
        ]
    }

    fn arc(self, from: f32, to: f32) -> f32 {
        let sweep = (self.sign * (to - from)).rem_euclid(TAU);
        self.radius * if sweep > TAU - 1e-4 { 0.0 } else { sweep }
    }
}

struct Candidate {
    first: Turn,
    second: Turn,
    tangent: f32,
    arc_in: f32,
    straight: f32,
    arc_out: f32,
    final_leg: f32,
}

impl Candidate {
    fn new(first: Turn, second: Turn, final_leg: f32) -> Option<Self> {
        let dx = second.centre[0] - first.centre[0];
        let dz = second.centre[1] - first.centre[1];
        let offset = second.radius * second.sign - first.radius * first.sign;
        let square = dx * dx + dz * dz - offset * offset;
        if square <= 1e-6 {
            return None;
        }
        let straight = square.sqrt();
        let tangent = dx.atan2(-dz) - offset.atan2(straight);
        Some(Self {
            first,
            second,
            tangent,
            arc_in: first.arc(first.yaw, tangent),
            straight,
            arc_out: second.arc(tangent, second.yaw),
            final_leg,
        })
    }

    fn length(&self) -> f32 {
        self.arc_in + self.straight + self.arc_out + self.final_leg
    }

    fn sample(&self, s: f32) -> (f32, f32, f32, f32) {
        if s < self.arc_in {
            let k = self.first.sign / self.first.radius;
            let yaw = self.first.yaw + k * s;
            let [x, z] = self.first.position(yaw);
            return (x, z, yaw, k);
        }
        let s = s - self.arc_in;
        if s < self.straight {
            let yaw = self.tangent;
            let [x, z] = self.first.position(yaw);
            return (x + yaw.sin() * s, z - yaw.cos() * s, yaw, 0.0);
        }
        let s = s - self.straight;
        if s < self.arc_out {
            let k = self.second.sign / self.second.radius;
            let yaw = self.tangent + k * s;
            let [x, z] = self.second.position(yaw);
            return (x, z, yaw, k);
        }
        let yaw = self.second.yaw;
        let [x, z] = self.second.position(yaw);
        let s = s - self.arc_out;
        (x + yaw.sin() * s, z - yaw.cos() * s, yaw, 0.0)
    }
}

/// Try a bounded set of arc–straight–arc routes followed by a straight final.
/// All candidate segments are checked with the same sweep used for flight.
pub fn plan_landing(
    flight: &Flight,
    pad: LandingPoint,
    radius: f32,
    space: &impl FlightSpace,
) -> Option<LandingPath> {
    let [x, y, z] = flight.position;
    let [end_x, end_y, end_z] = pad.position;
    let (sy, cy) = pad.yaw.sin_cos();
    let mut result = None;
    let mut best = f32::INFINITY;

    for final_leg in [8.0, 14.0, 20.0] {
        let gate = [end_x - final_leg * sy, end_z + final_leg * cy];
        for sign_in in [-1.0, 1.0] {
            let first = Turn::new(x, z, flight.yaw, (flight.speed * 0.55).max(5.0), sign_in);
            for sign_out in [-1.0, 1.0] {
                let second = Turn::new(gate[0], gate[1], pad.yaw, 6.0, sign_out);
                let Some(route) = Candidate::new(first, second, final_leg) else {
                    continue;
                };
                let length = route.length();
                if length >= best || !(1.0..=260.0).contains(&length) {
                    continue;
                }
                let count = length.ceil() as usize;
                let mut nodes = Vec::with_capacity(count + 1);
                let gate_dist = length - final_leg;
                let gate_y = end_y + final_leg * 0.18;
                for i in 0..=count {
                    let s = length * i as f32 / count as f32;
                    let (x, z, yaw, curvature) = route.sample(s);
                    let nominal = if s >= gate_dist {
                        end_y + (length - s) * 0.18
                    } else {
                        let t = s / gate_dist;
                        let blend = t * t * (3.0 - 2.0 * t);
                        y + (gate_y - y) * blend
                    };
                    let height = nominal.max(space.floor(x, z) + radius + 0.08);
                    nodes.push(PathNode {
                        distance: s,
                        position: [x, height, z],
                        yaw,
                        curvature,
                    });
                }
                // Raise earlier/later samples so steep terrain can be crossed without a snap.
                for i in (0..count).rev() {
                    let rise = (nodes[i + 1].distance - nodes[i].distance) * 0.68;
                    nodes[i].position[1] =
                        nodes[i].position[1].max(nodes[i + 1].position[1] - rise);
                }
                for i in 1..=count {
                    let fall = (nodes[i].distance - nodes[i - 1].distance) * 0.68;
                    nodes[i].position[1] =
                        nodes[i].position[1].max(nodes[i - 1].position[1] - fall);
                }
                nodes[0].position = flight.position;
                nodes[count].position = pad.position;
                nodes[count].yaw = pad.yaw;
                let clear = nodes.windows(2).all(|pair| {
                    let [a, b] = pair else { unreachable!() };
                    let dy = b.position[1] - a.position[1];
                    dy.abs() <= (b.distance - a.distance) * 0.75
                        && space.sweep(a.position, b.position, radius).is_none()
                });
                if clear {
                    best = length;
                    result = Some(LandingPath { nodes });
                }
            }
        }
    }
    result
}

pub struct LandingApproach {
    path: LandingPath,
    distance: f32,
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum ApproachStatus {
    Active,
    Arrived,
    Blocked,
}

impl LandingApproach {
    pub fn new(path: LandingPath) -> Self {
        Self {
            path,
            distance: 0.0,
        }
    }

    pub fn remaining(&self) -> f32 {
        (self.path.length() - self.distance).max(0.0)
    }

    pub fn step(
        &mut self,
        flight: &mut Flight,
        dt: f32,
        radius: f32,
        space: &impl FlightSpace,
    ) -> ApproachStatus {
        let left = self.remaining();
        let v =
            flight.speed + ((1.7 + left * 0.7).min(12.0) - flight.speed) * -(-2.4 * dt).exp_m1();
        let distance = (self.distance + v * dt).min(self.path.length());
        let next = self.path.sample(distance);
        if space
            .sweep(flight.position, next.position, radius)
            .is_some()
        {
            return ApproachStatus::Blocked;
        }
        let [x, y, z] = flight.position;
        let horizontal = (next.position[0] - x).hypot(next.position[2] - z);
        let pitch = (next.position[1] - y).atan2(horizontal);
        flight.position = next.position;
        flight.yaw = next.yaw;
        flight.pitch += (pitch - flight.pitch) * -(-10.0 * dt).exp_m1();
        let roll = (next.curvature * v * 0.45).clamp(-0.52, 0.52);
        flight.roll += (roll - flight.roll) * -(-7.0 * dt).exp_m1();
        flight.pull_up = 0.0;
        flight.impact = 0.0;
        flight.speed = v;
        flight.refresh_clearance(space);
        self.distance = distance;
        if self.remaining() > 0.0 {
            ApproachStatus::Active
        } else {
            flight.speed = 0.0;
            flight.pitch = 0.0;
            flight.roll = 0.0;
            ApproachStatus::Arrived
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::flight::{FlightInput, FlightTuning};
    use crate::flight_space::{FlightBox, FlightHeightfield};

    #[test]
    fn plans_and_lands_with_fixed_ticks() {
        let space = FlightHeightfield::new(32, [-64.0, -64.0], 4.0, 0.0, 0.0, None).unwrap();
        let mut flight = Flight::new([0.0, 6.0, 20.0], 0.0, 15.0);
        let pad = LandingPoint {
            position: [2.0, 0.7, -20.0],
            yaw: 0.0,
        };
        let path = plan_landing(&flight, pad, 0.48, &space).unwrap();
        let mut approach = LandingApproach::new(path);
        for _ in 0..900 {
            let status = approach.step(&mut flight, 1.0 / 60.0, 0.48, &space);
            assert!(status != ApproachStatus::Blocked);
            if status == ApproachStatus::Arrived {
                assert_eq!(flight.position, pad.position);
                assert_eq!(flight.speed, 0.0);
                return;
            }
        }
        panic!("did not land");
    }

    #[test]
    fn rejects_obstructed_pad() {
        let mut space = FlightHeightfield::new(32, [-64.0, -64.0], 4.0, 0.0, 0.0, None).unwrap();
        space.add_box(FlightBox {
            min: [0.0, 0.0, -22.0],
            max: [4.0, 4.0, -18.0],
        });
        let flight = Flight::new([0.0, 5.0, 20.0], 0.0, 15.0);
        let pad = LandingPoint {
            position: [2.0, 0.7, -20.0],
            yaw: 0.0,
        };
        assert!(plan_landing(&flight, pad, 0.48, &space).is_none());
    }

    #[test]
    fn dive_assist_intervenes_and_keeps_terrain_clear() {
        let space = FlightHeightfield::new(32, [-128.0, -128.0], 8.0, 0.0, 0.0, None).unwrap();
        let mut flight = Flight::new([0.0, 11.0, 45.0], 0.0, 16.0);
        let tuning = FlightTuning::default();
        let input = FlightInput {
            pitch: -0.85,
            ..Default::default()
        };
        let mut assisted = false;
        for _ in 0..160 {
            flight.step(1.0 / 60.0, input, tuning, &space);
            assisted |= flight.pull_up > 0.0;
            assert!(flight.clearance >= tuning.radius - 1e-4);
        }
        assert!(assisted);
    }
}
