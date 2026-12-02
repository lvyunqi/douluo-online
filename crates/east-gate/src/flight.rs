use std::collections::HashMap;

use crate::navigation::{X, Z};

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

struct Layer {
    x: i32,
    z: i32,
    cols: usize,
    rows: usize,
    step: i32,
    unit: i32,
    fade: i32,
    samples: Vec<i16>,
}

impl Layer {
    fn height(&self, u: f64, v: f64) -> f64 {
        let a = u / f64::from(self.step);
        let b = v / f64::from(self.step);
        let i = (a as usize).min(self.cols - 2);
        let j = (b as usize).min(self.rows - 2);
        let (s, t) = (a - i as f64, b - j as f64);
        let k = j * self.cols + i;
        let h = |index| f64::from(self.samples[index]);
        f64::from(self.unit)
            * ((h(k) * (1.0 - s) + h(k + 1) * s) * (1.0 - t)
                + (h(k + self.cols) * (1.0 - s) + h(k + self.cols + 1) * s) * t)
    }
}

pub(crate) struct Space {
    sea: i32,
    layers: Vec<Layer>,
    cells: HashMap<(i32, i32), Vec<Solid>>,
    slabs: HashMap<(i32, i32), Vec<Solid>>,
}

fn signed(data: &[u8], at: usize) -> i32 {
    i32::from_le_bytes(data[at..at + 4].try_into().unwrap())
}

fn unsigned(data: &[u8], at: usize) -> u16 {
    u16::from_le_bytes(data[at..at + 2].try_into().unwrap())
}

fn decode_heights(bytes: &[u8], cols: usize, rows: usize) -> Vec<i16> {
    let length = cols * rows;
    let mut heights = vec![0_i16; length];
    for j in 0..rows {
        let (mut left, mut corner) = (0, 0);
        for i in 0..cols {
            let k = j * cols + i;
            let above = if j > 0 { heights[k - cols] } else { 0 };
            let delta = i16::from_le_bytes([bytes[k], bytes[k + length]]);
            heights[k] = delta
                .wrapping_add(left)
                .wrapping_add(above)
                .wrapping_sub(corner);
            left = heights[k];
            corner = above;
        }
    }
    heights
}

fn cell(x: f64) -> i32 {
    (x / f64::from(BUCKET)).floor() as i32
}

