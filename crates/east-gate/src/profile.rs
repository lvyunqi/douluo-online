use serde::{Deserialize, Serialize};

#[derive(Debug, Deserialize, Serialize)]
pub(crate) struct Appearance {
    outfit: String,
    hair: String,
    face: String,
    jaw: f64,
    eyes: f64,
    cheeks: f64,
    chin: f64,
    nose: f64,
    skin: String,
}

impl Appearance {
    pub(crate) fn is_valid(&self) -> bool {
        let outfit = matches!(
            self.outfit.as_str(),
            "training" | "river" | "forest" | "ember" | "ginkgo" | "hanfu" | "academy"
        );
        let hair = matches!(
            self.hair.as_str(),
            "pony"
                | "short"
                | "ginkgo"
                | "braid"
                | "twin"
                | "bob"
                | "ribbon"
                | "apricot"
                | "swallow"
        );
        let face = matches!(self.face.as_str(), "cel" | "classic");
        let shape = [self.jaw, self.eyes, self.cheeks, self.chin, self.nose]
            .into_iter()
            .all(|value| (-1.0..=1.0).contains(&value));
        let skin = matches!(
            self.skin.as_str(),
            "natural" | "fair" | "warm" | "tan" | "deep"
        );
        outfit && hair && face && shape && skin
    }
}

#[derive(Clone, Copy, Serialize)]
#[repr(u8)]
#[serde(rename_all = "snake_case")]
pub(crate) enum Element {
    Metal = 1,
    Wood,
    Water,
    Fire,
    Earth,
    Light,
    Dark,
    Ice,
    Wind,
}

impl Element {
    const ALL: [Self; 9] = [
        Self::Metal,
        Self::Wood,
        Self::Water,
        Self::Fire,
        Self::Earth,
        Self::Light,
        Self::Dark,
        Self::Ice,
        Self::Wind,
    ];
}

#[derive(Serialize)]
pub(crate) struct ElementStat {
    element: Element,
    damage_bps: i64,
    resistance_bps: i64,
}

pub(crate) fn elements(totals: &[(i16, i64, i64)]) -> [ElementStat; 9] {
    Element::ALL.map(|element| {
        let (_, damage, resistance) = totals
            .iter()
            .find(|row| row.0 == element as i16)
            .copied()
            .unwrap_or_default();
        ElementStat {
            element,
            damage_bps: damage.clamp(0, 5000),
            resistance_bps: resistance.clamp(-2500, 5000),
        }
    })
}

#[derive(Serialize)]
pub(crate) struct Stats {
    pub(crate) primary_eighths: [i64; 5],
    pub(crate) max_hp_centi: i64,
    pub(crate) max_sp_centi: i64,
    pub(crate) physical_attack_centi: i64,
    pub(crate) soul_attack_centi: i64,
    pub(crate) physical_defense_centi: i64,
    pub(crate) soul_defense_centi: i64,
    pub(crate) crit_bps: i64,
    pub(crate) crit_multiplier_bps: i64,
}

// Effective attribute in 1/40 points. The three slopes are 1, 3/5 and 3/10.
// Profile v1 uses whole allocated points and unit affinity; equipment is not active yet.
pub(crate) fn derive(level: i16, points: [i16; 5]) -> Stats {
    let l = i64::from(level);
    let raw = points.map(|n| 10 + i64::from(n));
    let [str_, agi, vit, spi, wil] =
        raw.map(|n| n.min(100) * 40 + (n - 100).clamp(0, 200) * 24 + (n - 300).max(0) * 12);
    Stats {
        primary_eighths: raw.map(|n| n * 8),
        max_hp_centi: (500 + 35 * l) * 100 + (1000 * vit + 300 * wil + 20) / 40,
        max_sp_centi: (100 + 3 * l) * 100 + (300 * spi + 200 * wil + 20) / 40,
        physical_attack_centi: (60 + 4 * l) * 100 + (100 * str_ + 25 * agi + 20) / 40,
        soul_attack_centi: (60 + 4 * l) * 100 + (100 * spi + 25 * wil + 20) / 40,
        physical_defense_centi: 200 * l + (180 * vit + 50 * wil + 20) / 40,
        soul_defense_centi: 200 * l + (180 * wil + 50 * vit + 20) / 40,
        crit_bps: (500 + (agi.min(8000) * 5 + 20) / 40).min(2500),
        crit_multiplier_bps: 15000,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn baseline_and_element_channels() {
        let stats = derive(1, [0; 5]);
        assert_eq!(stats.max_hp_centi, 66500);
        assert_eq!(stats.max_sp_centi, 15300);
        assert_eq!(stats.physical_attack_centi, 7650);
        assert_eq!(stats.soul_defense_centi, 2500);
        assert_eq!(stats.crit_bps, 550);
        let rows = elements(&[(4, 2000, 1000), (8, 9000, -5000)]);
        assert_eq!(rows[2].damage_bps, 0); // Water is not ice.
        assert_eq!(rows[3].damage_bps, 2000);
        assert_eq!(rows[3].resistance_bps, 1000);
        assert_eq!(rows[7].damage_bps, 5000);
        assert_eq!(rows[7].resistance_bps, -2500);
    }
}
