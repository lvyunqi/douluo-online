//! One fixed-tick simulation shared by the native authority and browser training mode.
use std::cell::RefCell;
include!(concat!(env!("OUT_DIR"), "/field.rs"));

pub const SLOTS: usize = 16;
pub const HZ: u32 = 30;
pub const MAX_PACKET: usize = 6 + SLOTS * 12;
pub const INPUT_BYTES: usize = 4;
const SUB: i32 = 64;
const HIT_REACH: i32 = 39;
const HP: u8 = 5;

#[derive(Clone, Copy, Default)]
pub struct Input {
    x: i8,
    y: i8,
    buttons: u8,
}

impl Input {
    pub fn decode(data: &[u8]) -> Option<Self> {
        if data.len() != INPUT_BYTES || data[0] != 1 || data[3] > 31 {
            return None;
        }
        Some(Self {
            x: data[1] as i8,
            y: data[2] as i8,
            buttons: data[3],
        })
    }
}

#[derive(Clone, Copy, Default)]
struct Player {
    active: bool,
    map: u8,
    x: i32,
    y: i32,
    face: i8,
    hp: u8,
    phase: u8,
    cooldown: u8,
    swing: u8,
    damage: u8,
    jump_ticks: u8,
    male: bool,
    input: Input,
    stale: u8,
    down: u16,
}

impl Player {
    fn warp(&mut self, map: u8) {
        self.map = map;
        let (x, y) = SPAWN[map as usize];
        self.x = i32::from(x) * SUB;
        self.y = i32::from(y) * SUB;
        self.input = Input::default();
        self.jump_ticks = 0;
    }

    fn near(&self, point: (i16, i16), reach: i32) -> bool {
        let dx = self.x / SUB - i32::from(point.0);
        let dy = self.y / SUB - i32::from(point.1);
        dx * dx + dy * dy <= reach * reach
    }
}

fn clear(map: u8, x: i32, y: i32) -> bool {
    let wx = x / SUB;
    let wy = y / SUB;
    wx >= 8
        && wx < i32::from(WIDTH) - 8
        && wy >= 8
        && wy < i32::from(HEIGHT) - 8
        && BLOCKS[map as usize].iter().all(|&(cx, cy, rx, ry)| {
            (wx - i32::from(cx)).abs() > i32::from(rx) + 4
                || (wy - i32::from(cy)).abs() > i32::from(ry) + 3
        })
        && {
            let row = map as usize * TREE_ROWS + wy as usize / TREE_CELL;
            let cell = row * TREE_COLS + wx as usize / TREE_CELL;
            let span = usize::from(TREE_OFFSETS[cell])..usize::from(TREE_OFFSETS[cell + 1]);
            TREE_CIRCLES[span].iter().all(|&(cx, cy, radius)| {
                let dx = x - i32::from(cx) * SUB;
                let dy = y - i32::from(cy) * SUB;
                dx * dx + dy * dy > (i32::from(radius) * SUB).pow(2)
            })
        }
}

fn movement(map: u8, mut px: i32, mut py: i32, axis_x: i8, axis_y: i8) -> (i32, i32) {
    let x = f32::from(axis_x);
    let y = f32::from(axis_y);
    let scale = (84.0 * SUB as f32 / HZ as f32) / x.hypot(y).max(127.0);
    let nx = px + (x * scale).round() as i32;
    let ny = py + (y * scale).round() as i32;
    if clear(map, nx, py) {
        px = nx;
    }
    if clear(map, px, ny) {
        py = ny;
    }
    (px, py)
}

pub struct Field {
    players: [Player; SLOTS],
    beast_hp: u8,
    windup: u8,
    next_attack: u8,
    respawn: u16,
    tagged: u16,
}

impl Default for Field {
    fn default() -> Self {
        Self {
            players: [Player::default(); SLOTS],
            beast_hp: HP,
            windup: 0,
            next_attack: 30,
            respawn: 0,
            tagged: 0,
        }
    }
}

impl Field {
    pub fn join(&mut self) -> Option<usize> {
        let id = self.players.iter().position(|p| !p.active)?;
        let mut player = Player {
            active: true,
            hp: HP,
            face: 1,
            ..Player::default()
        };
        player.warp(0);
        self.players[id] = player;
        Some(id)
    }

    pub fn map(&self, id: usize) -> u8 {
        self.players[id].map
    }

    pub fn subpixels(&self, id: usize) -> u8 {
        let p = &self.players[id];
        ((p.x & 3) | ((p.y & 3) << 2)) as u8
    }

    pub fn leave(&mut self, id: usize) {
        self.players[id] = Player::default();
        self.tagged &= !(1 << id);
    }

    pub fn input(&mut self, id: usize, input: Input) {
        let p = &mut self.players[id];
        p.input = Input {
            buttons: input.buttons | p.input.buttons,
            ..input
        };
        p.stale = 0;
    }