impl Space {
    pub(crate) fn load() -> Self {
        let data = include_bytes!("../map/flight.bin");
        assert_eq!(&data[..4], b"DLF2");
        let mut stop = 12;
        let layers = (0..unsigned(data, 4))
            .map(|_| {
                let at = stop;
                let cols = usize::from(unsigned(data, at + 8));
                let rows = usize::from(unsigned(data, at + 10));
                stop += 20 + cols * rows * 2;
                Layer {
                    x: signed(data, at),
                    z: signed(data, at + 4),
                    cols,
                    rows,
                    step: i32::from(unsigned(data, at + 12)),
                    unit: i32::from(unsigned(data, at + 14)),
                    fade: i32::from(unsigned(data, at + 16)),
                    samples: decode_heights(&data[at + 20..stop], cols, rows),
                }
            })
            .collect();
        assert_eq!(data.len(), stop + 28 * signed(data, 8) as usize);
        let mut cells: HashMap<_, Vec<_>> = HashMap::new();
        let mut slabs: HashMap<_, Vec<_>> = HashMap::new();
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
            };
            let (ex, ez) = if hz == 0.0 {
                (hx, hx)
            } else {
                (
                    hx * cos.abs() + hz * sin.abs(),
                    hx * sin.abs() + hz * cos.abs(),
                )
            };
            let ex = (ex + RADIUS).ceil();
            let ez = (ez + RADIUS).ceil();
            let slab = row[24] != 0;
            for i in cell(x - ex)..=cell(x + ex) {
                for j in cell(z - ez)..=cell(z + ez) {
                    cells.entry((i, j)).or_default().push(solid);
                    if slab {
                        slabs.entry((i, j)).or_default().push(solid);
                    }
                }
            }
        }
        Self {
            sea: i32::from(unsigned(data, 6) as i16),
            layers,
            cells,
            slabs,
        }
    }

    fn contains(&self, x: f64, z: f64) -> bool {
        (f64::from(X.0)..=f64::from(X.1)).contains(&x)
            && (f64::from(Z.0)..=f64::from(Z.1)).contains(&z)
    }

    fn terrain(&self, x: f64, z: f64) -> i32 {
        let mut height = f64::from(self.sea);
        for layer in &self.layers {
            let u = x - f64::from(layer.x);
            let v = z - f64::from(layer.z);
            let width = f64::from((layer.cols as i32 - 1) * layer.step);
            let depth = f64::from((layer.rows as i32 - 1) * layer.step);
            let edge = u.min(v).min(width - u).min(depth - v);
            if edge < 0.0 || (edge == 0.0 && layer.fade > 0) {
                continue;
            }
            let sample = layer.height(u, v);
            if edge >= f64::from(layer.fade) {
                height = sample;
            } else {
                let t = edge / f64::from(layer.fade);
                height += (sample - height) * t * t * (3.0 - 2.0 * t);
            }
        }
        (height + 0.5).floor() as i32
    }

    fn launch(&self, x: f64, z: f64) -> i32 {
        let ground = self.terrain(x, z);
        let floor = self.surface_with_terrain(x, z, (ground + 55).max(self.sea + 250), ground);
        if floor > self.sea {
            floor
        } else {
            ground
        }
    }

    fn surface(&self, x: f64, z: f64, y: i32) -> i32 {
        self.surface_with_terrain(x, z, y, self.terrain(x, z))
    }

    fn surface_with_terrain(&self, x: f64, z: f64, y: i32, ground: i32) -> i32 {
        let mut floor = ground.max(self.sea);
        if let Some(solids) = self.slabs.get(&(cell(x), cell(z))) {
            for s in solids {
                if s.high <= y + 15 && s.high > floor && s.inside(x, z, 0.0) {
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
        let y = state.map_or_else(|| space.launch(x, z), |f| f.y) + CLEARANCE;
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
    let ceiling = CEILING.max(floor + CEILING);
    if f.mode == 1 && f.y > ceiling - 400 {
        target_vy = target_vy.min(f64::from((ceiling - f.y).max(0)) * 0.015);
    }
    let mut vy = damp(f64::from(f.vy) / 100.0, target_vy, 4.5);
    let mut nx = x + (dx * speed * 100.0 * STEP).round();
    let mut nz = z + (dz * speed * 100.0 * STEP).round();
    let mut ny = (f.y + (vy * 100.0 * STEP).round() as i32).min(f.y.max(ceiling));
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

    #[test]
    fn flies_past_the_old_border_and_lands_in_the_highlands() {
        let space = Space::load();
        let replay =
            |pos: &mut (i32, i32), state: &mut Option<_>, ticks, throttle, rise, flags, yaw| {
                for _ in 0..ticks {
                    advance(
                        pos,
                        state,
                        &space,
                        Input {
                            turn: 0,
                            throttle,
                            rise,
                            flags,
                            yaw,
                        },
                        0,
                    );
                }
            };
        let mut border = (-23700, -15000);
        let mut state = None;
        replay(&mut border, &mut state, 1, 0, 0, TAKEOFF, 31415);
        replay(&mut border, &mut state, 120, 127, 127, BOOST, 0);
        let airborne = state.unwrap();
        assert_eq!(
            (border, airborne.y, airborne.mode),
            ((-23700, -23233), 5050, 1)
        );

        let mut high = (3262500, 18495000);
        let mut state = None;
        replay(&mut high, &mut state, 1, 0, 0, TAKEOFF, 0);
        replay(&mut high, &mut state, 180, 0, 127, 0, 0);
        assert_eq!(state.unwrap().y, 92510);
        replay(&mut high, &mut state, 200, 0, -127, 0, 0);
        replay(&mut high, &mut state, 40, 0, 0, LAND, 0);
        let landed = state.unwrap();
        assert_eq!((landed.y, landed.mode), (87181, 0));
    }
}
