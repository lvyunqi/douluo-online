
use std::f32::consts::PI;

pub type Point = [f32; 3];

/// Surface heights and a continuous swept body query in Y-up world metres.
pub trait FlightSpace {
    fn floor(&self, x: f32, z: f32) -> f32;
    fn sweep(&self, from: Point, to: Point, radius: f32) -> Option<Contact>;
}

#[derive(Clone, Copy, Debug)]
pub struct Contact {
    /// Fraction of the segment in [0, 1] at first contact.
    pub time: f32,
    pub normal: Point,
}

#[derive(Clone, Copy)]
pub struct FlightTuning {
    pub minimum: f32,
    pub cruise: f32,
    pub boost: f32,
    pub brake: f32,
    pub maximum: f32,
    pub radius: f32,
    pub assist: bool,
}

impl Default for FlightTuning {
    fn default() -> Self {
        Self {
            minimum: 5.0,
            cruise: 16.0,
            boost: 27.0,
            brake: 7.0,
            maximum: 39.0,
            radius: 0.48,
            assist: true,
        }
    }
}

#[derive(Clone, Copy, Default)]
pub struct FlightInput {
    /// Normalized input. Positive pitch climbs and positive turn goes right.
    pub turn: f32,
    pub pitch: f32,
    pub boost: bool,
    pub brake: bool,
}

#[derive(Clone, Copy, Debug)]
pub struct Flight {
    pub position: Point,
    pub yaw: f32,
    pub pitch: f32,
    pub roll: f32,
    pub speed: f32,
    pub energy: f32,
    pub clearance: f32,
    pub pull_up: f32,
    pub impact: f32,
    turn_rate: f32,
    pitch_rate: f32,
    held_height: Option<f32>,
}

pub(crate) fn mix_point(a: Point, b: Point, t: f32) -> Point {
    std::array::from_fn(|axis| a[axis] + (b[axis] - a[axis]) * t)
}

pub(crate) fn angle(value: f32) -> f32 {
    value.sin().atan2(value.cos())
}

fn damp(current: f32, target: f32, rate: f32, dt: f32) -> f32 {
    current + (target - current) * -(-rate * dt).exp_m1()
}

fn unit_input(value: f32) -> f32 {
    if value.is_finite() {
        value.clamp(-1.0, 1.0)
    } else {
        0.0
    }
}

impl Flight {
    pub fn new(position: Point, yaw: f32, speed: f32) -> Self {
        Self {
            position,
            yaw,
            pitch: 0.0,
            roll: 0.0,
            speed,
            energy: 1.0,
            clearance: 0.0,
            pull_up: 0.0,
            impact: 0.0,
            turn_rate: 0.0,
            pitch_rate: 0.0,
            held_height: None,
        }
    }

    /// Query four increasing angular rates. Each arc is swept as six chords.
    /// A steeper arc covers different terrain, so feasibility need not be monotonic.
    fn pull_rate(&self, space: &impl FlightSpace, radius: f32) -> f32 {
        if self.pitch >= -0.1 {
            return 0.0;
        }
        let [x, y, z] = self.position;
        let (sy, cy) = self.yaw.sin_cos();
        let (sp, cp) = self.pitch.sin_cos();
        for rate in [0.35, 0.8, 1.6, 3.4] {
            let r = self.speed / rate;
            let mut previous = self.position;
            let mut clear = true;
            for i in 1..=6 {
                let theta = self.pitch * (1.0 - i as f32 / 6.0);
                let (s, c) = theta.sin_cos();
                let d = r * (s - sp);
                let p = [x + sy * d, y - r * (c - cp), z - cy * d];
                if space.sweep(previous, p, radius).is_some() {
                    clear = false;
                    break;
                }
                previous = p;
            }
            if clear {
                return if rate == 0.35 { 0.0 } else { rate };
            }
        }
        3.4
    }

