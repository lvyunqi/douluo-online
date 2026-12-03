use std::f64::consts::TAU;

const CIRCUMFERENCE: f64 = 1_048_576.0;
const RADIUS: f64 = CIRCUMFERENCE / TAU;
const CONTINENT_SCALE: f64 = 4.5;
const FRONT_PERIOD: f64 = CIRCUMFERENCE / 57.0;
const DAY_SECONDS: u64 = 900;

const PERMUTATION: [u8; 512] = permutation(20_261_203);
const GRADIENTS: [[f64; 2]; 8] = [
    [1.0, 1.0],
    [-1.0, 1.0],
    [1.0, -1.0],
    [-1.0, -1.0],
    [1.0, 0.0],
    [-1.0, 0.0],
    [0.0, 1.0],
    [0.0, -1.0],
];
const FORESTS: [[f64; 4]; 5] = [
    [49_000.0, 5_500.0, 35_000.0, 28_000.0],
    [69_000.0, -46_000.0, 31_000.0, 36_000.0],
    [25_000.0, 48_000.0, 33_000.0, 41_000.0],
    [-42_000.0, -43_000.0, 37_000.0, 61_000.0],
    [-201_000.0, -49_000.0, 43_000.0, 43_000.0],
];

#[derive(Debug, Clone, Copy, PartialEq)]
pub(crate) struct Weather {
    pub(crate) cover: f32,
    pub(crate) rain: f32,
    pub(crate) snow: f32,
    pub(crate) mist: f32,
    pub(crate) dust: f32,
    pub(crate) wind: f32,
    pub(crate) wind_x: f32,
    pub(crate) wind_z: f32,
    pub(crate) temperature: f32,
}

