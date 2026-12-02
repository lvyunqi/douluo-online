//! Versioned, server-authoritative character awakening and progression rules.

use rand::random_range;
use serde::Serialize;

pub(crate) const RULES_VERSION: i16 = 1;
const BASIS_POINTS: u16 = 10_000;

#[derive(Clone, Serialize)]
pub(crate) struct MartialSoul {
    pub(crate) slot_no: i16,
    pub(crate) soul_id: String,
    pub(crate) name: String,
    pub(crate) form: String,
    pub(crate) quality: String,
    pub(crate) mutation: String,
    pub(crate) role: String,
    pub(crate) innate_level: i16,
    pub(crate) unringed_level_cap: i16,
    pub(crate) experience_multiplier_bps: i16,
    pub(crate) affinity_bps: i16,
}

pub(crate) struct Awakening {
    pub(crate) event_id: [u8; 16],
    pub(crate) level: i16,
    pub(crate) souls: Vec<MartialSoul>,
}

struct SoulDefinition {
    id: &'static str,
    name: &'static str,
    form: &'static str,
    role: &'static str,
}

const BEAST_SOULS: [SoulDefinition; 8] = [
    SoulDefinition { id: "beast_storm_lynx", name: "苍雷猞猁", form: "beast", role: "敏攻系" },
    SoulDefinition { id: "beast_jade_deer", name: "青玉灵鹿", form: "beast", role: "辅助系" },
    SoulDefinition { id: "beast_ember_falcon", name: "赤羽炎隼", form: "beast", role: "强攻系" },
    SoulDefinition { id: "beast_iron_bear", name: "岩甲熊", form: "beast", role: "防御系" },
    SoulDefinition { id: "beast_moon_fox", name: "月影狐", form: "beast", role: "控制系" },
    SoulDefinition { id: "beast_frost_serpent", name: "霜纹灵蛇", form: "beast", role: "控制系" },
    SoulDefinition { id: "beast_wind_crane", name: "逐风鹤", form: "beast", role: "敏攻系" },
    SoulDefinition { id: "beast_spring_marten", name: "春息貂", form: "beast", role: "治疗系" },
];

const TOOL_SOULS: [SoulDefinition; 8] = [
    SoulDefinition { id: "tool_star_blade", name: "星纹剑", form: "tool", role: "强攻系" },
    SoulDefinition { id: "tool_cloud_bow", name: "流云弓", form: "tool", role: "敏攻系" },
    SoulDefinition { id: "tool_spirit_bell", name: "清音铃", form: "tool", role: "控制系" },
    SoulDefinition { id: "tool_ginkgo_tower", name: "金叶塔", form: "tool", role: "辅助系" },
    SoulDefinition { id: "tool_wooden_shield", name: "青木盾", form: "tool", role: "防御系" },
    SoulDefinition { id: "tool_sun_lantern", name: "曜阳灯", form: "tool", role: "辅助系" },
    SoulDefinition { id: "tool_azure_flute", name: "碧玉箫", form: "tool", role: "治疗系" },
    SoulDefinition { id: "tool_earth_cauldron", name: "镇岳鼎", form: "tool", role: "防御系" },
];

const BODY_SOULS: [SoulDefinition; 6] = [
    SoulDefinition { id: "body_spirit_eyes", name: "灵眸", form: "body", role: "控制系" },
    SoulDefinition { id: "body_jade_bones", name: "青玉骨", form: "body", role: "防御系" },
    SoulDefinition { id: "body_frost_skin", name: "霜华肌", form: "body", role: "敏攻系" },
    SoulDefinition { id: "body_mystic_meridians", name: "玄脉", form: "body", role: "辅助系" },
    SoulDefinition { id: "body_sun_blood", name: "曜阳血脉", form: "body", role: "强攻系" },
    SoulDefinition { id: "body_spring_breath", name: "春息体", form: "body", role: "治疗系" },
];

fn weighted_choice(weights: &[u16]) -> usize {
    let roll = random_range(0..BASIS_POINTS);
    let mut upper = 0;
    weights
        .iter()
        .position(|weight| {
            upper += *weight;
            roll < upper
        })
        .unwrap_or(weights.len() - 1)
}

