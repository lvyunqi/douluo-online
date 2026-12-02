use std::sync::atomic::{AtomicU64, Ordering::Relaxed};
use std::time::Duration;

const UPPER_MS: [u64; 12] = [1, 2, 4, 8, 16, 33, 50, 100, 200, 400, 1000, 3000];

#[derive(Default)]
pub(crate) struct Timings {
    buckets: [AtomicU64; UPPER_MS.len() + 1],
}

impl Timings {
    pub(crate) fn record(&self, duration: Duration) {
        let ms = duration.as_micros().div_ceil(1000);
        let index = UPPER_MS.partition_point(|&upper| u128::from(upper) < ms);
        self.buckets[index].fetch_add(1, Relaxed);
    }

    fn take(&self) -> (u64, Option<u64>) {
        let counts = self.buckets.each_ref().map(|value| value.swap(0, Relaxed));
        let total = counts.iter().sum::<u64>();
        let target = (total * 95).div_ceil(100);
        let mut cumulative = 0;
        for (count, upper) in counts.into_iter().zip(UPPER_MS) {
            cumulative += count;
            if total > 0 && cumulative >= target {
                return (total, Some(upper));
            }
        }
        (total, None)
    }
}

#[derive(Default)]
pub(crate) struct Metrics {
    pub(crate) tick: Timings,
    pub(crate) lateness: Timings,
    pub(crate) input: Timings,
    pub(crate) write: Timings,
    snapshots: AtomicU64,
    snapshot_bytes: AtomicU64,
    write_failures: AtomicU64,
    dropped_inputs: AtomicU64,
}

impl Metrics {
    pub(crate) fn snapshot(&self, bytes: usize) {
        self.snapshots.fetch_add(1, Relaxed);
        self.snapshot_bytes.fetch_add(bytes as u64, Relaxed);
    }

    pub(crate) fn failed_write(&self) {
        self.write_failures.fetch_add(1, Relaxed);
    }

    pub(crate) fn dropped_inputs(&self, dropped: u64) {
        if dropped != 0 {
            self.dropped_inputs.fetch_add(dropped, Relaxed);
        }
    }

    pub(crate) fn report(&self, players: usize) {
        let (ticks, tick) = self.tick.take();
        let (_, lateness) = self.lateness.take();
        let (inputs, input) = self.input.take();
        let (writes, write) = self.write.take();
        let snapshots = self.snapshots.swap(0, Relaxed);
        let bytes = self.snapshot_bytes.swap(0, Relaxed);
        let failed = self.write_failures.swap(0, Relaxed);
        let dropped = self.dropped_inputs.swap(0, Relaxed);
        if ticks != 0 || writes != 0 {
            eprintln!(
                "east-gate realtime players={players} ticks={ticks} tick_p95_upper_ms={tick:?} tick_late_p95_upper_ms={lateness:?} inputs={inputs} input_age_p95_upper_ms={input:?} input_dropped={dropped} writes={writes} write_p95_upper_ms={write:?} write_aborted={failed} snapshots={snapshots} snapshot_bytes={bytes}"
            );
        }
    }
}
