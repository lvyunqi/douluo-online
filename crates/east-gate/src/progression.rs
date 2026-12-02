//! Versioned, server-authoritative character awakening and progression rules.

use rand::random_range;
use serde::{Deserialize, Serialize};

pub(crate) const RULES_VERSION: i16 = 1;
const BASIS_POINTS: u16 = 10_000;

#[derive(Debug, Clone, Deserialize, Serialize)]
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

pub(crate) const FORMS: [&str; 3] = ["beast", "tool", "body"];

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct SoulDefinition {
    pub(crate) id: String,
    pub(crate) name: String,
    pub(crate) form: String,
    pub(crate) role: String,
    pub(crate) weight: u16,
    pub(crate) affinity_bps: i16,
    pub(crate) experience_multiplier_bps: Option<i16>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Probabilities {
    pub(crate) forms: [u16; 3],
    pub(crate) qualities: [u16; 5],
    pub(crate) innate: [u16; 10],
    pub(crate) mutations: [u16; 3],
    pub(crate) twin: u16,
    pub(crate) divine_breakthrough: u16,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct AwakeningConfig {
    pub(crate) probabilities: Probabilities,
    pub(crate) souls: Vec<SoulDefinition>,
}

impl Default for AwakeningConfig {
    fn default() -> Self {
        let souls = [
            ("beast_storm_lynx", "苍雷猞猁", "beast", "敏攻系"),
            ("beast_jade_deer", "青玉灵鹿", "beast", "辅助系"),
            ("beast_ember_falcon", "赤羽炎隼", "beast", "强攻系"),
            ("beast_iron_bear", "岩甲熊", "beast", "防御系"),
            ("beast_moon_fox", "月影狐", "beast", "控制系"),
            ("beast_frost_serpent", "霜纹灵蛇", "beast", "控制系"),
            ("beast_wind_crane", "逐风鹤", "beast", "敏攻系"),
            ("beast_spring_marten", "春息貂", "beast", "治疗系"),
            ("tool_star_blade", "星纹剑", "tool", "强攻系"),
            ("tool_cloud_bow", "流云弓", "tool", "敏攻系"),
            ("tool_spirit_bell", "清音铃", "tool", "控制系"),
            ("tool_ginkgo_tower", "金叶塔", "tool", "辅助系"),
            ("tool_wooden_shield", "青木盾", "tool", "防御系"),
            ("tool_sun_lantern", "曜阳灯", "tool", "辅助系"),
            ("tool_azure_flute", "碧玉箫", "tool", "治疗系"),
            ("tool_earth_cauldron", "镇岳鼎", "tool", "防御系"),
            ("body_spirit_eyes", "灵眸", "body", "控制系"),
            ("body_jade_bones", "青玉骨", "body", "防御系"),
            ("body_frost_skin", "霜华肌", "body", "敏攻系"),
            ("body_mystic_meridians", "玄脉", "body", "辅助系"),
            ("body_sun_blood", "曜阳血脉", "body", "强攻系"),
            ("body_spring_breath", "春息体", "body", "治疗系"),
        ];
        Self {
            probabilities: Probabilities {
                forms: [4_000, 4_000, 2_000],
                qualities: [100, 7_200, 2_000, 650, 50],
                innate: [200, 400, 700, 1_000, 1_400, 1_800, 1_700, 1_300, 900, 600],
                mutations: [9_800, 100, 100],
                twin: 10,
                divine_breakthrough: 100,
            },
            souls: souls
                .into_iter()
                .map(|(id, name, form, role)| SoulDefinition {
                    id: id.into(),
                    name: name.into(),
                    form: form.into(),
                    role: role.into(),
                    weight: 1,
                    affinity_bps: 10_000,
                    experience_multiplier_bps: None,
                })
                .collect(),
        }
    }
}

pub(crate) fn valid_id(id: &str) -> bool {
    (1..=64).contains(&id.len())
        && id
            .bytes()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || matches!(c, b'_' | b'-'))
}

pub(crate) fn valid_text(value: &str, max: usize) -> bool {
    !value.trim().is_empty() && value.chars().count() <= max && !value.contains('\0')
}

impl AwakeningConfig {
    pub(crate) fn validate(&self) -> Result<(), &'static str> {
        let p = &self.probabilities;
        let tables: [&[u16]; 4] = [&p.forms, &p.qualities, &p.innate, &p.mutations];
        if tables
            .iter()
            .any(|table| table.iter().map(|&w| u32::from(w)).sum::<u32>() != 10_000)
            || p.twin > BASIS_POINTS
            || p.divine_breakthrough > BASIS_POINTS
        {
            return Err("分布权重必须合计 100%，独立事件概率必须在 0–100% 之间");
        }
        if self.souls.len() > 500 {
            return Err("武魂定义最多 500 条");
        }
        let mut ids = std::collections::HashSet::new();
        for s in &self.souls {
            if !valid_id(&s.id)
                || !ids.insert(&s.id)
                || !valid_text(&s.name, 32)
                || !FORMS.contains(&s.form.as_str())
                || !valid_text(&s.role, 20)
                || s.weight > BASIS_POINTS
                || !(9_500..=10_500).contains(&s.affinity_bps)
                || s.experience_multiplier_bps
                    .is_some_and(|value| !(9_200..=10_800).contains(&value))
            {
                return Err("武魂编号重复或武魂字段超出允许范围");
            }
        }
        for (form, weight) in FORMS.into_iter().zip(p.forms) {
            if weight > 0 && !self.souls.iter().any(|s| s.form == form && s.weight > 0) {
                return Err("有抽取概率的形态至少需要一个权重大于零的武魂");
            }
        }
        Ok(())
    }
}