fn roll_soul(slot_no: i16) -> MartialSoul {
    let form_index = weighted_choice(&[4_000, 4_000, 2_000]);
    let (form, definition_index) = match form_index {
        0 => ("beast", random_range(0..BEAST_SOULS.len())),
        1 => ("tool", random_range(0..TOOL_SOULS.len())),
        _ => ("body", random_range(0..BODY_SOULS.len())),
    };
    let definition = match form {
        "beast" => &BEAST_SOULS[definition_index],
        "tool" => &TOOL_SOULS[definition_index],
        _ => &BODY_SOULS[definition_index],
    };
    let form = definition.form;
    let (quality, experience_multiplier_bps) = match weighted_choice(&[100, 7_200, 2_000, 650, 50]) {
        0 => ("waste", 10_800),
        1 => ("common", 10_000),
        2 => ("excellent", 9_700),
        3 => ("top", 9_400),
        _ => ("divine", 9_200),
    };
    let mutation = match random_range(0..BASIS_POINTS) {
        0..=99 => "beneficial",
        100..=199 => "unstable",
        _ => "none",
    };
    let innate_level = if quality == "divine" && random_range(0..BASIS_POINTS) < 100 {
        random_range(11..=20)
    } else {
        let level_index = weighted_choice(&[200, 400, 700, 1_000, 1_400, 1_800, 1_700, 1_300, 900, 600]);
        (level_index + 1) as i16
    };
    MartialSoul {
        slot_no,
        soul_id: definition.id.to_owned(),
        name: definition.name.to_owned(),
        form: form.to_owned(),
        quality: quality.to_owned(),
        mutation: mutation.to_owned(),
        role: definition.role.to_owned(),
        innate_level,
        unringed_level_cap: if quality == "divine" { 20 } else { 10 },
        experience_multiplier_bps,
        affinity_bps: 10_000,
    }
}

pub(crate) fn awaken() -> Awakening {
    let first = roll_soul(1);
    let level = first.innate_level;
    let mut souls = vec![first];
    if random_range(0..BASIS_POINTS) < 10 {
        souls.push(roll_soul(2));
    }
    Awakening {
        event_id: rand::random(),
        level,
        souls,
    }
}

pub(crate) fn experience_required(level: i16, multiplier_bps: i16) -> i32 {
    if !(1..150).contains(&level) || multiplier_bps <= 0 {
        return 0;
    }
    let level = i64::from(level);
    let base = (600 + 100 * level + 4 * level * level + 2) / 5;
    ((base * i64::from(multiplier_bps) + 5_000) / 10_000).max(1) as i32
}

pub(crate) fn title(level: i16) -> &'static str {
    match level {
        1..=10 => "魂士",
        11..=20 => "魂师",
        21..=30 => "大魂师",
        31..=40 => "魂尊",
        41..=50 => "魂宗",
        51..=60 => "魂王",
        61..=70 => "魂帝",
        71..=80 => "魂圣",
        81..=90 => "魂斗罗",
        91..=94 => "封号斗罗",
        95..=98 => "超级斗罗",
        99 => "极限斗罗",
        100..=109 => "神级",
        110..=119 => "真神级",
        120..=129 => "超神级",
        130..=139 => "主神级",
        140..=149 => "半步神王",
        _ => "神王级",
    }
}

pub(crate) fn ring_minimum_years(slot_no: i16) -> Option<i32> {
    match slot_no {
        1..=2 => Some(10),
        3..=4 => Some(100),
        5..=6 => Some(1_000),
        7..=9 => Some(10_000),
        _ => None,
    }
}

#[cfg(test)]
#[derive(Debug, PartialEq, Eq)]
pub(crate) struct ExperienceResult {
    pub(crate) level: i16,
    pub(crate) xp_into_level: i32,
    pub(crate) levels_gained: i16,
    pub(crate) xp_required: i32,
    pub(crate) block_reason: Option<&'static str>,
}

