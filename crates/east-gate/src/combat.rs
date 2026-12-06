use crate::{
    navigation::{self, Navigation},
    profile,
};
use axum::body::Bytes;

mod soul_beast;
mod wolf;

use soul_beast::{Attributes, WIND_RABBIT_BASE};

pub(crate) use wolf::Target;

pub(crate) const OPCODE: u8 = 17;
const TRAINING_BEAST_EXPERIENCE: i32 = 120;
const TRIAL_RADIUS: i32 = 1_800;
const BEAST_OFFSET: i32 = 400;
const BEAST_REACH: i32 = 365;
const BEAST_WINDUP: u64 = 27;
const BEAST_RECOVERY: u64 = 60;
const BEAST_RESPAWN: u64 = 240;
const TRAINING_RECOVERY: u64 = 150;

const ACCEPTED: u8 = 0;
const OUTSIDE: u8 = 1;
const AIRBORNE: u8 = 2;
const UNAVAILABLE: u8 = 3;
const COOLDOWN: u8 = 4;
const NO_SPIRIT: u8 = 5;
const OUT_OF_RANGE: u8 = 6;
const STALE: u8 = 7;

struct Skill {
    reach: i32,
    windup: u64,
    cooldown: u64,
    cost_bps: u32,
    coefficient_bps: u32,
    element: Option<profile::Element>,
}

const SKILLS: [Skill; 2] = [
    Skill {
        reach: 270,
        windup: 4,
        cooldown: 17,
        cost_bps: 0,
        coefficient_bps: 8_500,
        element: None,
    },
    Skill {
        reach: 950,
        windup: 7,
        cooldown: 105,
        cost_bps: 1_600,
        coefficient_bps: 16_500,
        element: Some(profile::Element::Wind),
    },
];

type Point = (i32, i32);

fn distance_sq(a: Point, b: Point) -> i64 {
    let dx = i64::from(a.0) - i64::from(b.0);
    let dz = i64::from(a.1) - i64::from(b.1);
    dx * dx + dz * dz
}

fn within(a: Point, b: Point, radius: i32) -> bool {
    distance_sq(a, b) <= i64::from(radius).pow(2)
}

