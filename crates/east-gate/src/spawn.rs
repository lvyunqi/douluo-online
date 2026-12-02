use crate::navigation;

pub(crate) struct Spawn {
    pub city_id: &'static str,
    pub point_id: &'static str,
    route: u8,
}

pub(crate) const CATALOG_VERSION: i16 = 1;

// Keep the saved IDs stable when more cities become eligible or travel routes change.
pub(crate) const INITIAL: Spawn = Spawn {
    city_id: "shrek",
    point_id: "shrek-east-gate",
    route: 0,
};

impl Spawn {
    pub(crate) fn position(&self) -> Option<(i32, i32)> {
        navigation::arrival(self.route)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn initial_spawn_is_on_the_east_gate_road() {
        let (x, z) = INITIAL.position().unwrap();
        assert_eq!((x, z), (0, 0));
        assert_eq!(navigation::Navigation::load().recover(x, z), (x, z));
    }
}