#[cfg(test)]
pub(crate) fn apply_experience(
    level: i16,
    xp_into_level: i32,
    base_experience: i32,
    multiplier_bps: i16,
    absorbed_rings: i16,
    unringed_level_cap: i16,
    spiritual_seals: i16,
) -> ExperienceResult {
    let mut level = level.clamp(1, 150);
    let mut xp = xp_into_level.max(0);
    let mut remaining = i64::from(base_experience.max(0));
    let mut levels_gained = 0;
    let mut block_reason = None;
    while remaining > 0 {
        block_reason = block_reason_at(level, absorbed_rings, unringed_level_cap, spiritual_seals);
        if block_reason.is_some() {
            xp = 0;
            break;
        }
        let required = experience_required(level, multiplier_bps);
        let need = i64::from(required.saturating_sub(xp).max(0));
        if remaining < need {
            xp = xp.saturating_add(remaining as i32);
            remaining = 0;
        } else {
            remaining -= need;
            level += 1;
            levels_gained += 1;
            xp = 0;
        }
    }
    if block_reason.is_none() {
        block_reason = block_reason_at(level, absorbed_rings, unringed_level_cap, spiritual_seals);
        if block_reason.is_some() {
            xp = 0;
        }
    }
    ExperienceResult {
        level,
        xp_into_level: xp,
        levels_gained,
        xp_required: experience_required(level, multiplier_bps),
        block_reason,
    }
}

fn block_reason_at(
    level: i16,
    absorbed_rings: i16,
    unringed_level_cap: i16,
    spiritual_seals: i16,
) -> Option<&'static str> {
    if level >= 150 {
        return Some("level_cap");
    }
    if level < 100 {
        let next_ring_gate = (absorbed_rings.clamp(0, 9) + 1) * 10;
        return (level >= next_ring_gate && level >= unringed_level_cap)
            .then_some("soul_ring_required");
    }
    if (level - 99) % 10 == 0 {
        let required_seals = (level - 99) / 10 + 1;
        return (spiritual_seals < required_seals).then_some("spiritual_seal_required");
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn experience_curve_and_quality_multiplier_match_the_design_table() {
        assert_eq!(experience_required(1, 10_000), 141);
        assert_eq!(experience_required(10, 10_000), 400);
        assert_eq!(experience_required(20, 10_000), 840);
        assert_eq!(experience_required(149, 10_000), 20_861);
        assert_eq!(experience_required(1, 9_200), 130);
    }

    #[test]
    fn ordinary_soul_stops_at_ten_until_a_ring_is_absorbed() {
        let result = apply_experience(9, 0, 10_000, 10_000, 0, 10, 0);
        assert_eq!(result.level, 10);
        assert_eq!(result.xp_into_level, 0);
        assert_eq!(result.block_reason, Some("soul_ring_required"));
    }

    #[test]
    fn divine_soul_can_train_to_twenty_without_absorbing_a_ring() {
        let result = apply_experience(10, 0, 100_000, 9_200, 0, 20, 0);
        assert_eq!(result.level, 20);
        assert_eq!(result.block_reason, Some("soul_ring_required"));
    }

    #[test]
    fn attribute_progression_does_not_retain_overflow_at_a_ring_gate() {
        let before_gate = apply_experience(9, 0, 140, 10_000, 0, 10, 0);
        assert_eq!(before_gate.level, 9);
        assert_eq!(before_gate.xp_into_level, 140);
        let at_gate = apply_experience(9, 140, 1, 10_000, 0, 10, 0);
        assert_eq!(at_gate.level, 10);
        assert_eq!(at_gate.xp_into_level, 0);
        assert_eq!(at_gate.block_reason, Some("soul_ring_required"));
    }

    #[test]
    fn title_boundaries_follow_the_nine_ring_and_divine_stages() {
        assert_eq!(title(10), "魂士");
        assert_eq!(title(11), "魂师");
        assert_eq!(title(94), "封号斗罗");
        assert_eq!(title(95), "超级斗罗");
        assert_eq!(title(99), "极限斗罗");
        assert_eq!(title(150), "神王级");
    }
}
