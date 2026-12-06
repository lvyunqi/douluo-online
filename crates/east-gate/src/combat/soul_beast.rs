#[derive(Clone, Copy, PartialEq, Eq)]
pub(super) struct BaseStats {
    pub(super) max_hp: u32,
    pub(super) attack: u16,
    pub(super) defense: u16,
    pub(super) speed_cms: u16,
    pub(super) critical_rate_bps: u16,
    pub(super) critical_damage_bps: u16,
    pub(super) wind_damage_bps: u16,
}

pub(super) const GALE_WOLF_BASE: BaseStats = BaseStats {
    max_hp: 235_000,
    attack: 9_800,
    defense: 8_600,
    speed_cms: 330,
    critical_rate_bps: 800,
    critical_damage_bps: 15_000,
    wind_damage_bps: 1_000,
};

pub(super) const WIND_RABBIT_BASE: BaseStats = BaseStats {
    max_hp: 43_200,
    attack: 3_200,
    defense: 2_100,
    speed_cms: 420,
    critical_rate_bps: 500,
    critical_damage_bps: 12_000,
    wind_damage_bps: 500,
};

#[derive(Clone, Copy, PartialEq, Eq)]
pub(super) struct Attributes {
    pub(super) id: u128,
    pub(super) age_years: u32,
    pub(super) rank: u8,
    pub(super) max_hp: u32,
    pub(super) combat_power: u32,
    pub(super) attack: u16,
    pub(super) defense: u16,
    pub(super) speed_cms: u16,
    pub(super) critical_rate_bps: u16,
    pub(super) critical_damage_bps: u16,
    pub(super) wind_damage_bps: u16,
}

impl Attributes {
    pub(super) const PACKED_SIZE: usize = 37;

    pub(super) fn pack(self, bytes: &mut [u8]) {
        bytes[..16].copy_from_slice(&self.id.to_be_bytes());
        bytes[16..20].copy_from_slice(&self.age_years.to_le_bytes());
        bytes[20..24].copy_from_slice(&self.combat_power.to_le_bytes());
        for (slot, value) in bytes[24..36].chunks_exact_mut(2).zip([
            self.attack,
            self.defense,
            self.speed_cms,
            self.critical_rate_bps,
            self.critical_damage_bps,
            self.wind_damage_bps,
        ]) {
            slot.copy_from_slice(&value.to_le_bytes());
        }
        bytes[36] = self.rank;
    }
}

struct Seeded(u64);

impl Seeded {
    fn from_id(id: u128) -> Self {
        Self((id as u64) ^ ((id >> 64) as u64) ^ 0x9e37_79b9_7f4a_7c15)
    }

