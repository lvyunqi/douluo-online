import assert from "node:assert/strict";
import { WorldClock, daySeconds } from "../apps/web/src/world-clock.ts";

const clock = new WorldClock();
clock.reset(1234);
for (const hz of [30, 60, 144]) {
  for (let step = 0; step <= hz * 2; step++)
    clock.sample(1234 + (step * 1000) / hz);
  assert.equal(clock.seconds, 2);
}
clock.sample(1234 + daySeconds * 1000);
assert.equal(clock.hour, 9);
clock.setHour(-6);
clock.sample(1234);
assert.equal(clock.hour, 18);
assert.ok(clock.twilight > 0.999);
clock.setHour(24);
clock.sample(1234);
assert.equal(clock.daylight, 0);
assert.throws(() => clock.setHour(NaN));
clock.setHour(null);

// An idle client receives no snapshots. It must meet a later joiner at the same time.
clock.sample(1000, 900, 1000);
clock.sample(7000, 900, 1000);
const joiner = new WorldClock();
joiner.sample(410, 1080, 410);
assert.equal(clock.hour, joiner.hour);
clock.reset(200);
clock.sample(200, 0xfffffffe, 200);
clock.sample(333, 2, 333);
assert.ok(Math.abs(clock.seconds - (2 ** 32 + 2) / 30) < 1e-7);
const before = clock.seconds;
clock.sample(600, 3, 600);
assert.ok(clock.seconds > before, "delayed snapshots must not reverse time");
clock.reset(0);
clock.sample(0);
assert.equal(clock.snapshot().source, "local");
clock.setTime({ hour: 23.9, rate: 16 });
clock.sample(1000);
assert.ok(Math.abs(clock.hour - ((23.9 + (16 * 24) / daySeconds) % 24)) < 1e-8);
clock.setTime({ rate: 0 });
const paused = clock.hour;
clock.sample(10000);
assert.equal(clock.hour, paused);
assert.equal(clock.resumeRate, 16);
assert.throws(() => clock.setTime({ hour: 4, rate: Infinity }));
assert.equal(clock.hour, paused);
clock.setTime({ rate: clock.resumeRate });
clock.sample(11000);
assert.ok(clock.hour > paused);
clock.setHour(null);
assert.equal(clock.rate, 1);
assert.ok(Math.abs(clock.hour - (9 + (11 * 24) / daySeconds)) < 1e-8);
// The horizontal ray from a unit height lands opposite the dominant light.
const projected = (hour) => {
  clock.setHour(hour);
  const { x, y, z } = clock.sun;
  assert.ok(Math.abs(Math.hypot(x, y, z) - 1) < 1e-8);
  return [-x / y, -z / y];
};
const east = projected(9),
  noon = projected(12),
  west = projected(15);
assert.ok(east[0] < 0 && west[0] > 0 && Math.abs(noon[0]) < 1e-8);
assert.ok(Math.hypot(...east) > Math.hypot(...noon));
clock.setHour(18);
assert.ok(clock.shadowLevel < 1e-8);
clock.setHour(0);
assert.ok(clock.shadowLevel > 0 && clock.shadowLevel < 0.35);
console.log(
  "Clock cadence, wrap, sleep, day boundary, preview and late join passed.",
);
