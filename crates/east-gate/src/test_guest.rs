use axum::http::{header, HeaderMap};
use subtle::ConstantTimeEq;

#[derive(Clone, Copy)]
pub(crate) struct TestGuests(Option<[u8; 16]>);

impl TestGuests {
    pub(crate) fn from_env() -> Self {
        let value = std::env::var("DOULUO_TEST_GUEST_TOKEN").ok();
        Self(value.as_deref().and_then(decode))
    }

    pub(crate) fn accepts(self, proof: &[u8]) -> bool {
        self.0
            .is_some_and(|token| bool::from(token.as_slice().ct_eq(proof)))
    }

    pub(crate) fn authorizes(self, headers: &HeaderMap) -> bool {
        headers
            .get(header::AUTHORIZATION)
            .and_then(|value| value.to_str().ok())
            .and_then(|value| value.strip_prefix("Bearer "))
            .and_then(decode::<16>)
            .is_some_and(|proof| self.accepts(&proof))
    }
}

pub(crate) fn decode<const N: usize>(hex: &str) -> Option<[u8; N]> {
    if hex.len() != 2 * N || !hex.bytes().all(|byte| byte.is_ascii_hexdigit()) {
        return None;
    }
    let mut output = [0; N];
    for (i, value) in output.iter_mut().enumerate() {
        *value = u8::from_str_radix(&hex[i * 2..i * 2 + 2], 16).ok()?;
    }
    Some(output)
}