    pub fn step(&mut self) {
        for (id, p) in self.players.iter_mut().enumerate() {
            if !p.active {
                continue;
            }
            if p.down > 0 {
                p.down -= 1;
                p.input = Input::default();
                if p.down == 0 {
                    p.hp = HP;
                    p.warp(0);
                }
                continue;
            }
            p.stale = p.stale.saturating_add(1);
            if p.stale > 12 {
                p.input = Input::default();
            }
            (p.x, p.y) = movement(p.map, p.x, p.y, p.input.x, p.input.y);
            if p.input.x != 0 {
                p.face = if p.input.x > 0 { 1 } else { -1 };
            }
            let buttons = std::mem::take(&mut p.input.buttons);
            p.jump_ticks = p.jump_ticks.saturating_sub(1);
            if buttons & 4 != 0 && p.jump_ticks == 0 {
                p.jump_ticks = 21;
            }
            if buttons & 24 != 0 {
                p.male = buttons & 16 != 0;
            }
            p.cooldown = p.cooldown.saturating_sub(1);
            if buttons & 2 != 0 {
                if p.map == 0 && p.near(GUIDE, 34) && p.phase == 0 {
                    p.phase = 1;
                } else if p.map == 1 && p.phase == 2 && p.near(BEAST, 38) {
                    p.phase = 3;
                } else if p.near(GATE[p.map as usize], 27) {
                    p.warp(1 - p.map);
                }
                continue;
            }
            if buttons & 1 != 0 && p.map == 1 && p.cooldown == 0 {
                p.swing = p.swing.wrapping_add(1);
                p.cooldown = 9;
                if self.beast_hp > 0 && p.near(BEAST, HIT_REACH) {
                    p.face = if i32::from(BEAST.0) * SUB >= p.x {
                        1
                    } else {
                        -1
                    };
                    self.beast_hp -= 1;
                    self.tagged |= 1 << id;
                    if self.beast_hp == 0 {
                        self.respawn = 300;
                        self.windup = 0;
                    }
                }
            }
        }
        if self.beast_hp == 0 {
            for (i, p) in self.players.iter_mut().enumerate() {
                if self.tagged & (1 << i) != 0 && p.active && p.map == 1 && p.phase == 1 && p.hp > 0
                {
                    p.phase = 2;
                }
            }
            self.tagged = 0;
            self.respawn = self.respawn.saturating_sub(1);
            if self.respawn == 0 {
                self.beast_hp = HP;
                self.next_attack = 40;
            }
        } else if self.windup > 0 {
            self.windup -= 1;
            if self.windup == 0 {
                for p in &mut self.players {
                    if p.active && p.map == 1 && p.hp > 0 && p.near(BEAST, 48) {
                        p.hp -= 1;
                        p.damage = p.damage.wrapping_add(1);
                        if p.hp == 0 {
                            p.down = 60 * HZ as u16;
                            p.jump_ticks = 0;
                        }
                    }
                }
                self.next_attack = 36;
            }
        } else {
            self.next_attack = self.next_attack.saturating_sub(1);
            if self.next_attack == 0
                && self
                    .players
                    .iter()
                    .any(|p| p.active && p.map == 1 && p.hp > 0 && p.near(BEAST, 48))
            {
                self.windup = 18;
            }
        }
    }

    /// Only actors in the recipient's bounded map are visible. At most 198 bytes.
    pub fn snapshot(&self, id: usize, out: &mut [u8; MAX_PACKET]) -> usize {
        let map = self.players[id].map;
        out[..6].copy_from_slice(&[
            1,
            id as u8,
            map,
            0,
            if map == 1 { self.beast_hp } else { 0 },
            if map == 1 { self.windup } else { 0 },
        ]);
        let mut at = 6;
        for (i, p) in self.players.iter().enumerate() {
            if !p.active || p.map != map {
                continue;
            }
            let x = (p.x / (SUB / 16)) as u16;
            let y = (p.y / (SUB / 16)) as u16;
            out[at..at + 12].copy_from_slice(&[
                i as u8,
                x as u8,
                (x >> 8) as u8,
                y as u8,
                (y >> 8) as u8,
                p.hp,
                p.phase,
                p.face as u8,
                p.swing,
                p.damage,
                p.cooldown | (p.jump_ticks.div_ceil(3) << 4) | (u8::from(p.male) << 7),
                p.down.div_ceil(HZ as u16) as u8,
            ]);
            at += 12;
            out[3] += 1;
        }
        at
    }
}

#[no_mangle]
pub extern "C" fn field_move(map: u8, x: u16, y: u16, axis_x: i8, axis_y: i8) -> u32 {
    let (x, y) = movement(map, i32::from(x), i32::from(y), axis_x, axis_y);
    x as u32 | ((y as u32) << 16)
}