    /// Advance one fixed tick. Use the same tuning, timestep and space on all authorities.
    pub fn step(
        &mut self,
        dt: f32,
        input: FlightInput,
        tuning: FlightTuning,
        space: &impl FlightSpace,
    ) {
        debug_assert!(dt.is_finite() && dt > 0.0 && dt <= 0.05);
        let turn = unit_input(input.turn);
        let climb = unit_input(input.pitch);
        self.refresh_clearance(space);
        let ratio = (self.speed / tuning.cruise).clamp(0.4, 2.5);
        let max_turn = 1.35 / ratio.powf(0.42);
        self.turn_rate = damp(self.turn_rate, turn * max_turn, 6.0, dt);
        self.yaw = angle(self.yaw + self.turn_rate * dt);

        let mut wanted = climb * 1.35;
        if tuning.assist && climb.abs() < 0.06 {
            let held = *self.held_height.get_or_insert(self.clearance.max(1.15));
            let look = (self.speed * 0.55).max(3.0);
            let [x, _, z] = self.position;
            let ahead = space.floor(x + self.yaw.sin() * look, z - self.yaw.cos() * look);
            let slope = (ahead - space.floor(x, z)).atan2(look).clamp(-0.5, 0.5);
            let follow = (1.0 - (self.clearance - 4.0) / 8.0).clamp(0.0, 1.0);
            let correction = ((held - self.clearance) * 0.16).clamp(-0.26, 0.26);
            wanted = ((slope + correction) * follow - self.pitch) * 2.3;
        } else {
            self.held_height = None;
        }
        self.pull_up = if tuning.assist {
            self.pull_rate(space, tuning.radius)
                .min((-self.pitch * 9.0).max(0.0))
        } else {
            0.0
        };
        if self.pull_up > 0.0 {
            wanted = wanted.max(self.pull_up);
        }
        let response = if self.pull_up > 0.0 { 16.0 } else { 7.0 };
        self.pitch_rate = damp(self.pitch_rate, wanted, response, dt);
        self.pitch = (self.pitch + self.pitch_rate * dt).clamp(-1.34, 1.12);
        self.roll = damp(self.roll, self.turn_rate / max_turn * 0.82, 5.0, dt);

        let boosting = input.boost && !input.brake && self.energy > 0.0;
        let target = if boosting {
            tuning.boost
        } else if input.brake {
            tuning.brake
        } else {
            tuning.cruise
        };
        let regen = (1.0 - (self.clearance - 0.8) / 5.0).clamp(0.0, 1.0);
        let energy_rate = if boosting {
            -0.23
        } else {
            0.055 + 0.19 * regen * regen
        };
        self.energy = (self.energy + dt * energy_rate).clamp(0.0, 1.0);
        let gravity = self.pitch.sin() * 10.0;
        let response = if input.brake { 2.2 } else { 0.85 };
        self.speed = damp(self.speed, target - gravity / response, response, dt)
            .clamp(tuning.minimum, tuning.maximum);
        let (sy, cy) = self.yaw.sin_cos();
        let (sp, cp) = self.pitch.sin_cos();
        let direction = [sy * cp, sp, -cy * cp];
        let start = self.position;
        let target = std::array::from_fn(|i| start[i] + direction[i] * self.speed * dt);
        self.impact = damp(self.impact, 0.0, 6.0, dt);
        if let Some(hit) = space.sweep(start, target, tuning.radius) {
            let contact = mix_point(start, target, (hit.time - 0.0002).max(0.0));
            self.position = contact;
            let n = hit.normal;
            let into = direction[0] * n[0] + direction[1] * n[1] + direction[2] * n[2];
            let slide: Point = std::array::from_fn(|i| direction[i] - n[i] * into.min(0.0));
            let end = std::array::from_fn(|i| {
                contact[i] + slide[i] * self.speed * dt * (1.0 - hit.time)
            });
            let time = space
                .sweep(contact, end, tuning.radius)
                .map_or(1.0, |next| (next.time - 0.0002).max(0.0));
            self.position = mix_point(contact, end, time);
            self.impact = self.impact.max(-into);
            self.speed = (self.speed * (1.0 + into.min(0.0) * 0.18)).max(tuning.minimum);
            if n[1] >= 0.5 {
                self.pitch = self.pitch.max(0.035);
                self.pitch_rate = self.pitch_rate.max(0.0);
                self.held_height = None;
            } else if self.yaw.is_finite() && n[0].hypot(n[2]) > 0.5 {
                let away = n[0].atan2(-n[2]);
                let desired = if slide[0].hypot(slide[2]) > 0.2 {
                    slide[0].atan2(-slide[2])
                } else {
                    away + if turn < 0.0 { PI * 0.4 } else { -PI * 0.4 }
                };
                self.yaw = angle(self.yaw + angle(desired - self.yaw) * 0.32);
            }
        } else {
            self.position = target;
        }
        self.refresh_clearance(space);
    }

    pub fn refresh_clearance(&mut self, space: &impl FlightSpace) {
        self.clearance = self.position[1] - space.floor(self.position[0], self.position[2]);
    }
}