fn weighted_choice(weights: impl IntoIterator<Item = u16>) -> usize {
    let mut roll = random_range(0..BASIS_POINTS);
    for (index, weight) in weights.into_iter().enumerate() {
        if roll < weight {
            return index;
        }
        roll -= weight;
    }
    unreachable!("validated probability distribution")
}

fn roll_soul(slot_no: i16, config: &AwakeningConfig) -> MartialSoul {
    let p = &config.probabilities;
    let form = FORMS[weighted_choice(p.forms)];
    let choices = || config.souls.iter().filter(|s| s.form == form);
    let total = choices().map(|s| u32::from(s.weight)).sum::<u32>();
    let mut roll = random_range(0..total);
    let definition = choices()
        .find(|s| {
            if roll < u32::from(s.weight) {
                true
            } else {
                roll -= u32::from(s.weight);
                false
            }
        })
        .expect("validated martial soul pool");
    let (quality, quality_multiplier) = [
        ("waste", 10_800),
        ("common", 10_000),
        ("excellent", 9_700),
        ("top", 9_400),
        ("divine", 9_200),
    ][weighted_choice(p.qualities)];
    let mutation = ["none", "beneficial", "unstable"][weighted_choice(p.mutations)];
    let innate_level =
        if quality == "divine" && random_range(0..BASIS_POINTS) < p.divine_breakthrough {
            random_range(11..=20)
        } else {
            (weighted_choice(p.innate) + 1) as i16
        };
    MartialSoul {
        slot_no,
        soul_id: definition.id.clone(),
        name: definition.name.clone(),
        form: definition.form.clone(),
        quality: quality.to_owned(),
        mutation: mutation.to_owned(),
        role: definition.role.clone(),
        innate_level,
        unringed_level_cap: if quality == "divine" { 20 } else { 10 },
        experience_multiplier_bps: definition
            .experience_multiplier_bps
            .unwrap_or(quality_multiplier),
        affinity_bps: definition.affinity_bps,
    }
}

pub(crate) fn awaken(config: &AwakeningConfig) -> Awakening {
    let first = roll_soul(1, config);
    let level = first.innate_level;
    let mut souls = vec![first];
    if random_range(0..BASIS_POINTS) < config.probabilities.twin {
        souls.push(roll_soul(2, config));
    }
    Awakening {
        event_id: rand::random(),
        level,
        souls,
    }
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
mod tests {
    use super::*;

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
