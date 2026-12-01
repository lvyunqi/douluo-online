import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { FixedStepAccumulator } from "@worldforge/web";
import { GuestPrediction, GuestTrail, SnapshotClock, TICK_MS } from "../src/world/guest-motion.js";
import { GuestNavigation } from "../src/world/guest-navigation.js";

const walls = await Promise.all(["majo-walls", "district-walls"].map(async (name) => {
  const bytes = await readFile(new URL(`../../../crates/east-gate/map/${name}.bin`, import.meta.url));
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}));
const navigation = new GuestNavigation(walls);
const flat = new GuestNavigation([]);
const out = {};
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} != ${b}`);

for (const hz of [30, 60, 120, 144]) {
  const player = new GuestPrediction(flat);
  const stepper = new FixedStepAccumulator(TICK_MS, 4);
  const dt = 1000 / hz;
  const trail = new GuestTrail(), clock = new SnapshotClock();
  const expectedSteps = 90;
  const frames = [];
  for (let tick = 0; tick <= 3 * 30; tick += 3) {
    const time = tick * TICK_MS;
    frames.push({ tick, arrival: time + 60 + (tick * 7 % 37) });
  }
  let lastDistance = 0, lastRemote = 0;
  for (let frame = 1; frame <= 4 * hz; frame++) {
    const now = frame * dt;
    const { steps, alpha } = stepper.advance(dt);
    for (let n = 0; n < steps; n++) player.step(player.distance < (expectedSteps - .5) * .17 ? 127 : 0, 0);
    const distance = player.sample(out, alpha, dt / 1000);
    const local = out.x;
    close(distance, local / 100);
    if (now > 150 && now < 2900) close((distance - lastDistance) * 1000 / dt, 5.1);
    lastDistance = distance;
    while (frames[0]?.arrival <= now) {
      const { tick, arrival } = frames.shift();
      trail.push(17 * tick, 0, clock.push(tick, arrival));
    }
    if (now < 100) continue;
    trail.sample(out, clock.sample(now));
    if (now > 500 && now < 2900)
      assert.ok(Math.abs((out.x - lastRemote) * 10 / dt - 5.1) < .12);
    lastRemote = out.x;
  }
  assert.equal(player.x, 17 * expectedSteps);
  close(lastDistance, player.x / 100);
}

// A 10 FPS display still submits and predicts three simulation commands per
// frame, with authoritative snapshots returning after a 328 ms round trip.
const slowDisplay = new GuestPrediction(flat);
const slowStepper = new FixedStepAccumulator(TICK_MS, 4);
const delayedAcks = [];
for (let now = 100; now <= 3000; now += 100) {
  while (delayedAcks[0]?.at <= now) {
    const { seq, x } = delayedAcks.shift();
    assert.equal(slowDisplay.reconcile(x, 0, seq), false);
  }
  const { steps, alpha } = slowStepper.advance(100);
  assert.equal(steps, 3);
  for (let n = 0; n < steps; n++) {
    slowDisplay.step(127, 0, (seq) => {
      if (seq % 3 === 0) delayedAcks.push({ at: now + 328, seq, x: 17 * seq });
      return true;
    });
  }
  close(slowDisplay.sample(out, alpha, .1), (slowDisplay.sent - 1 + alpha) * .17);
  assert.ok(slowDisplay.pending <= 12);
  assert.equal(slowDisplay.offsetX, 0);
}
assert.equal(slowDisplay.sent, 90);

const predicted = new GuestPrediction(flat);
predicted.reset(0, 0);
predicted.sent = predicted.ack = 65534;
const send = () => true;
predicted.step(127, 0, send);
predicted.step(127, 0, send);
assert.equal(predicted.sent, 0);
const before = predicted.sample(out, 1, 0);
assert.equal(out.x, 34);
predicted.reconcile(10, 0, 65535);
assert.equal(predicted.x, 27);
assert.equal(predicted.pending, 1);
close(predicted.sample(out, 1, 0), before);
assert.equal(out.x, 34);
for (let n = 0; n < 70; n++) predicted.sample(out, 1, 1 / 60);
assert.equal(out.x, 27);

const wall = { x: 4_612_500, z: -1_755_000 };
for (let n = 0; n < 90; n++) navigation.advance(wall, 17, 0);
assert.ok(wall.x >= 4_613_200 && wall.x < 4_613_400);
assert.ok(navigation.free(wall.x, wall.z));

console.log("Guest prediction, packet jitter, distance, sequence wrap and world collision passed.");
