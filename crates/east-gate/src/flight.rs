use std::collections::HashMap;

const BUCKET: i32 = 1600;
const RADIUS: f64 = 34.0;
const HEIGHT: f64 = 172.0;
const CLEARANCE: i32 = 42;
const CEILING: i32 = 30_000;
const STEP: f64 = 1.0 / 60.0;
const TAKEOFF: u8 = 1;
const LAND: u8 = 2;
const BOOST: u8 = 4;

#[derive(Clone, Copy)]
struct Solid {
    x: f64,
    z: f64,
    hx: f64,
    hz: f64,
    sin: f64,
    cos: f64,
    low: i32,
    high: i32,
    slab: bool,
}

impl Solid {
    fn inside(self, x: f64, z: f64, radius: f64) -> bool {
        let dx = x - self.x;
        let dz = z - self.z;
        if self.hz == 0.0 {
            return dx * dx + dz * dz < (self.hx + radius).powi(2);
        }
        let u = ((dx * self.cos - dz * self.sin).abs() - self.hx).max(0.0);
        let v = ((dx * self.sin + dz * self.cos).abs() - self.hz).max(0.0);
        if radius == 0.0 {
            u == 0.0 && v == 0.0
        } else {
            u * u + v * v < radius * radius
        }
    }
}

pub(crate) struct Space {
    x: i32,
    z: i32,
    cols: usize,
    rows: usize,
    step: i32,
    sea: i32,
    samples: Vec<i16>,
    cells: HashMap<(i32, i32), Vec<Solid>>,
}

fn signed(data: &[u8], at: usize) -> i32 {
    i32::from_le_bytes(data[at..at + 4].try_into().unwrap())
}

fn unsigned(data: &[u8], at: usize) -> u16 {
    u16::from_le_bytes(data[at..at + 2].try_into().unwrap())
}

fn cell(x: f64) -> i32 {
    (x / f64::from(BUCKET)).floor() as i32
}

impl Space {
    pub(crate) fn load() -> Self {
        let data = include_bytes!("../map/flight.bin");
        assert_eq!(&data[..4], b"DLF1");
        let cols = usize::from(unsigned(data, 12));
        let rows = usize::from(unsigned(data, 14));
        let stop = 24 + cols * rows * 2;
        assert_eq!(data.len(), stop + 28 * signed(data, 20) as usize);
        let mut cells: HashMap<_, Vec<_>> = HashMap::new();
        for row in data[stop..].chunks_exact(28) {
            let x = f64::from(signed(row, 0));
            let z = f64::from(signed(row, 4));
            let hx = f64::from(unsigned(row, 8));
            let hz = f64::from(unsigned(row, 10));
            let yaw = f64::from(f32::from_le_bytes(row[12..16].try_into().unwrap()));
            let (sin, cos) = yaw.sin_cos();
            let solid = Solid {
                x,
                z,
                hx,
                hz,
                sin,
                cos,
                low: signed(row, 16),
                high: signed(row, 20),
                slab: row[24] != 0,
            };
            let extent = hx.hypot(hz).ceil() + RADIUS + 50.0;
            for i in cell(x - extent)..=cell(x + extent) {
                for j in cell(z - extent)..=cell(z + extent) {
                    cells.entry((i, j)).or_default().push(solid);
                }
            }
        }
        Self {
            x: signed(data, 4),
            z: signed(data, 8),
            cols,
            rows,
            step: i32::from(unsigned(data, 16)),
            sea: i32::from(unsigned(data, 18) as i16),
            samples: data[24..stop]
                .chunks_exact(2)
                .map(|h| i16::from_le_bytes(h.try_into().unwrap()))
                .collect(),
            cells,
        }
    }

    fn contains(&self, x: f64, z: f64) -> bool {
        let u = x - f64::from(self.x);
        let v = z - f64::from(self.z);
        u >= 0.0
            && v >= 0.0
            && u < f64::from((self.cols as i32 - 1) * self.step)
            && v < f64::from((self.rows as i32 - 1) * self.step)
    }

    fn terrain(&self, x: f64, z: f64) -> i32 {
        let u = (x - f64::from(self.x)) / f64::from(self.step);
        let v = (z - f64::from(self.z)) / f64::from(self.step);
        let i = u as usize;
        let j = v as usize;
        let a = u - i as f64;
        let b = v - j as f64;
        let k = j * self.cols + i;
        let h = |index| f64::from(self.samples[index]);
        ((h(k) * (1.0 - a) + h(k + 1) * a) * (1.0 - b)
            + (h(k + self.cols) * (1.0 - a) + h(k + self.cols + 1) * a) * b
            + 0.5)
            .floor() as i32
    }

    fn surface(&self, x: f64, z: f64, y: i32) -> i32 {
        let mut floor = self.terrain(x, z).max(self.sea);
        if let Some(solids) = self.cells.get(&(cell(x), cell(z))) {
            for s in solids {
                if s.slab && s.high <= y + 15 && s.high > floor && s.inside(x, z, 0.0) {
                    floor = s.high;
                }
            }
        }
        floor
    }