/// Sample the continuous weather field. Coordinates and elevation are in world-chart
/// metres. Weather intensities are normalized, wind speed is in m/s, and air
/// temperature is in degrees Celsius.
pub(crate) fn sample(x: f64, z: f64, elevation: f64, unix_seconds: u64) -> Weather {
    let east = 14_100.0 + (x - 2_224.0) / CONTINENT_SCALE;
    let north = 2_250.0 + (62.0 - z) / CONTINENT_SCALE;
    let arc = east.hypot(north) * CONTINENT_SCALE / RADIUS;
    let (arc_sin, sphere_x) = arc.sin_cos();
    let projection = if arc == 0.0 { 1.0 } else { arc_sin / arc } * CONTINENT_SCALE / RADIUS;
    let sphere_y = north * projection;
    let sphere_z = -east * projection;

    // Advect in Cartesian sphere coordinates so fronts cross the meridian without a seam.
    let time = unix_seconds as f64;
    let (sin, cos) = (time % FRONT_PERIOD * TAU / FRONT_PERIOD).sin_cos();
    let flow_x = sphere_x * cos - sphere_z * sin;
    let flow_z = sphere_z * cos + sphere_x * sin;
    let drift = (time / 3450.0).sin() * 0.85;
    let front =
        0.67 * noise(
            9.0 * flow_x + 6.0 * sphere_y + drift,
            16.0 * flow_z - 9.0 * sphere_y,
        ) + 0.33
            * noise(
                12.0 * flow_z - 5.0 * flow_x,
                10.0 * sphere_y - 7.0 * flow_z + 4.3 - drift,
            );
    let showers = noise(
        32.0 * flow_z - 18.0 * flow_x - 8.0 * sphere_y,
        27.0 * sphere_y + 8.0 * flow_x + 17.8 + drift,
    );

    let dx = (x + 150_000.0) / 55_000.0;
    let dz = (z - 48_000.0) / 43_000.0 + dx * 0.20;
    let arid = 1.0 - smoothstep(0.24, 1.0, dx * dx + dz * dz);
    let forest = forest_weight(x, z);
    let northern = smoothstep(8_500.0, 24_600.0, north);
    let polar = smoothstep(25_800.0, 34_100.0, north);
    let snow_line = 1_170.0 - 310.0 * northern - 575.0 * polar;
    let cold = smoothstep(snow_line - 240.0, snow_line + 5.0, elevation);
    let moisture = (0.42 + 0.43 * front + 0.16 * showers + 0.15 * forest + 0.07 * cold
        - 0.25 * arid)
        .clamp(0.0, 1.0);
    let precipitation = smoothstep(0.54, 0.77, moisture) * (1.0 - 0.94 * arid);
    let gust = smoothstep(0.27, 0.86, front.abs() * 0.68 + (showers + 1.0) * 0.19);
    let wind_speed = 2.2 + 8.5 * gust + 3.0 * precipitation + 1.8 * arid;
    let (wind_z, wind_x) = (front * 0.72 - sphere_y * 0.47 - 0.28).sin_cos();
    let day_phase = (unix_seconds % DAY_SECONDS) as f64 / DAY_SECONDS as f64;
    let cover = 0.11 + 0.85 * smoothstep(0.18, 0.72, moisture);
    // Ground-level air warms into the afternoon. Clouds and forests soften the
    // day-night swing, while dry terrain heats and cools more quickly.
    let afternoon_warmth = (TAU * (day_phase - 0.625)).cos();
    let daily_range = (5.0 + 9.0 * arid - 2.0 * forest) * (1.0 - 0.45 * cover);
    let climate = 23.0 - 7.0 * northern - 26.0 * polar + 12.0 * arid - 1.5 * forest;
    let base_temperature = climate - 0.017 * elevation.max(0.0);
    let weather_cooling = 2.0 * front + 3.0 * precipitation;
    let temperature = base_temperature + daily_range * afternoon_warmth - weather_cooling;
    let snow_share = 1.0 - smoothstep(-0.5, 3.0, temperature);
    let dawn = (1.0 + (TAU * (day_phase - 0.23)).cos()) * 0.5;
    let lowland = smoothstep(180.0, 0.0, elevation);
    let mist = (0.27 * lowland + 0.73 * forest)
        * smoothstep(0.35, 0.62, moisture)
        * (0.24 + 0.76 * dawn * dawn)
        * (1.0 - 0.74 * gust)
        * (1.0 - precipitation)
        * (1.0 - arid);

    Weather {
        cover: cover as f32,
        rain: (precipitation * (1.0 - snow_share)) as f32,
        snow: (precipitation * snow_share) as f32,
        mist: mist as f32,
        dust: (arid * smoothstep(0.24, 0.76, gust) * (1.0 - precipitation)) as f32,
        wind: (0.7 + 0.085 * wind_speed) as f32,
        wind_x: (wind_speed * wind_x) as f32,
        wind_z: (wind_speed * wind_z) as f32,
        temperature: temperature as f32,
    }
}

fn forest_weight(x: f64, z: f64) -> f64 {
    if x.abs().max(z.abs()) <= 3_800.0 {
        return 0.0;
    }
    let mut nearest = 1.0_f64;
    for [cx, cz, rx, rz] in FORESTS {
        let dx = (x - cx) / rx;
        let dz = (z - cz) / rz;
        nearest = nearest.min(dx * dx + dz * dz);
    }
    1.0 - smoothstep(0.24, 1.0, nearest)
}

fn smoothstep(a: f64, b: f64, x: f64) -> f64 {
    let t = ((x - a) / (b - a)).clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}

// The preview uses the same Mulberry32 shuffle for its simplex noise.
const fn permutation(mut seed: u32) -> [u8; 512] {
    let mut table = [0; 512];
    let mut i = 0;
    while i < 256 {
        table[i] = i as u8;
        i += 1;
    }
    i = 255;
    while i > 0 {
        seed = seed.wrapping_add(0x6d2b_79f5);
        let mut bits = (seed ^ (seed >> 15)).wrapping_mul(seed | 1);
        bits ^= bits.wrapping_add((bits ^ (bits >> 7)).wrapping_mul(bits | 61));
        let random = (bits ^ (bits >> 14)) as u64;
        let j = ((random * (i as u64 + 1)) >> 32) as usize;
        let value = table[i];
        table[i] = table[j];
        table[j] = value;
        i -= 1;
    }
    i = 0;
    while i < 256 {
        table[i + 256] = table[i];
        i += 1;
    }
    table
}