    fn next(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9e37_79b9_7f4a_7c15);
        let mut value = self.0;
        value = (value ^ (value >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
        value = (value ^ (value >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
        value ^ (value >> 31)
    }

    fn range(&mut self, start: u64, end: u64) -> u64 {
        start + self.next() % (end - start)
    }
}

fn age_rank(years: u32) -> u8 {
    match years {
        0..=99 => 0,
        100..=999 => 1,
        1_000..=9_999 => 2,
        10_000..=99_999 => 3,
        100_000..=399_999 => 4,
        400_000..=499_999 => 5,
        500_000..=699_999 => 6,
        _ => 7,
    }
}

fn random_age(rng: &mut Seeded) -> u32 {
    match rng.range(0, 10_000) {
        0..=6_499 => 10 + rng.range(0, 90) as u32,
        6_500..=8_899 => 100 + rng.range(0, 900) as u32,
        8_900..=9_859 => 1_000 + rng.range(0, 9_000) as u32,
        9_860..=9_979 => 10_000 + rng.range(0, 90_000) as u32,
        9_980..=9_995 => 100_000 + rng.range(0, 300_000) as u32,
        _ => 400_000 + rng.range(0, 500_001) as u32,
    }
}

fn scaled(base: u32, growth_bps: u32, variation_bps: u32) -> u32 {
    ((u64::from(base) * u64::from(growth_bps) * u64::from(variation_bps) + 50_000_000)
        / 100_000_000) as u32
}

pub(super) fn generate(id: u128, base: BaseStats) -> Attributes {
    let mut rng = Seeded::from_id(id);
    let age_years = random_age(&mut rng);
    let age_steps = u32::BITS - (age_years + 1).leading_zeros();
    let growth_bps = 10_000 + age_steps * 180;
    let hp = scaled(base.max_hp, growth_bps, rng.range(9_500, 10_501) as u32);
    let attack = scaled(
        u32::from(base.attack),
        growth_bps,
        rng.range(9_000, 11_001) as u32,
    )
    .min(u32::from(u16::MAX)) as u16;
    let defense = scaled(
        u32::from(base.defense),
        growth_bps,
        rng.range(9_000, 11_001) as u32,
    )
    .min(u32::from(u16::MAX)) as u16;
    let speed_cms = (i32::from(base.speed_cms) + rng.range(0, 61) as i32 - 30)
        .clamp(100, i32::from(u16::MAX)) as u16;
    let critical_rate_bps = (u32::from(base.critical_rate_bps) + rng.range(0, 701) as u32)
        .min(u32::from(u16::MAX)) as u16;
    let critical_damage_bps = (u32::from(base.critical_damage_bps) + rng.range(0, 3_001) as u32)
        .min(u32::from(u16::MAX)) as u16;
    let wind_damage_bps = (u32::from(base.wind_damage_bps) + rng.range(0, 2_001) as u32)
        .min(u32::from(u16::MAX)) as u16;
    let combat_power = hp / 10
        + u32::from(attack) * 3
        + u32::from(defense) * 2
        + u32::from(speed_cms) * 20
        + u32::from(critical_rate_bps) * 2
        + u32::from(critical_damage_bps) / 10
        + u32::from(wind_damage_bps) / 2;

    Attributes {
        id,
        age_years,
        rank: age_rank(age_years),
        max_hp: hp,
        combat_power,
        attack,
        defense,
        speed_cms,
        critical_rate_bps,
        critical_damage_bps,
        wind_damage_bps,
    }
}

pub(super) fn fresh(base: BaseStats) -> Attributes {
    let id = loop {
        let candidate = rand::random::<u128>();
        if candidate != 0 {
            break candidate;
        }
    };
    generate(id, base)
}

#[cfg(test)]
mod tests {
    use super::{age_rank, fresh, generate, Attributes, GALE_WOLF_BASE, WIND_RABBIT_BASE};

    #[test]
    fn generated_attributes_are_seeded_by_the_instance_id() {
        let first = generate(0x0123_4567_89ab_cdef_0123_4567_89ab_cdef, GALE_WOLF_BASE);
        let replay = generate(0x0123_4567_89ab_cdef_0123_4567_89ab_cdef, GALE_WOLF_BASE);
        let other = generate(0x1123_4567_89ab_cdef_0123_4567_89ab_cdef, GALE_WOLF_BASE);

        assert_eq!(first, replay);
        assert_ne!(first.id, other.id);
        assert!((10..=900_000).contains(&first.age_years));
        assert!((10..=900_000).contains(&other.age_years));
        assert!(first.max_hp > 0 && first.combat_power > 0);
    }

    #[test]
    fn age_ranks_follow_the_soul_ring_year_bands() {
        assert_eq!(age_rank(10), 0);
        assert_eq!(age_rank(100), 1);
        assert_eq!(age_rank(1_000), 2);
        assert_eq!(age_rank(10_000), 3);
        assert_eq!(age_rank(100_000), 4);
        assert_eq!(age_rank(400_000), 5);
        assert_eq!(age_rank(500_000), 6);
        assert_eq!(age_rank(700_000), 7);
        assert_eq!(Attributes::PACKED_SIZE, 37);
    }

    #[test]
    fn fresh_instances_get_separate_ids_for_each_soul_beast_type() {
        let wolf = fresh(GALE_WOLF_BASE);
        let rabbit = fresh(WIND_RABBIT_BASE);
        assert_ne!(wolf.id, rabbit.id);
        assert!((10..=900_000).contains(&rabbit.age_years));
        assert!(rabbit.combat_power > 0 && rabbit.max_hp > 0);
    }
}