    fn clear(&self, x: f64, z: f64, y: f64) -> bool {
        self.cells.get(&(cell(x), cell(z))).is_none_or(|solids| {
            !solids.iter().any(|s| {
                y < f64::from(s.high) && y + HEIGHT > f64::from(s.low) && s.inside(x, z, RADIUS)
            })
        })
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct Input {
    pub turn: i8,
    pub throttle: i8,
    pub rise: i8,
    pub flags: u8,
    pub yaw: i16,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct State {
    pub mode: u8,
    y: i32,
    heading: i16,
    course: i16,
    bank: i16,
    speed: i16,
    vy: i16,
    gust: u16,
}

impl State {
    pub(crate) fn pack(self, id: i32, out: &mut Vec<u8>) {
        out.extend(id.to_le_bytes());
        out.push(self.mode);
        out.extend(self.y.to_le_bytes());
        out.extend(self.heading.to_le_bytes());
        out.extend(self.course.to_le_bytes());
        out.extend(self.bank.to_le_bytes());
        out.extend(self.speed.to_le_bytes());
        out.extend(self.vy.to_le_bytes());
        out.extend(self.gust.to_le_bytes());
    }
}

fn damp(x: f64, y: f64, k: f64) -> f64 {
    x + (y - x) * (1.0 - (-k * STEP).exp())
}

fn smooth(lo: f64, hi: f64, x: f64) -> f64 {
    let t = ((x - lo) / (hi - lo)).clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}

fn wrap(x: f64) -> f64 {
    use std::f64::consts::{PI, TAU};
    if x > PI {
        x - TAU
    } else if x < -PI {
        x + TAU
    } else {
        x
    }
}

pub(crate) fn advance(
    pos: &mut (i32, i32),
    state: &mut Option<State>,
    space: &Space,
    input: Input,
    carry: i16,
) {
    let x = f64::from(pos.0);
    let z = f64::from(pos.1);
    if state.is_none_or(|f| f.mode == 0) {
        if input.flags & TAKEOFF == 0 || !space.contains(x, z) {
            return;
        }
        let y = state.map_or_else(|| space.terrain(x, z), |f| f.y) + CLEARANCE;
        if y < space.sea || !space.clear(x, z, f64::from(y)) {
            return;
        }
        let heading = (wrap(f64::from(input.yaw) / 10000.0) * 10000.0).round() as i16;
        *state = Some(State {
            mode: 1,
            y,
            heading,
            course: heading,
            bank: 0,
            speed: carry,
            vy: 350,
            gust: 0,
        });
    }
    let f = state.as_mut().unwrap();
    if input.flags & LAND != 0 && f.mode == 1 && f.speed <= 440 {
        let floor = space.surface(x, z, f.y);
        if floor > space.sea && f.y - floor <= 140 && space.clear(x, z, f64::from(floor)) {
            f.mode = 2;
        }
    }
    let axis = |n| (f64::from(n) / 127.0).clamp(-1.0, 1.0);
    for _ in 0..2 {
        if f.mode == 0 {
            break;
        }
        fly(
            pos,
            f,
            space,
            axis(input.turn),
            axis(input.throttle),
            axis(input.rise),
            input.flags & BOOST != 0,
        );
    }
}

fn fly(
    pos: &mut (i32, i32),
    f: &mut State,
    space: &Space,
    mut turn: f64,
    mut throttle: f64,
    mut rise: f64,
    mut boost: bool,
) {
    let (x, z) = (f64::from(pos.0), f64::from(pos.1));
    let floor = space.surface(x, z, f.y);
    if f.mode == 2 && (rise > 0.2 || throttle > 0.25) {
        f.mode = 1;
    }
    if f.mode == 2 {
        turn = 0.0;
        throttle = -1.0;
        rise = -0.35;
        boost = false;
    }
    let gust = damp(
        f64::from(f.gust) / 1000.0,
        if boost && throttle > 0.0 { 1.0 } else { 0.0 },
        if boost { 4.2 } else { 2.4 },
    );
    let mut speed = f64::from(f.speed) / 100.0;
    if throttle > 0.0 {
        let target = 15.0 * throttle + 11.0 * gust;
        let exchange = -7.5 * (f64::from(f.vy) / 100.0) / speed.max(8.0);
        let drag = if speed > target {
            0.84
        } else {
            1.25 + 0.92 * gust
        };
        speed = (damp(speed, target, drag) + exchange * STEP).clamp(0.0, 29.0);
    } else {
        let decel = if throttle < 0.0 {
            5.5 - 14.5 * throttle
        } else {
            5.5
        };
        speed = (speed - decel * STEP).max(0.0);
    }
    let moving = smooth(2.0, 15.0, speed);
    let fast = smooth(15.0, 26.0, speed);
    let bank = damp(
        f64::from(f.bank) / 10000.0,
        turn * moving * (0.65 + 0.28 * fast),
        5.6,
    );
    let yaw_rate = -((1.0 - moving) * turn * 1.65 + moving * bank.tan() * 21.0 / speed.max(11.7));
    let heading = wrap(f64::from(f.heading) / 10000.0 + yaw_rate * STEP);
    let old_course = f64::from(f.course) / 10000.0;
    let course =
        wrap(old_course + wrap(heading - old_course) * (1.0 - (-(10.0 - 6.5 * fast) * STEP).exp()));
    let (dx, dz) = course.sin_cos();
    let mut target_vy = rise * 9.0;
    let (fx, fz) = (x + dx * speed * 22.0, z + dz * speed * 22.0);
    if speed > 8.0 && space.contains(fx, fz) {
        let gap = f.y - space.surface(fx, fz, f.y) - CLEARANCE;
        if target_vy < 0.0 || gap < 0 {
            target_vy = target_vy.max((-f64::from(gap) / 22.0 - 1.0).clamp(-22.0, 7.0));
        }
    }
    if f.mode == 1 && f.y > CEILING - 400 {
        target_vy = target_vy.min(f64::from(CEILING - f.y) * 0.015);
    }
    let mut vy = damp(f64::from(f.vy) / 100.0, target_vy, 4.5);
    let mut nx = x + (dx * speed * 100.0 * STEP).round();
    let mut nz = z + (dz * speed * 100.0 * STEP).round();
    let mut ny = (f.y + (vy * 100.0 * STEP).round() as i32).min(CEILING);
    let clearance = if f.mode == 2 { 0 } else { CLEARANCE };
    let target = floor + clearance;
    let mut blocked = true;
    if space.contains(nx, nz) {
        let minimum = space.surface(nx, nz, f.y) + clearance;
        let lifted = ny.max(minimum);
        if minimum <= ny + 30
            && space.clear(
                (x + nx) * 0.5,
                (z + nz) * 0.5,
                f64::from(f.y + lifted) * 0.5,
            )
            && space.clear(nx, nz, f64::from(lifted))
        {
            blocked = false;
            if ny < minimum {
                ny = minimum;
                vy = vy.max(0.0);
            }
        }
    }
    if blocked {
        nx = x;
        nz = z;
        speed *= 0.76;
    }
    if nx == x && nz == z && ny < target {
        ny = target;
        vy = vy.max(0.0);
    }
    if !space.clear(nx, nz, f64::from(ny)) {
        ny = f.y;
        vy = 0.0;
    }
    *pos = (nx as i32, nz as i32);
    f.y = ny;
    f.heading = (heading * 10000.0).round() as i16;
    f.course = (course * 10000.0).round() as i16;
    f.bank = (bank * 10000.0).round() as i16;
    f.speed = (speed * 100.0).round() as i16;
    f.vy = (vy * 100.0).round() as i16;
    f.gust = (gust * 1000.0).round() as u16;
    if f.mode == 2 && ny <= space.surface(nx, nz, ny) + 2 {
        f.mode = 0;
        f.speed = 0;
        f.vy = 0;
        f.gust = 0;
        f.bank = 0;
    }
}

#[cfg(test)]
mod tests {
    use super::{advance, Input, Space, BOOST, LAND, TAKEOFF};

    #[test]
    fn matches_the_web_replay_from_meadow_takeoff_to_landing() {
        let space = Space::load();
        let mut pos = (-23700, 31400);
        let mut state = None;
        let stages = [
            (
                1,
                0,
                0,
                0,
                TAKEOFF,
                14000,
                [-23700, 31400, 2042, 14000, 14000, 0, 0, 1],
            ),
            (
                45,
                0,
                127,
                127,
                BOOST,
                0,
                [-21574, 31762, 3270, 14000, 14000, 0, 2275, 1],
            ),
            (
                60,
                -60,
                127,
                0,
                BOOST,
                0,
                [-16673, 31349, 3457, 21046, 19991, -4387, 2578, 1],
            ),
            (
                140,
                0,
                -127,
                -127,
                0,
                0,
                [-15262, 30484, 1252, 21772, 21769, -5, 0, 1],
            ),
            (
                45,
                0,
                0,
                0,
                LAND,
                0,
                [-15262, 30484, 1211, 21772, 21769, 0, 0, 0],
            ),
        ];
        for (ticks, turn, throttle, rise, flags, yaw, expected) in stages {
            for _ in 0..ticks {
                advance(
                    &mut pos,
                    &mut state,
                    &space,
                    Input {
                        turn,
                        throttle,
                        rise,
                        flags,
                        yaw,
                    },
                    0,
                );
            }
            let f = state.unwrap();
            assert_eq!(
                [
                    pos.0,
                    pos.1,
                    f.y,
                    i32::from(f.heading),
                    i32::from(f.course),
                    i32::from(f.bank),
                    i32::from(f.speed),
                    i32::from(f.mode)
                ],
                expected
            );
        }
    }
}