fn damage(power: i64, coefficient_bps: u32, defense: i64, target_level: i64) -> u32 {
    let scale = (500 + 4 * target_level) * 100;
    let defense_factor = (scale * 10_000 / (scale + defense)).max(4_500);
    ((power * i64::from(coefficient_bps) * defense_factor + 50_000_000) / 100_000_000) as u32
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Area {
    Meadow,
    Wolf,
}

#[derive(Clone, Copy, PartialEq, Eq)]
struct Cast {
    slot: u8,
    impact: u64,
}

pub(crate) struct Fighter {
    stats: profile::Stats,
    elements: [profile::ElementStat; 9],
    last_combat_tick: Option<u64>,
    last_request: u16,
    area: Option<Area>,
    wolf_hit: Option<(u64, u8)>,
    hp: u32,
    sp: u32,
    cooldowns: [u64; 2],
    cast: Option<Cast>,
    down_until: u64,
}

impl Default for Fighter {
    fn default() -> Self {
        Self::with_stats(profile::derive(1, [0; 5]))
    }
}

impl Fighter {
    pub(crate) fn with_stats(stats: profile::Stats) -> Self {
        Self::with_vitals(
            stats,
            stats.max_hp_centi,
            stats.max_sp_centi,
            profile::elements(&[]),
        )
    }

    pub(crate) fn with_vitals(
        stats: profile::Stats,
        hp_centi: i64,
        sp_centi: i64,
        elements: [profile::ElementStat; 9],
    ) -> Self {
        Self {
            hp: hp_centi.clamp(0, stats.max_hp_centi) as u32,
            sp: sp_centi.clamp(0, stats.max_sp_centi) as u32,
            stats,
            elements,
            last_combat_tick: None,
            last_request: 0,
            area: None,
            wolf_hit: None,
            cooldowns: [0; 2],
            cast: None,
            down_until: 0,
        }
    }

    pub(crate) fn apply_progression(
        &mut self,
        stats: profile::Stats,
        elements: [profile::ElementStat; 9],
    ) {
        self.hp = self.hp.min(stats.max_hp_centi as u32);
        self.sp = self.sp.min(stats.max_sp_centi as u32);
        self.stats = stats;
        self.elements = elements;
    }

    pub(crate) fn vitals(&self) -> (u32, u32) {
        (self.hp, self.sp)
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub(crate) struct View {
    hp: u32,
    sp: u32,
    max_hp: u32,
    max_sp: u32,
    beast_hp: u32,
    beast_max_hp: u32,
    soul_beast_attributes: Option<Attributes>,
    wolf: Option<wolf::Snapshot>,
    telegraph: u64,
    respawn: u64,
    cooldowns: [u64; 2],
    cast: Option<Cast>,
    down_until: u64,
    hit: u16,
}

impl View {
    pub(crate) fn packet(self, now: u64) -> Bytes {
        let mut bytes = [0; 128];
        let version = if self.wolf.is_some() {
            8
        } else if self.soul_beast_attributes.is_some() {
            9
        } else {
            1
        };
        bytes[..2].copy_from_slice(&[OPCODE, version]);
        for (slot, value) in bytes[2..26].chunks_exact_mut(4).zip([
            self.hp,
            self.sp,
            self.beast_hp,
            self.max_hp,
            self.max_sp,
            self.beast_max_hp,
        ]) {
            slot.copy_from_slice(&value.to_le_bytes());
        }
        // Tenths of a second, rounded up. No countdown packets per tick.
        for (slot, deadline) in bytes[26..32].iter_mut().zip([
            self.telegraph,
            self.respawn,
            self.cooldowns[0],
            self.cooldowns[1],
            self.down_until,
            self.cast.map_or(0, |cast| cast.impact),
        ]) {
            *slot = deadline.saturating_sub(now).div_ceil(3).min(255) as u8;
        }
        bytes[32] = self.cast.map_or(0, |cast| cast.slot + 1);
        bytes[33..35].copy_from_slice(&self.hit.to_le_bytes());
        let size = match (self.wolf, self.soul_beast_attributes) {
            (Some(wolf), _) => 35 + wolf.pack(&mut bytes[35..], now),
            (None, Some(attributes)) => {
                attributes.pack(&mut bytes[35..]);
                35 + Attributes::PACKED_SIZE
            }
            (None, None) => 35,
        };
        Bytes::copy_from_slice(&bytes[..size])
    }
}

pub(crate) struct Trial {
    center: Point,
    beast: Point,
    pub(crate) tick: u64,
    hp: u32,
    attributes: Attributes,
    telegraph: u64,
    next_attack: u64,
    respawn: u64,
    hit: u16,
    wolf: wolf::Wolf,
    wolf_strike: Option<wolf::Strike>,
}

pub(crate) struct Update {
    pub(crate) changed: bool,
    pub(crate) defeated: bool,
}

impl Default for Trial {
    fn default() -> Self {
        let center = navigation::arrival(6).expect("missing hunting meadow arrival");
        let attributes = soul_beast::fresh(WIND_RABBIT_BASE);
        Self {
            center,
            beast: (center.0 + BEAST_OFFSET, center.1),
            tick: 0,
            hp: attributes.max_hp,
            attributes,
            telegraph: 0,
            next_attack: 0,
            respawn: 0,
            hit: 0,
            wolf: wolf::Wolf::default(),
            wolf_strike: None,
        }
    }
}

impl Trial {
    pub(crate) fn config(&self) -> Bytes {
        let mut bytes = [0; 12];
        bytes[..2].copy_from_slice(&[OPCODE, 2]);
        bytes[2..6].copy_from_slice(&self.beast.0.to_le_bytes());
        bytes[6..10].copy_from_slice(&self.beast.1.to_le_bytes());
        bytes[10..12].copy_from_slice(&(BEAST_REACH as u16).to_le_bytes());
        Bytes::copy_from_slice(&bytes)
    }

    pub(crate) fn view(&self, fighter: &Fighter) -> Option<View> {
        let (beast_hp, beast_max_hp, telegraph, respawn, hit, soul_beast_attributes, wolf) =
            match fighter.area? {
                Area::Meadow => (
                    self.hp,
                    self.attributes.max_hp,
                    self.telegraph,
                    self.respawn,
                    self.hit,
                    Some(self.attributes),
                    None,
                ),
                Area::Wolf => (
                    self.wolf.hp,
                    self.wolf.attributes.max_hp,
                    self.wolf.warning(),
                    self.wolf.respawn,
                    self.wolf.hit,
                    None,
                    Some(self.wolf.snapshot()),
                ),
            };
        Some(View {
            hp: fighter.hp,
            sp: fighter.sp,
            max_hp: fighter.stats.max_hp_centi as u32,
            max_sp: fighter.stats.max_sp_centi as u32,
            beast_hp,
            beast_max_hp,
            soul_beast_attributes,
            telegraph,
            respawn,
            cooldowns: fighter.cooldowns,
            cast: fighter.cast,
            down_until: fighter.down_until,
            hit,
            wolf,
        })
    }

    fn area(&self, point: Point) -> Option<Area> {
        if within(point, self.center, TRIAL_RADIUS) {
            Some(Area::Meadow)
        } else if wolf::contains(point) {
            Some(Area::Wolf)
        } else {
            None
        }
    }

    pub(crate) fn advance_wolf(
        &mut self,
        targets: impl Iterator<Item = Target>,
        nav: &Navigation,
        terrain: &crate::terrain::TerrainEvents,
    ) {
        self.wolf.advance(self.tick, targets, nav);
        if let Some((from, to, yaw)) = self.wolf.terrain_impact(self.tick) {
            terrain.wind_slash(from, to, yaw);
        }
        self.wolf_strike = self.wolf.strike(self.tick);
    }

    pub(crate) fn begin_tick(&mut self) -> bool {
        self.tick += 1;
        if self.respawn != 0 && self.tick >= self.respawn {
            self.hp = self.attributes.max_hp;
            self.respawn = 0;
        }
        if self.telegraph != 0 && self.tick >= self.telegraph {
            self.telegraph = 0;
            self.next_attack = self.tick + BEAST_RECOVERY;
            return true;
        }
        false
    }

    pub(crate) fn update(
        &mut self,
        fighter: &mut Fighter,
        point: Point,
        grounded: bool,
        beast_strikes: bool,
        nav: &Navigation,
    ) -> Update {
        let before = self.view(fighter);
        let area = self.area(point);
        if fighter.area != area {
            fighter.area = area;
            fighter.cast = None;
        }
        if fighter.hp == 0 && fighter.down_until == 0 {
            fighter.down_until = self.tick + TRAINING_RECOVERY;
        }
        if self.tick.is_multiple_of(30) && fighter.down_until == 0 {
            let in_combat = fighter
                .last_combat_tick
                .is_some_and(|t| self.tick.saturating_sub(t) < 240);
            let regen = if in_combat {
                fighter.stats.hp_regen_combat_centi_per_second
            } else {
                fighter.stats.hp_regen_rest_centi_per_second
            };
            fighter.hp = (fighter.hp + regen as u32).min(fighter.stats.max_hp_centi as u32);
            fighter.sp = (fighter.sp + fighter.stats.sp_regen_centi_per_second as u32)
                .min(fighter.stats.max_sp_centi as u32);
        }
        let mut defeated = false;
        if fighter.down_until != 0 && self.tick >= fighter.down_until {
            fighter.hp = fighter.stats.max_hp_centi as u32;
            fighter.sp = fighter.stats.max_sp_centi as u32;
            fighter.cast = None;
            fighter.down_until = 0;
        }
        if grounded && fighter.down_until == 0 {
            match area {
                Some(Area::Meadow) if beast_strikes && self.can_hit(point, BEAST_REACH, nav) => {
                    fighter.take_damage(9_500, 10_000, None, self.tick);
                }
                Some(Area::Wolf) => {
                    if let Some(strike) = self.wolf_strike {
                        strike.apply(fighter, point, self.tick, nav);
                    }
                }
                _ => {}
            }
        }
        if let Some(cast) = fighter.cast {
            if !grounded || self.tick >= cast.impact {
                fighter.cast = None;
                let skill = &SKILLS[usize::from(cast.slot)];
                if grounded && self.target_reachable(area, point, skill.reach, nav) {
                    let (power, defense) = match skill.element {
                        None => (fighter.stats.physical_attack_centi, 2_500),
                        Some(_) => (fighter.stats.soul_attack_centi, 1_800),
                    };
                    let bonus = skill
                        .element
                        .map_or(0, |e| fighter.elements[e as usize - 1].damage_bps);
                    let power = (power * (10_000 + bonus) + 5_000) / 10_000;
                    let mut hit = i64::from(damage(power, skill.coefficient_bps, defense, 1));
                    if rand::random_range(0..10_000_i64) < fighter.stats.crit_bps {
                        hit = (hit * fighter.stats.crit_multiplier_bps + 5_000) / 10_000;
                    }
                    if area == Some(Area::Wolf) {
                        self.wolf
                            .take_damage(point, hit as u32, cast.slot, self.tick);
                    } else {
                        self.hp = self.hp.saturating_sub(hit as u32);
                        self.hit = (self.hit.wrapping_add(2) & !1) | u16::from(cast.slot);
                        if self.hp == 0 {
                            self.telegraph = 0;
                            self.respawn = self.tick + BEAST_RESPAWN;
                            defeated = true;
                        } else if self.telegraph == 0 && self.tick >= self.next_attack {
                            self.telegraph = self.tick + BEAST_WINDUP;
                        }
                    }
                }
            }
        }
        Update {
            changed: self.view(fighter) != before,
            defeated,
        }
    }

    pub(crate) fn defeat_experience() -> i32 {
        TRAINING_BEAST_EXPERIENCE
    }

    fn can_hit(&self, point: Point, reach: i32, nav: &Navigation) -> bool {
        within(point, self.beast, reach) && nav.clear_segment(point, self.beast)
    }

    fn target_reachable(
        &self,
        area: Option<Area>,
        point: Point,
        reach: i32,
        nav: &Navigation,
    ) -> bool {
        match area {
            Some(Area::Meadow) => self.hp > 0 && self.can_hit(point, reach, nav),
            Some(Area::Wolf) => {
                self.wolf.hp > 0
                    && within(point, self.wolf.frame.position, reach)
                    && nav.clear_segment(point, self.wolf.frame.position)
            }
            None => false,
        }
    }

    pub(crate) fn cast(
        &self,
        fighter: &mut Fighter,
        request: [u8; 2],
        slot: u8,
        point: Point,
        grounded: bool,
        nav: &Navigation,
    ) -> Bytes {
        let sequence = u16::from_le_bytes(request);
        let index = usize::from(slot);
        let area = self.area(point);
        let status = if sequence != fighter.last_request.wrapping_add(1) {
            STALE
        } else {
            fighter.last_request = sequence;
            if area.is_none() {
                OUTSIDE
            } else if !grounded {
                AIRBORNE
            } else if fighter.down_until != 0
                || index >= SKILLS.len()
                || (area == Some(Area::Meadow) && self.hp == 0)
                || (area == Some(Area::Wolf) && self.wolf.hp == 0)
            {
                UNAVAILABLE
            } else {
                let skill = &SKILLS[index];
                let cost = (fighter.stats.max_sp_centi as u32 * skill.cost_bps).div_ceil(10_000);
                if fighter.cast.is_some() || self.tick < fighter.cooldowns[index] {
                    COOLDOWN
                } else if fighter.sp < cost {
                    NO_SPIRIT
                } else if !self.target_reachable(area, point, skill.reach, nav) {
                    OUT_OF_RANGE
                } else {
                    fighter.area = area;
                    fighter.sp -= cost;
                    fighter.last_combat_tick = Some(self.tick);
                    let cooldown = if index == 0 {
                        (skill.cooldown * 10_000 + fighter.stats.attack_speed_bps as u64 / 2)
                            / fighter.stats.attack_speed_bps as u64
                    } else {
                        skill.cooldown
                    };
                    fighter.cooldowns[index] = self.tick + cooldown;
                    fighter.cast = Some(Cast {
                        slot,
                        impact: self.tick + skill.windup,
                    });
                    ACCEPTED
                }
            }
        };
        Bytes::copy_from_slice(&[OPCODE, 3, request[0], request[1], status])
    }

    pub(crate) fn snapshot(&self) -> (u32, u64, u64, u16, wolf::Frame) {
        (
            self.hp,
            self.telegraph,
            self.respawn,
            self.wolf.hit,
            self.wolf.frame,
        )
    }

    pub(crate) fn should_publish(&self, previous: (u32, u64, u64, u16, wolf::Frame)) -> bool {
        let (hp, telegraph, respawn, wolf_hit, wolf_frame) = previous;
        (self.hp, self.telegraph, self.respawn, self.wolf.hit) != (hp, telegraph, respawn, wolf_hit)
            || self
                .wolf
                .frame
                .changed(wolf_frame, self.tick.is_multiple_of(3))
    }
}

pub(crate) fn movement(speed_bps: u16) -> Bytes {
    let [lo, hi] = speed_bps.to_le_bytes();
    Bytes::copy_from_slice(&[OPCODE, 5, lo, hi])
}

pub(crate) fn leave() -> Bytes {
    Bytes::from_static(&[OPCODE, 0])
}

impl Fighter {
    fn take_damage(
        &mut self,
        power: i64,
        coefficient: u32,
        element: Option<profile::Element>,
        tick: u64,
    ) {
        let (defense, resistance) = if let Some(element) = element {
            (
                self.stats.soul_defense_centi,
                self.elements[element as usize - 1].resistance_bps,
            )
        } else {
            (self.stats.physical_defense_centi, 0)
        };
        let amount = damage(power, coefficient, defense, i64::from(self.stats.level));
        let amount = (i64::from(amount) * (10_000 - resistance) + 5_000) / 10_000;
        self.last_combat_tick = Some(tick);
        self.hp = self.hp.saturating_sub(amount as u32);
        if self.hp == 0 {
            self.down_until = tick + TRAINING_RECOVERY;
            self.cast = None;
        }
    }

    pub(crate) fn down(&self) -> bool {
        self.down_until != 0
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_training_soul_beast_sends_its_attribute_block() {
        let trial = Trial::default();
        let mut fighter = Fighter::default();
        fighter.area = Some(Area::Meadow);
        let id = trial.attributes.id;
        let packet = trial.view(&fighter).unwrap().packet(trial.tick);

        assert_eq!(packet[1], 9);
        assert_eq!(packet.len(), 35 + Attributes::PACKED_SIZE);
        assert_eq!(&packet[35..51], &id.to_be_bytes());
        assert_eq!(
            u32::from_le_bytes(packet[22..26].try_into().unwrap()),
            trial.attributes.max_hp
        );
    }

    #[test]
    fn trial_spawn_and_basic_attack_are_reachable() {
        let nav = Navigation::load();
        let mut trial = Trial::default();
        let mut fighter = Fighter::default();
        let center = trial.center;
        assert!(trial.can_hit(center, SKILLS[1].reach, &nav));
        let point = (center.0 + 170, center.1);
        assert!(trial.can_hit(point, SKILLS[0].reach, &nav));
        trial.update(&mut fighter, point, true, false, &nav);
        assert_eq!(
            trial.cast(&mut fighter, [1, 0], 0, point, true, &nav)[4],
            ACCEPTED
        );
        assert_eq!(
            trial.cast(&mut fighter, [1, 0], 0, point, true, &nav)[4],
            STALE
        );
        for _ in 0..4 {
            trial.begin_tick();
            trial.update(&mut fighter, point, true, false, &nav);
        }
        assert!(trial.hp < trial.attributes.max_hp);
        let hp = fighter.hp;
        for _ in 0..BEAST_WINDUP {
            let strike = trial.begin_tick();
            trial.update(&mut fighter, point, true, strike, &nav);
        }
        assert!(fighter.hp < hp);
    }

    #[test]
    fn training_beast_defeat_is_reported_only_for_the_finishing_hit() {
        let nav = Navigation::load();
        let mut trial = Trial::default();
        let mut fighter = Fighter::default();
        let point = (trial.center.0 + 170, trial.center.1);
        trial.hp = 1;
        fighter.area = Some(Area::Meadow);
        fighter.cast = Some(Cast {
            slot: 0,
            impact: trial.tick,
        });
        let defeated = trial.update(&mut fighter, point, true, false, &nav);
        assert!(defeated.changed);
        assert!(defeated.defeated);
        assert_eq!(Trial::defeat_experience(), 120);

        let after = trial.update(&mut fighter, point, true, false, &nav);
        assert!(!after.defeated);
    }

    #[test]
    fn leaving_the_meadow_cancels_pending_impact() {
        let nav = Navigation::load();
        let mut trial = Trial::default();
        let mut fighter = Fighter::default();
        let center = trial.center;
        trial.update(&mut fighter, center, true, false, &nav);
        assert_eq!(
            trial.cast(&mut fighter, [1, 0], 1, center, true, &nav)[4],
            ACCEPTED
        );
        trial.update(&mut fighter, (0, 0), true, false, &nav);
        assert!(trial.view(&fighter).is_none());
        for _ in 0..10 {
            trial.begin_tick();
            trial.update(&mut fighter, center, true, false, &nav);
        }
        assert_eq!(trial.hp, trial.attributes.max_hp);
        assert_eq!(
            trial.cast(&mut fighter, [2, 0], 1, center, true, &nav)[4],
            COOLDOWN
        );
    }
}
