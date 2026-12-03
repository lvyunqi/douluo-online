use crate::{weather, weather_second, WorldMap};
use axum::{
    body::Bytes,
    extract::State,
    http::{header, HeaderMap, StatusCode},
    response::IntoResponse,
    routing::get,
    Router,
};
use std::{
    f64::consts::{PI, TAU},
    sync::{Arc, OnceLock},
};
use tokio::sync::Mutex;

const WIDTH: usize = 128;
const HEIGHT: usize = 64;
const FRAME_SECONDS: u64 = 20;
const RADIUS: f64 = 1_048_576.0 / TAU;

struct Atlas {
    map: Arc<WorldMap>,
    grid: OnceLock<Box<[(f64, f64, f64)]>>,
    frame: Arc<Mutex<Option<(u64, Bytes)>>>,
}

impl Atlas {
    fn pixels(&self, seconds: u64) -> Bytes {
        let grid = self.grid.get_or_init(|| {
            let mut grid = Vec::with_capacity(WIDTH * HEIGHT);
            for row in 0..HEIGHT {
                let latitude = PI * ((row as f64 + 0.5) / HEIGHT as f64 - 0.5);
                let (y, radial) = latitude.sin_cos();
                for column in 0..WIDTH {
                    let longitude = TAU * (column as f64 + 0.5) / WIDTH as f64;
                    let (sin, cos) = longitude.sin_cos();
                    // SphereGeometry's +U starts at -X and runs toward +Z.
                    let x = -radial * cos;
                    let z = radial * sin;
                    let tangent = y.hypot(z);
                    let arc = RADIUS * tangent.atan2(x) / tangent;
                    let chart_x = 2224.0 - 14_100.0 * 4.5 - z * arc;
                    let chart_z = 62.0 + 2250.0 * 4.5 - y * arc;
                    let elevation = self.map.flight.weather_elevation(
                        ((chart_z - 62.0) * 100.0).round() as i32,
                        ((2224.0 - chart_x) * 100.0).round() as i32,
                    );
                    grid.push((chart_x, chart_z, elevation));
                }
            }
            grid.into_boxed_slice()
        });
        Bytes::from(
            grid.iter()
                .map(|&(x, z, elevation)| {
                    let cover = weather::sample(x, z, elevation, seconds).cover;
                    let density = ((cover - 0.32) / (0.94 - 0.32)).clamp(0.0, 1.0);
                    (255.0 * density * density * (3.0 - 2.0 * density)).round() as u8
                })
                .collect::<Vec<_>>(),
        )
    }
}

pub(crate) fn router(map: Arc<WorldMap>) -> Router {
    Router::new()
        .route("/api/v1/world/weather", get(clouds))
        .with_state(Arc::new(Atlas {
            map,
            grid: OnceLock::new(),
            frame: Arc::new(Mutex::new(None)),
        }))
}

async fn clouds(State(atlas): State<Arc<Atlas>>) -> Result<impl IntoResponse, StatusCode> {
    let mut cache = Arc::clone(&atlas.frame).lock_owned().await;
    let now = u64::from(weather_second());
    let seconds = now - now % FRAME_SECONDS;
    let pixels = match cache.as_ref() {
        Some((stamp, pixels)) if *stamp == seconds => pixels.clone(),
        _ => {
            tokio::task::spawn_blocking(move || {
                // The producer owns this slot even if the caller stops waiting.
                let pixels = atlas.pixels(seconds);
                *cache = Some((seconds, pixels.clone()));
                pixels
            })
            .await
            .map_err(|_| StatusCode::SERVICE_UNAVAILABLE)?
        }
    };
    let remaining = (seconds + FRAME_SECONDS).saturating_sub(u64::from(weather_second()));
    let mut headers = HeaderMap::new();
    headers.insert(
        header::CONTENT_TYPE,
        header::HeaderValue::from_static("application/octet-stream"),
    );
    headers.insert(
        header::CACHE_CONTROL,
        format!("public, max-age={remaining}").parse().unwrap(),
    );
    headers.insert("x-weather-time", seconds.to_string().parse().unwrap());
    Ok((headers, pixels))
}
