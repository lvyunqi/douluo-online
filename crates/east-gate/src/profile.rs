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

#[derive(Clone, Copy, Serialize)]
pub(crate) struct ElementStat {
    element: Element,
    pub(crate) damage_bps: i64,
    pub(crate) resistance_bps: i64,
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

#[derive(Clone, Copy, Serialize)]
pub(crate) struct Stats {
    pub(crate) level: i16,
    pub(crate) primary_eighths: [i64; 5],
    pub(crate) max_hp_centi: i64,
    pub(crate) max_sp_centi: i64,
    pub(crate) hp_regen_combat_centi_per_second: i64,
    pub(crate) hp_regen_rest_centi_per_second: i64,
    pub(crate) sp_regen_centi_per_second: i64,
    pub(crate) physical_attack_centi: i64,
    pub(crate) soul_attack_centi: i64,
    pub(crate) physical_defense_centi: i64,
    pub(crate) soul_defense_centi: i64,
    pub(crate) crit_bps: i64,
    pub(crate) crit_multiplier_bps: i64,
    pub(crate) attack_speed_bps: i64,
    pub(crate) move_speed_bps: i64,
    pub(crate) control_resistance_bps: i64,
}

// Source bonuses use eighth-points. Eightieth-points preserve the 1, 3/5 and 3/10 slopes.
pub(crate) fn derive(level: i16, points: [i16; 5]) -> Stats {
    derive_modified(level, points, 10_000, [0; 5])
}

pub(crate) fn derive_modified(
    level: i16,
    points: [i16; 5],
    affinity_bps: i16,
    bonus: [i64; 5],
) -> Stats {
    let l = i64::from(level);
    let affinity = i64::from(affinity_bps.clamp(9_500, 10_500));
    let raw =
        std::array::from_fn(|i| ((10 + i64::from(points[i])) * 8 + bonus[i]).clamp(0, 80_000));
    let [str_, agi, vit, spi, wil] =
        raw.map(|n| n.min(800) * 10 + (n - 800).clamp(0, 1600) * 6 + (n - 2400).max(0) * 3);
    let max_hp_centi = (500 + 35 * l) * 100 + (1000 * vit + 300 * wil + 40) / 80;
    Stats {
        level,
        primary_eighths: raw,
        max_hp_centi,
        max_sp_centi: (100 + 3 * l) * 100 + (300 * spi + 200 * wil + 40) / 80,
        hp_regen_combat_centi_per_second: (max_hp_centi + 1_000) / 2_000,
        hp_regen_rest_centi_per_second: (max_hp_centi + 100) / 200,
        sp_regen_centi_per_second: 400 + (spi + wil + 16) / 32,
        physical_attack_centi: (60 + 4 * l) * 100
            + (affinity * (100 * str_ + 25 * agi) + 400_000) / 800_000,
        soul_attack_centi: (60 + 4 * l) * 100
            + (affinity * (100 * spi + 25 * wil) + 400_000) / 800_000,
        physical_defense_centi: 200 * l + (180 * vit + 50 * wil + 40) / 80,
        soul_defense_centi: 200 * l + (180 * wil + 50 * vit + 40) / 80,
        crit_bps: (500 + (agi.min(16_000) * 5 + 40) / 80).min(2500),
        crit_multiplier_bps: 15000,
        attack_speed_bps: (10_000 + (agi.min(16_000) * 7 + 40) / 80).min(13_000),
        move_speed_bps: 10_000 + (agi.min(20_000) * 3 + 40) / 80,
        control_resistance_bps: ((wil * 6 + 40) / 80).min(3_500),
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
        assert_eq!(stats.hp_regen_combat_centi_per_second, 33);
        assert_eq!(stats.hp_regen_rest_centi_per_second, 333);
        assert_eq!(stats.sp_regen_centi_per_second, 450);
        assert_eq!(stats.physical_attack_centi, 7650);
        assert_eq!(stats.soul_defense_centi, 2500);
        assert_eq!(stats.crit_bps, 550);
        assert_eq!(stats.crit_multiplier_bps, 15000);
        assert_eq!(stats.attack_speed_bps, 10070);
        assert_eq!(stats.move_speed_bps, 10030);
        assert_eq!(stats.control_resistance_bps, 60);
        assert_eq!(
            derive_modified(1, [0; 5], 10_500, [0; 5]).physical_attack_centi,
            7713
        );
        assert_eq!(
            derive_modified(1, [0; 5], 10_000, [1, 0, 0, 0, 0]).physical_attack_centi,
            7663
        );
        let rows = elements(&[(4, 2000, 1000), (8, 9000, -5000)]);
        assert_eq!(rows[2].damage_bps, 0); // Water is not ice.
        assert_eq!(rows[3].damage_bps, 2000);
        assert_eq!(rows[3].resistance_bps, 1000);
        assert_eq!(rows[7].damage_bps, 5000);
        assert_eq!(rows[7].resistance_bps, -2500);
    }
}