// Browser adapter deliberately exposes only one local training slot.
struct Training {
    world: Field,
    bytes: [u8; MAX_PACKET],
}
thread_local! {
    static TRAINING: RefCell<Training> = RefCell::new(Training {world: Field::default(),bytes:[0;MAX_PACKET]});
}
#[no_mangle]
pub extern "C" fn field_init() {
    TRAINING.with_borrow_mut(|t| {
        t.world = Field::default();
        t.world.join();
    });
}
#[no_mangle]
pub extern "C" fn field_input(x: i32, y: i32, buttons: u32) {
    TRAINING.with_borrow_mut(|t| {
        t.world.input(
            0,
            Input {
                x: x.clamp(-127, 127) as i8,
                y: y.clamp(-127, 127) as i8,
                buttons: (buttons & 31) as u8,
            },
        )
    });
}
#[no_mangle]
pub extern "C" fn field_tick() {
    TRAINING.with_borrow_mut(|t| t.world.step());
}

/// Edit the in-browser training world. A negative field is left untouched.
#[no_mangle]
pub extern "C" fn field_training_state(map: i32, phase: i32, hp: i32, beast_hp: i32) -> bool {
    if !(-1..=1).contains(&map)
        || !(-1..=3).contains(&phase)
        || !(-1..=i32::from(HP)).contains(&hp)
        || !(-1..=i32::from(HP)).contains(&beast_hp)
    {
        return false;
    }
    TRAINING.with_borrow_mut(|t| {
        let w = &mut t.world;
        let p = &mut w.players[0];
        if map >= 0 && p.map != map as u8 {
            p.warp(map as u8);
            w.tagged = 0;
        }
        if phase >= 0 {
            p.phase = phase as u8;
        }
        if hp >= 0 {
            p.hp = hp as u8;
            p.down = if hp == 0 { 60 * HZ as u16 } else { 0 };
            if hp == 0 {
                p.jump_ticks = 0;
            }
        }
        if beast_hp >= 0 {
            w.beast_hp = beast_hp as u8;
            w.windup = 0;
            w.tagged = 0;
            w.respawn = if beast_hp == 0 { 300 } else { 0 };
            w.next_attack = 36;
        }
    });
    true
}
#[no_mangle]
pub extern "C" fn field_snapshot() -> *const u8 {
    TRAINING.with_borrow_mut(|t| {
        t.world.snapshot(0, &mut t.bytes);
        t.bytes.as_ptr()
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn tree_shoulders_block_motion_but_leave_the_trail_open() {
        let mut x = 363 * SUB;
        let y = 246 * SUB;
        for _ in 0..30 {
            (x, _) = movement(0, x, y, 127, 0);
        }
        assert!((366 * SUB..370 * SUB).contains(&x));
        assert!(clear(0, 376 * SUB, 254 * SUB));
        assert!(!clear(0, 376 * SUB, 246 * SUB));
        for (map, (start, end)) in [(308, 434), (277, 354)].into_iter().enumerate() {
            for x in start..=end {
                assert!(clear(map as u8, x * SUB, 208 * SUB));
            }
        }
    }
    #[test]
    fn trial_uses_authoritative_ranges_and_map_visibility() {
        let mut world = Field::default();
        let a = world.join().unwrap();
        let b = world.join().unwrap();
        let press = |w: &mut Field, buttons: u8| {
            w.input(
                a,
                Input {
                    buttons,
                    ..Input::default()
                },
            );
            w.step();
        };
        press(&mut world, 3);
        assert_eq!(world.players[a].phase, 1);
        press(&mut world, 1);
        assert_eq!(world.players[a].swing, 0);
        world.players[a].x = i32::from(GATE[0].0) * SUB;
        world.players[a].y = i32::from(GATE[0].1) * SUB;
        press(&mut world, 2);
        let mut bytes = [0; MAX_PACKET];
        assert_eq!(world.snapshot(b, &mut bytes), 18);
        press(&mut world, 1);
        assert_eq!(world.beast_hp, HP);
        world.players[a].x = i32::from(BEAST.0) * SUB;
        for _ in 0..HP {
            for _ in 0..9 {
                world.step();
            }
            press(&mut world, 1);
        }
        assert_eq!(world.players[a].phase, 2);
        press(&mut world, 2);
        assert_eq!(world.players[a].phase, 3);
        assert_eq!(world.players[b].phase, 0);
    }
    #[test]
    fn stale_input_stops_and_blocked_axis_cannot_cross_prop() {
        let mut w = Field::default();
        let id = w.join().unwrap();
        w.input(
            id,
            Input {
                x: 127,
                ..Input::default()
            },
        );
        for _ in 0..13 {
            w.step();
        }
        let x = w.players[id].x;
        w.step();
        assert_eq!(w.players[id].x, x);
        let (cx, cy, rx, _) = BLOCKS[0][0];
        w.players[id].x = i32::from(cx - rx - 6) * SUB;
        w.players[id].y = i32::from(cy) * SUB;
        for _ in 0..40 {
            w.input(
                id,
                Input {
                    x: 127,
                    ..Input::default()
                },
            );
            w.step();
        }
        assert!(w.players[id].x / SUB < i32::from(cx - rx));
    }
}