fn noise(x: f64, z: f64) -> f64 {
    // Simplex lattice factors (sqrt(3) - 1) / 2 and (3 - sqrt(3)) / 6.
    const SKEW: f64 = 0.366_025_403_784_438_6;
    const UNSKEW: f64 = 0.211_324_865_405_187_13;
    let shifted = (x + z) * SKEW;
    let i = (x + shifted).floor();
    let j = (z + shifted).floor();
    let translated = (i + j) * UNSKEW;
    let x0 = x - (i - translated);
    let z0 = z - (j - translated);
    let (i1, j1) = if x0 > z0 { (1, 0) } else { (0, 1) };
    let x1 = x0 - i1 as f64 + UNSKEW;
    let z1 = z0 - j1 as f64 + UNSKEW;
    let x2 = x0 - 1.0 + 2.0 * UNSKEW;
    let z2 = z0 - 1.0 + 2.0 * UNSKEW;
    let ii = (i as i32 & 255) as usize;
    let jj = (j as i32 & 255) as usize;
    70.0 * (corner(ii, jj, x0, z0)
        + corner(ii + i1, jj + j1, x1, z1)
        + corner(ii + 1, jj + 1, x2, z2))
}

fn corner(i: usize, j: usize, x: f64, z: f64) -> f64 {
    let radius = 0.5 - x * x - z * z;
    if radius <= 0.0 {
        return 0.0;
    }
    let [gx, gz] = GRADIENTS[(PERMUTATION[i + PERMUTATION[j] as usize] & 7) as usize];
    let radius_sq = radius * radius;
    radius_sq * radius_sq * (gx * x + gz * z)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn weather_preserves_preview_conditions() {
        let rain = sample(46_877.0, 5_980.0, 629.0, 1_800_000_260);
        assert_eq!((rain.rain, rain.snow), (1.0, 0.0));
        assert!((rain.wind_x - 7.865_506).abs() < 0.000_01);

        let clear = sample(46_877.0, 5_980.0, 629.0, 1_800_000_140);
        assert!((clear.cover - 0.306_476).abs() < 0.000_01);
        assert_eq!(clear.rain, 0.0);

        let north = sample(-33_101.0, -136_513.0, 359.0, 1_800_001_180);
        assert_eq!((north.rain, north.snow), (0.0, 1.0));

        let desert = sample(-143_000.0, 55_000.0, 707.0, 1_800_000_320);
        assert_eq!((desert.rain, desert.snow, desert.dust), (0.0, 0.0, 1.0));
    }

    #[test]
    fn temperature_follows_daylight_elevation_and_climate() {
        let start_of_day = 1_800_000_000;
        let afternoon = start_of_day + 563;
        let shrek = sample(-476.0, 62.0, 35.0, afternoon);
        let pre_dawn = sample(-476.0, 62.0, 35.0, start_of_day + 113);
        let highland = sample(-476.0, 62.0, 735.0, afternoon);
        let far_north = sample(-33_101.0, -136_513.0, 359.0, afternoon);
        let desert = sample(-143_000.0, 55_000.0, 707.0, afternoon);

        assert!(shrek.temperature > pre_dawn.temperature + 4.0);
        assert!(highland.temperature < shrek.temperature - 10.0);
        assert!(far_north.temperature < 0.0);
        assert!(desert.temperature > shrek.temperature);

        let before_midnight = sample(-476.0, 62.0, 35.0, start_of_day + DAY_SECONDS - 1);
        let midnight = sample(-476.0, 62.0, 35.0, start_of_day + DAY_SECONDS);
        assert!((before_midnight.temperature - midnight.temperature).abs() < 0.1);
    }
}
