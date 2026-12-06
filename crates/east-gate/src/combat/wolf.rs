use super::{
    distance_sq, profile,
    soul_beast::{self, Attributes, GALE_WOLF_BASE},
    within, Fighter, Point,
};
use crate::navigation::Navigation;

pub(super) const CENTER: Point = (77_600, 38_400);
pub(super) const RADIUS: i32 = 2_360;
const RESPAWN: u64 = 450;
const AGGRO: i32 = 1_250;
const LEASH: i32 = 1_950;
const BLADE_FLIGHT: u64 = 10;

pub(super) fn contains(point: Point) -> bool {
    within(point, CENTER, RADIUS)
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
#[repr(u8)]
enum Skill {
    Sprint = 1,
    Rend,
    Dash,
    Pounce,
    Blade,
    Return,
    Roar,
    Guard,
    Hunt,
    Cyclone,
}

use Skill::{Blade, Cyclone, Dash, Guard, Hunt, Pounce, Rend, Return, Roar, Sprint};

const SKILLS: [Skill; 10] = [
    Sprint, Rend, Dash, Pounce, Blade, Return, Roar, Guard, Hunt, Cyclone,
];

#[derive(Clone, Copy, PartialEq, Eq)]
#[repr(u8)]
enum Motion {
    Bite = 1,
    SideBite,
    Claw,
    Pounce,
    Shoulder,
    TurnBite,
    Alert,
}

#[derive(Clone, Copy)]
struct Spec {
    impact: u64,
    duration: u64,
    cooldown: u64,
    reach: i32,
    width: i32,
    power: i64,
}

impl Skill {
    fn motion(self) -> Motion {
        match self {
            Sprint | Dash => Motion::Shoulder,
            Rend => Motion::Claw,
            Pounce => Motion::Pounce,
            Blade | Return => Motion::SideBite,
            Roar => Motion::Bite,
            Guard | Hunt => Motion::Alert,
            Cyclone => Motion::TurnBite,
        }
    }

    fn spec(self) -> Spec {
        let (impact, duration, cooldown, reach, width, power) = match self {
            Sprint => (15, 31, 142, 470, 0, 0),
            Rend => (16, 33, 57, 250, 112, 7_600),
            Dash => (24, 46, 168, 780, 90, 12_800),
            Pounce => (32, 61, 193, 730, 222, 14_500),
            Blade => (19, 31, 107, 5_000, 185, 9_800),
            Return => (25, 73, 230, 785, 80, 6_600),
            Roar => (27, 47, 195, 510, 120, 8_700),
            Guard => (21, 76, 286, 140, 0, 0),
            Hunt => (17, 33, 248, 1_100, 0, 0),
            Cyclone => (37, 102, 312, 390, 390, 6_800),
        };
        Spec {
            impact,
            duration,
            cooldown,
            reach,
            width,
            power,
        }
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
struct Action {
    skill: Skill,
    motion: Motion,
    start: u64,
    origin: Point,
    end: Point,
}

impl Action {
    fn elapsed(self, now: u64) -> u64 {
        now.saturating_sub(self.start)
    }

    fn blade_point(self, age: u64, flight: u64) -> Point {
        let t = age.min(flight) as f64 / flight as f64;
        let returning = self.skill == Return;
        let progress = if returning {
            1.0 - (2.0 * t - 1.0).abs()
        } else {
            t
        };
        let bend = if returning {
            (t * std::f64::consts::TAU).sin() * 0.23
        } else {
            0.0
        };
        let dx = f64::from(self.end.0 - self.origin.0);
        let dz = f64::from(self.end.1 - self.origin.1);
        (
            self.origin.0 + (dx * progress - dz * bend).round() as i32,
            self.origin.1 + (dz * progress + dx * bend).round() as i32,
        )
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub(crate) struct Frame {
    pub(super) position: Point,
    yaw: i16,
    moving: bool,
    action: Option<Action>,
    marked: i32,
    shield: u32,
}

impl Frame {
    pub(super) fn changed(self, previous: Self, motion_sample: bool) -> bool {
        self.action != previous.action
            || self.moving != previous.moving
            || self.marked != previous.marked
            || self.shield != previous.shield
            || (motion_sample && (self.position, self.yaw) != (previous.position, previous.yaw))
    }

    pub(super) fn pack(self, bytes: &mut [u8], now: u64) -> usize {
        bytes[..4].copy_from_slice(&self.position.0.to_le_bytes());
        bytes[4..8].copy_from_slice(&self.position.1.to_le_bytes());
        bytes[8..10].copy_from_slice(&self.yaw.to_le_bytes());
        bytes[10] = u8::from(self.moving);
        bytes[11..15].copy_from_slice(&self.marked.to_le_bytes());
        bytes[15] = (self.shield * 100 / SHIELD_HP) as u8;
        if let Some(action) = self.action {
            let spec = action.skill.spec();
            bytes[16] = action.skill as u8;
            bytes[17] = action.motion as u8;
            for (slot, ticks) in bytes[18..24].chunks_exact_mut(2).zip([
                action.elapsed(now),
                spec.impact,
                spec.duration,
            ]) {
                slot.copy_from_slice(&((ticks * 1000 / 30) as u16).to_le_bytes());
            }
            for (slot, coord) in bytes[24..32]
                .chunks_exact_mut(4)
                .zip([action.origin.0, action.origin.1])
            {
                slot.copy_from_slice(&coord.to_le_bytes());
            }
            bytes[32..34].copy_from_slice(&((action.end.0 - action.origin.0) as i16).to_le_bytes());
            bytes[34..36].copy_from_slice(&((action.end.1 - action.origin.1) as i16).to_le_bytes());
            bytes[36..38].copy_from_slice(&(spec.width as u16).to_le_bytes());
            bytes[38..42].copy_from_slice(&(action.start as u32).to_le_bytes());
            42
        } else {
            16
        }
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub(super) struct Snapshot {
    frame: Frame,
    attributes: Attributes,
}

impl Snapshot {
    pub(super) fn pack(self, bytes: &mut [u8], now: u64) -> usize {
        self.attributes.pack(bytes);
        Attributes::PACKED_SIZE + self.frame.pack(&mut bytes[Attributes::PACKED_SIZE..], now)
    }
}

#[derive(Clone, Copy)]
pub(crate) struct Target {
    pub(crate) id: i32,
    pub(crate) point: Point,
}

#[derive(Clone, Copy)]
pub(super) struct Strike {
    action: Action,
    attributes: Attributes,
    from: Point,
    to: Point,
    pulse: u8,
}

impl Strike {
    pub(super) fn apply(self, fighter: &mut Fighter, point: Point, now: u64, nav: &Navigation) {
        let Self {
            action,
            attributes,
            from,
            to,
            pulse,
        } = self;
        let spec = action.skill.spec();
        let inside = if action.skill == Roar {
            within(point, from, spec.reach) && facing(point, from, to, 0.5)
        } else {
            capsule(point, from, to, spec.width)
        };
        let bit = 1 << pulse;
        let bits = fighter
            .wolf_hit
            .filter(|(start, _)| *start == action.start)
            .map_or(0, |(_, bits)| bits);
        if inside && bits & bit == 0 && nav.clear_segment(from, point) {
            fighter.wolf_hit = Some((action.start, bits | bit));
            let element =
                (!matches!(action.skill, Rend | Pounce)).then_some(profile::Element::Wind);
            let mut power =
                spec.power * i64::from(attributes.attack) / i64::from(GALE_WOLF_BASE.attack);
            if element.is_some() {
                power = power * (10_000 + i64::from(attributes.wind_damage_bps)) / 10_000;
            }
            if critical(attributes, action, pulse) {
                power = power * i64::from(attributes.critical_damage_bps) / 10_000;
            }
            fighter.take_damage(power, 10_000, element, now);
            if action.skill == Roar {
                fighter.cast = None;
            }
        }
    }
}

const SHIELD_HP: u32 = 28_000;

pub(super) struct Wolf {
    pub(super) frame: Frame,
    pub(super) hp: u32,
    pub(super) attributes: Attributes,
    pub(super) respawn: u64,
    pub(super) hit: u16,
    target: Option<Target>,
    last_seen: u64,
    ready: u64,
    cooldowns: [u64; SKILLS.len()],
    last_skill: Option<Skill>,
    mark_ends: u64,
    sprint_ends: u64,
    last_hit: u64,
    blade_blocked: bool,
    last_terrain_impact: Option<u64>,
}

impl Default for Wolf {
    fn default() -> Self {
        Self::with_attributes(soul_beast::fresh(GALE_WOLF_BASE))
    }
}

impl Wolf {
    fn with_attributes(attributes: Attributes) -> Self {
        Self {
            frame: Frame {
                position: CENTER,
                yaw: -1571,
                moving: false,
                action: None,
                marked: 0,
                shield: 0,
            },
            hp: attributes.max_hp,
            attributes,
            respawn: 0,
            hit: 0,
            target: None,
            last_seen: 0,
            ready: 0,
            cooldowns: [0; SKILLS.len()],
            last_skill: None,
            mark_ends: 0,
            sprint_ends: 0,
            last_hit: 0,
            blade_blocked: false,
            last_terrain_impact: None,
        }
    }
}

fn towards(from: Point, to: Point, step: i32) -> Point {
    let dx = f64::from(to.0 - from.0);
    let dz = f64::from(to.1 - from.1);
    let factor = f64::from(step) / dx.hypot(dz).max(1.0);
    (
        from.0 + (dx * factor).round() as i32,
        from.1 + (dz * factor).round() as i32,
    )
}

fn point_on(from: Point, to: Point, t: f64) -> Point {
    (
        from.0 + (f64::from(to.0 - from.0) * t).round() as i32,
        from.1 + (f64::from(to.1 - from.1) * t).round() as i32,
    )
}

fn limited(origin: Point, end: Point, nav: &Navigation) -> Point {
    // Sample both the rim and obstacles, stopping at the last legal point.
    let steps = (end.0 - origin.0)
        .abs()
        .max((end.1 - origin.1).abs())
        .div_euclid(20)
        + 1;
    let mut last = origin;
    for i in 1..=steps {
        let point = point_on(origin, end, f64::from(i) / f64::from(steps));
        if !within(point, CENTER, LEASH) || !nav.clear_segment(last, point) {
            break;
        }
        last = point;
    }
    last
}

fn trace_projectile(origin: Point, end: Point, nav: &Navigation) -> Point {
    let steps = (end.0 - origin.0)
        .abs()
        .max((end.1 - origin.1).abs())
        .div_euclid(20)
        + 1;
    let mut last = origin;
    for i in 1..=steps {
        let point = point_on(origin, end, f64::from(i) / f64::from(steps));
        if !nav.clear_segment(last, point) {
            break;
        }
        last = point;
    }
    last
}

fn capsule(point: Point, from: Point, to: Point, width: i32) -> bool {
    let (dx, dz) = (f64::from(to.0 - from.0), f64::from(to.1 - from.1));
    let (px, pz) = (f64::from(point.0 - from.0), f64::from(point.1 - from.1));
    let t = ((px * dx + pz * dz) / (dx * dx + dz * dz).max(1.0)).clamp(0.0, 1.0);
    (px - dx * t).powi(2) + (pz - dz * t).powi(2) <= f64::from(width).powi(2)
}

fn facing(point: Point, origin: Point, aim: Point, cosine: f64) -> bool {
    let (dx, dz) = (f64::from(aim.0 - origin.0), f64::from(aim.1 - origin.1));
    let (px, pz) = (f64::from(point.0 - origin.0), f64::from(point.1 - origin.1));
    dx * px + dz * pz >= dx.hypot(dz) * px.hypot(pz) * cosine
}

fn critical(attributes: Attributes, action: Action, pulse: u8) -> bool {
    let seed = (attributes.id as u64)
        ^ ((attributes.id >> 64) as u64)
        ^ action.start.wrapping_mul(0x9e37_79b9_7f4a_7c15)
        ^ u64::from(pulse).wrapping_mul(0xbf58_476d_1ce4_e5b9);
    let roll = seed ^ (seed >> 30);
    let roll = roll.wrapping_mul(0xbf58_476d_1ce4_e5b9);
    let roll = roll ^ (roll >> 27);
    (roll.wrapping_mul(0x94d0_49bb_1331_11eb) ^ (roll >> 31)) % 10_000
        < u64::from(attributes.critical_rate_bps)
}

fn heading(origin: Point, point: Point, fallback: i16) -> i16 {
    if origin == point {
        return fallback;
    }
    (f64::from(point.1 - origin.1).atan2(f64::from(origin.0 - point.0)) * 1000.0).round() as i16
}

impl Wolf {
    pub(super) fn snapshot(&self) -> Snapshot {
        Snapshot {
            frame: self.frame,
            attributes: self.attributes,
        }
    }

    pub(super) fn terrain_impact(&mut self, now: u64) -> Option<(Point, Point, i16)> {
        let action = self.frame.action?;
        if action.skill != Blade
            || action.elapsed(now) != action.skill.spec().impact + BLADE_FLIGHT
            || self.last_terrain_impact == Some(action.start)
        {
            return None;
        }
        self.last_terrain_impact = Some(action.start);
        if action.origin == action.end {
            return None;
        }
        let dx = f64::from(action.end.0 - action.origin.0);
        let dz = f64::from(action.end.1 - action.origin.1);
        let yaw_millirad = (dz.atan2(dx) * 1000.0).round() as i16;
        Some((action.origin, action.end, yaw_millirad))
    }

    pub(super) fn warning(&self) -> u64 {
        self.frame
            .action
            .map_or(0, |action| action.start + action.skill.spec().impact)
    }

    fn reset(&mut self) {
        let attributes = self.attributes;
        let hit = self.hit;
        *self = Self::with_attributes(attributes);
        self.hit = hit;
    }

    pub(super) fn advance(
        &mut self,
        now: u64,
        targets: impl Iterator<Item = Target>,
        nav: &Navigation,
    ) {
        if self.respawn != 0 {
            if now >= self.respawn {
                self.reset();
            }
            return;
        }
        if now >= self.mark_ends {
            self.frame.marked = 0;
        }
        let previous = self.target;
        let position = self.frame.position;
        let mut crowd = 0;
        let target = targets
            .filter(|target| contains(target.point))
            .filter_map(|target| {
                let distance = distance_sq(position, target.point);
                crowd += u8::from(distance <= 450_i64.pow(2));
                let retained = previous.is_some_and(|current| current.id == target.id);
                if distance > i64::from(if retained { 2_100 } else { AGGRO }).pow(2) {
                    return None;
                }
                let priority = if target.id == self.frame.marked {
                    4
                } else if retained {
                    2
                } else {
                    1
                };
                Some((distance / priority, target))
            })
            .min_by_key(|(score, target)| (*score, target.id))
            .map(|(_, target)| target);
        self.target = target;
        self.frame.moving = false;
        if target.is_some() {
            self.last_seen = now;
        } else if now.saturating_sub(self.last_seen) > 90
            && position == CENTER
            && self.hp != self.attributes.max_hp
        {
            self.reset();
            return;
        }

        if let Some(action) = self.frame.action {
            let spec = action.skill.spec();
            let age = action.elapsed(now);
            if age < spec.duration {
                if matches!(action.skill, Sprint | Dash | Pounce) {
                    let windup = spec.impact
                        - match action.skill {
                            Pounce => 13,
                            Dash => 8,
                            _ => 11,
                        };
                    let t = age.saturating_sub(windup) as f64 / (spec.impact - windup) as f64;
                    self.frame.position = point_on(action.origin, action.end, t.min(1.0));
                }
                if age == spec.impact {
                    match action.skill {
                        Sprint => self.sprint_ends = now + 48,
                        Guard => self.frame.shield = SHIELD_HP,
                        Hunt => {
                            self.frame.marked = target.map_or(0, |target| target.id);
                            self.mark_ends = now + 120;
                        }
                        _ => {}
                    }
                }
                if matches!(action.skill, Blade | Return) {
                    let flight = if action.skill == Blade {
                        BLADE_FLIGHT
                    } else {
                        42
                    };
                    if (spec.impact..=spec.impact + flight).contains(&age) {
                        let age = age - spec.impact;
                        self.blade_blocked |= !nav.clear_segment(
                            action.blade_point(age.saturating_sub(1), flight),
                            action.blade_point(age, flight),
                        );
                    }
                }
                return;
            }
            self.frame.action = None;
            self.frame.shield = 0;
            self.ready = now
                + if matches!(action.skill, Cyclone | Pounce) {
                    10
                } else {
                    4
                };
        }

        let Some(target) = target else {
            let speed = i32::from(self.attributes.speed_cms);
            self.walk(CENTER, (speed + 29) / 30, nav);
            return;
        };
        self.frame.yaw = heading(position, target.point, self.frame.yaw);
        let distance = (distance_sq(position, target.point) as f64).sqrt() as i32;
        let retreating = previous.is_some_and(|old| {
            old.id == target.id
                && distance_sq(position, old.point) + i64::from(distance) * 18
                    < distance_sq(position, target.point)
        });
        if now >= self.ready && distance <= AGGRO && nav.clear_segment(position, target.point) {
            if let Some(skill) = self.choose(now, distance, crowd, retreating) {
                self.start(skill, target.point, now, nav);
                return;
            }
            self.ready = now + 6;
        }
        let too_close = distance < 145;
        if distance > 215 || too_close {
            let base_speed = (i32::from(self.attributes.speed_cms) + 29) / 30;
            let speed = if now < self.sprint_ends {
                base_speed * 17 / 10
            } else if self.frame.marked != 0 {
                base_speed * 13 / 10
            } else {
                base_speed
            };
            self.walk(target.point, if too_close { -speed } else { speed }, nav);
            if too_close {
                self.frame.yaw = heading(position, target.point, self.frame.yaw);
            }
        }
    }

    fn choose(&self, now: u64, distance: i32, crowd: u8, retreating: bool) -> Option<Skill> {
        let wounded = self.hp * 2 <= self.attributes.max_hp;
        SKILLS
            .into_iter()
            .filter_map(|skill| {
                let spec = skill.spec();
                if now < self.cooldowns[skill as usize - 1] {
                    return None;
                }
                let mut score = match skill {
                    Sprint if (380..=1_150).contains(&distance) => 44 + i32::from(retreating) * 18,
                    Rend if distance <= 244 => 56,
                    Dash if (320..=875).contains(&distance) => 55 + i32::from(retreating) * 17,
                    Pounce if (255..=735).contains(&distance) => 58,
                    Blade if (430..=5_000).contains(&distance) => 63,
                    Return if (270..=835).contains(&distance) => 57 + i32::from(retreating) * 8,
                    Roar if distance <= 485 => 49 + i32::from(crowd.saturating_sub(1)) * 10,
                    Guard
                        if distance < 440
                            && self.last_hit != 0
                            && now.saturating_sub(self.last_hit) < 65 =>
                    {
                        59 + i32::from(wounded) * 11
                    }
                    Hunt if (350..=1_100).contains(&distance) && self.frame.marked == 0 => 51,
                    Cyclone if distance <= 365 => {
                        53 + i32::from(wounded) * 18 + i32::from(crowd.saturating_sub(1)) * 12
                    }
                    _ => return None,
                };
                score += match (self.last_skill, skill) {
                    (Some(Hunt), Sprint | Dash)
                    | (Some(Sprint), Rend | Pounce)
                    | (Some(Dash | Pounce), Rend | Roar)
                    | (Some(Rend | Roar), Cyclone)
                    | (Some(Blade), Dash | Return)
                    | (Some(Return), Pounce) => 22,
                    (Some(last), next) if last == next => -40,
                    _ => 0,
                };
                // A ready skill earns a bounded preference as it waits for a valid opening.
                score +=
                    (now.saturating_sub(self.cooldowns[skill as usize - 1]) / 25).min(16) as i32;
                Some((score, spec.cooldown, skill))
            })
            .max_by_key(|(score, cooldown, _)| (*score, *cooldown))
            .map(|(_, _, skill)| skill)
    }

    fn start(&mut self, skill: Skill, target: Point, now: u64, nav: &Navigation) {
        let spec = skill.spec();
        let origin = self.frame.position;
        let aim = if origin == target {
            let yaw = f64::from(self.frame.yaw) / 1000.0;
            (
                origin.0 - (yaw.cos() * 100.0).round() as i32,
                origin.1 + (yaw.sin() * 100.0).round() as i32,
            )
        } else {
            target
        };
        let distance = (distance_sq(origin, aim) as f64).sqrt() as i32;
        let reach = match skill {
            Sprint => (distance - 165).clamp(0, spec.reach),
            Pounce => distance.min(spec.reach),
            _ => spec.reach,
        };
        let end = match skill {
            Cyclone => origin,
            Hunt => target,
            Sprint | Dash | Pounce => limited(origin, towards(origin, aim, reach), nav),
            Blade => trace_projectile(origin, towards(origin, aim, reach), nav),
            _ => towards(origin, aim, reach),
        };
        self.frame.action = Some(Action {
            skill,
            motion: skill.motion(),
            start: now,
            origin,
            end,
        });
        self.cooldowns[skill as usize - 1] = now + spec.cooldown;
        self.last_skill = Some(skill);
        self.blade_blocked = false;
    }

    fn walk(&mut self, to: Point, speed: i32, nav: &Navigation) {
        let from = self.frame.position;
        if from == to {
            return;
        }
        let distance = (distance_sq(from, to) as f64).sqrt().ceil() as i32;
        let next = towards(from, to, speed.min(distance));
        let next = nav.advance(from.0, from.1, next.0 - from.0, next.1 - from.1);
        if next != from && within(next, CENTER, LEASH) {
            self.frame.moving = true;
            self.frame.yaw = heading(from, next, self.frame.yaw);
            self.frame.position = next;
        }
    }

    pub(super) fn strike(&self, now: u64) -> Option<Strike> {
        let action = self.frame.action?;
        let spec = action.skill.spec();
        let age = action.elapsed(now);
        let after = age.checked_sub(spec.impact)?;
        let (from, to, pulse) = match action.skill {
            Blade | Return => {
                let flight = if action.skill == Blade {
                    BLADE_FLIGHT
                } else {
                    42
                };
                if after > flight || self.blade_blocked {
                    return None;
                }
                let from = action.blade_point(after.saturating_sub(1), flight);
                let to = action.blade_point(after, flight);
                (
                    from,
                    to,
                    u8::from(action.skill == Return && after > flight / 2),
                )
            }
            Cyclone if matches!(after, 0 | 15 | 30) => {
                (action.origin, action.origin, (after / 15) as u8)
            }
            Pounce if after == 0 => (action.end, action.end, 0),
            Rend | Dash | Roar if after == 0 => (action.origin, action.end, 0),
            _ => return None,
        };
        Some(Strike {
            action,
            attributes: self.attributes,
            from,
            to,
            pulse,
        })
    }

    pub(super) fn take_damage(&mut self, source: Point, mut amount: u32, slot: u8, now: u64) {
        amount =
            (u64::from(amount) * 10_000 / (10_000 + u64::from(self.attributes.defense) / 5)) as u32;
        if let Some(guard) = self.frame.action.filter(|action| action.skill == Guard) {
            if self.frame.shield > 0 && facing(source, guard.origin, guard.end, 0.5) {
                let absorb = (amount * 75 / 100).min(self.frame.shield);
                self.frame.shield -= absorb;
                amount -= absorb;
            }
        }
        self.hp = self.hp.saturating_sub(amount);
        self.hit = (self.hit.wrapping_add(2) & !1) | u16::from(slot);
        self.last_hit = now;
        if self.hp == 0 {
            self.frame.action = None;
            self.frame.moving = false;
            self.frame.shield = 0;
            self.frame.marked = 0;
            self.respawn = now + RESPAWN;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn all_ten_skills_are_selected_under_their_combat_conditions() {
        let mut wolf = Wolf::default();
        wolf.hp = wolf.attributes.max_hp / 2;
        wolf.last_hit = 10;
        for skill in SKILLS {
            wolf.cooldowns = [100; SKILLS.len()];
            wolf.cooldowns[skill as usize - 1] = 0;
            let distance = match skill {
                Rend | Roar | Guard | Cyclone => 200,
                _ => 650,
            };
            assert_eq!(wolf.choose(20, distance, 2, false), Some(skill));
        }
    }

    #[test]
    fn combo_locks_aim_and_a_side_step_dodges_the_dash() {
        let nav = Navigation::load();
        let mut wolf = Wolf::default();
        let point = (CENTER.0 - 540, CENTER.1);
        wolf.start(Dash, point, 10, &nav);
        let action = wolf.frame.action.unwrap();
        assert!(distance_sq(action.origin, action.end) > 600_i64.pow(2));
        let dodge = (point.0, point.1 + 240);
        let mut dodger = Fighter::default();
        let hp = dodger.hp;
        let strike = wolf.strike(34).unwrap();
        strike.apply(&mut dodger, dodge, 34, &nav);
        assert_eq!(dodger.hp, hp);
        strike.apply(&mut dodger, point, 34, &nav);
        let hit = dodger.hp;
        assert!(hit < hp);
        let max_hp = wolf.attributes.max_hp;
        wolf.take_damage(point, max_hp, 0, 34);
        let mut teammate = Fighter::default();
        strike.apply(&mut teammate, point, 34, &nav);
        assert_eq!(teammate.hp, hit);
        strike.apply(&mut dodger, point, 34, &nav);
        assert_eq!(dodger.hp, hit);
    }

    #[test]
    fn cyclone_pulses_and_guard_has_a_finite_front_facing_budget() {
        let nav = Navigation::load();
        let mut wolf = Wolf::default();
        let front = (CENTER.0 - 200, CENTER.1);
        let back = (CENTER.0 + 200, CENTER.1);
        wolf.start(Cyclone, front, 10, &nav);
        let mut fighter = Fighter::default();
        for tick in [47, 62, 77] {
            let hp = fighter.hp;
            wolf.strike(tick)
                .unwrap()
                .apply(&mut fighter, front, tick, &nav);
            assert!(fighter.hp < hp);
        }
        wolf.start(Guard, front, 100, &nav);
        wolf.frame.shield = SHIELD_HP;
        wolf.take_damage(back, 5000, 0, 122);
        assert_eq!(wolf.frame.shield, SHIELD_HP);
        let hp = wolf.hp;
        let mitigated = (5_000_u64 * 10_000
            / (10_000 + u64::from(wolf.attributes.defense) / 5)) as u32;
        let absorbed = mitigated * 75 / 100;
        wolf.take_damage(front, 5000, 0, 123);
        assert_eq!(hp - wolf.hp, mitigated - absorbed);
        assert_eq!(wolf.frame.shield, SHIELD_HP - absorbed);
    }

    #[test]
    fn wind_blade_uses_its_own_range_flight_and_animation_fields() {
        let spec = Blade.spec();
        assert_eq!(spec.reach, 5_000);
        assert_eq!(BLADE_FLIGHT, 10);
        assert_eq!(Blade.motion() as u8, Motion::SideBite as u8);
    }

    #[test]
    fn wind_blade_emits_one_directional_world_impact_at_fifty_metres() {
        let mut wolf = Wolf::default();
        let action = Action {
            skill: Blade,
            motion: Motion::SideBite,
            start: 10,
            origin: CENTER,
            end: (CENTER.0, CENTER.1 - 5_000),
        };
        wolf.frame.action = Some(action);

        assert!(wolf
            .terrain_impact(action.start + Blade.spec().impact)
            .is_none());
        let impact = wolf
            .terrain_impact(action.start + Blade.spec().impact + BLADE_FLIGHT)
            .unwrap();
        assert_eq!(impact.0, action.origin);
        assert_eq!(impact.1, action.end);
        assert!(impact.2 < 0);
        assert!(wolf
            .terrain_impact(action.start + Blade.spec().impact + BLADE_FLIGHT)
            .is_none());
    }

    #[test]
    fn a_respawn_keeps_the_same_soul_beast_identity_and_attributes() {
        let mut wolf = Wolf::default();
        let original = wolf.attributes;
        wolf.hp = 0;
        wolf.reset();

        assert!(wolf.attributes == original);
        assert_eq!(wolf.hp, original.max_hp);
        assert_ne!(Wolf::default().attributes.id, original.id);
    }
}
