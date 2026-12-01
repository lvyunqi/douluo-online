use axum::body::Bytes;

pub(crate) const SETTINGS: u8 = 12;
pub(crate) const SAVED: u8 = 0;
pub(crate) const INVALID: u8 = 1;
pub(crate) const UNAVAILABLE: u8 = 2;

// Preset, display (3), world (6), and lighting (4), in settings panel order.
const CHOICES: [u8; 14] = [4, 4, 5, 4, 4, 4, 4, 4, 4, 3, 3, 3, 3, 3];
pub(crate) type Settings = [u8; CHOICES.len()];

pub(crate) fn parse(values: &[u8]) -> Option<Settings> {
    let values = Settings::try_from(values).ok()?;
    values
        .iter()
        .zip(CHOICES)
        .all(|(&value, choices)| value < choices)
        .then_some(values)
}

pub(crate) fn loaded(settings: Settings) -> Bytes {
    let mut packet = [SETTINGS; CHOICES.len() + 1];
    packet[1..].copy_from_slice(&settings);
    Bytes::copy_from_slice(&packet)
}

pub(crate) fn result([lo, hi]: [u8; 2], status: u8) -> Bytes {
    Bytes::copy_from_slice(&[SETTINGS, lo, hi, status])
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_each_valid_choice_and_rejects_invalid_lengths_and_values() {
        let highest = CHOICES.map(|choices| choices - 1);
        assert_eq!(parse(&highest), Some(highest));
        assert_eq!(parse(&highest[..13]), None);
        assert_eq!(parse(&[0; 15]), None);
        for (setting, choices) in CHOICES.into_iter().enumerate() {
            let mut settings = highest;
            settings[setting] = choices;
            assert_eq!(parse(&settings), None);
        }
    }

    #[test]
    fn sends_settings_and_save_results_with_distinct_lengths() {
        let settings = CHOICES.map(|choices| choices - 1);
        let initial = loaded(settings);
        assert_eq!(initial[0], SETTINGS);
        assert_eq!(&initial[1..], &settings);
        assert_eq!(&result([0x12, 0x34], SAVED)[..], &[SETTINGS, 0x12, 0x34, 0]);
    }
}
