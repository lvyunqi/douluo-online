import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { FixedStepAccumulator } from "@worldforge/web";
import { GuestPrediction, GuestTrail, SnapshotClock, TICK_MS } from "../src/world/guest-motion.js";
import { GuestNavigation } from "../src/world/guest-navigation.js";
import { ValleyLocomotion, valleyPace } from "../../../demo/apps/web/src/avatar/valley-gait.ts";

const walls = await Promise.all(["majo-walls", "district-walls"].map(async (name) => {
  const bytes = await readFile(new URL(`../../../crates/east-gate/map/${name}.bin`, import.meta.url));
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}));
const navigation = new GuestNavigation(walls);
const flat = new GuestNavigation([]);
const out = {};
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} != ${b}`);

for (const hz of [10, 30, 60, 144]) {
  const gait = new ValleyLocomotion();
  const dt = 1 / hz;
  function hold(strength, seconds, speed) {
    let peak = 0;
    for (let i = 0; i < Math.ceil(hz * seconds); i++)
      peak = Math.max(peak, gait.update(dt, (speed ?? gait.movementPace(strength) * 5) * dt, strength).lift);
    return peak;
  }
  hold(.04, .3);
  assert.equal(gait.pose.mode, "idle");
  hold(.26, .6);
  assert.equal(gait.pose.mode, "walk");
  assert.ok(gait.pose.speed < .7);
  hold(.54, .6);
  assert.equal(gait.pose.mode, "walk");
  hold(.70, .6);
  assert.equal(gait.pose.mode, "walk");
  const walkRunBlend = gait.pose.runBlend;
  hold(.72, .6);
  assert.equal(gait.pose.mode, "run");
  assert.ok(gait.pose.runBlend > walkRunBlend && gait.pose.runBlend < 1);
  hold(.68, .6);
  assert.equal(gait.pose.mode, "run");
  hold(.64, .6);
  assert.equal(gait.pose.mode, "walk");
  assert.equal(hold(1, 1.2), 0);
  assert.equal(gait.jumps, 0);
  assert.equal(gait.pose.mode, "run");
  close(gait.pose.speed, 5);
  assert.ok(gait.startJump());
  assert.ok(hold(1, .4) > .6);
  assert.equal(gait.pose.mode, "run");
  close(gait.movementPace(1), 1);
  hold(.9, .6);
  assert.equal(gait.pose.mode, "run");
  hold(1, .4, 0);
  assert.equal(gait.pose.mode, "idle");
  assert.ok(gait.pose.blend < .01);
  assert.equal(hold(1, .8), 0);
  assert.equal(gait.pose.mode, "run");
  assert.ok(gait.startJump());
  hold(1, 1.3);
  assert.equal(gait.pose.mode, "run");
  const leadStart = gait.jumps;
  const leads = [];
  for (const strength of [1, 1, 0]) {
    if (strength === 0) hold(strength, .4);
    const takeoffPhase = gait.pose.phase;
    assert.ok(gait.startJump());
    assert.equal(gait.startJump(), false);
    let peak = 0, landed = false, landingDistance = 0;
    let descentSpeed = 0, nearGroundSpeed = 0;
    let previousLift = 0;
    const takeoffDistance = gait.distance;
    for (let frame = 0; frame <= Math.ceil(hz * 1.12); frame++) {
      const pose = gait.update(dt, gait.movementPace(strength) * 5 * dt, strength);
      peak = Math.max(peak, pose.lift);
      const phase = pose.jump?.phase;
      if (phase > .86 && phase < .96) descentSpeed = Math.max(descentSpeed, (previousLift - pose.lift) / dt);
      if (phase > .97 && phase < 1) nearGroundSpeed = Math.max(nearGroundSpeed, (previousLift - pose.lift) / dt);
      previousLift = pose.lift;
      if (pose.jump?.phase < 1) assert.equal(pose.phase, takeoffPhase);
      if (pose.jump?.phase === 1) {
        assert.equal(pose.lift, 0);
        if (!landed && strength) {
          leads.push(pose.jump.lead);
          assert.equal(pose.phase, pose.jump.lead * .5);
          landingDistance = gait.distance - takeoffDistance - 5 * dt;
        }
        landed = true;
      }
    }
    assert.ok(landed && (strength ? peak >= .94 && peak <= .96 : peak >= .38 && peak <= .40));
    if (strength) {
      assert.ok(landingDistance >= 4.15 && landingDistance <= 4.2 + 5 * dt);
      if (hz >= 60) assert.ok(nearGroundSpeed > 0 && nearGroundSpeed < descentSpeed);
    }
    assert.equal(gait.canJump, true);
    assert.equal(gait.pose.jump, undefined);
    assert.equal(gait.pose.mode, strength ? "run" : "idle");
  }
  assert.deepEqual(leads, [leads[0], 1 - leads[0]]);
  assert.equal(gait.jumps, leadStart + 3);

  const immediate = new ValleyLocomotion();
  assert.ok(immediate.startJump());
  let landed = false;
  for (let frame = 0; frame <= Math.ceil(hz * 1.2); frame++) {
    const pose = immediate.update(dt, 0, 0);
    if (pose.jump?.phase < 1) assert.equal(immediate.startJump(), false);
    if (pose.jump?.phase === 1) {
      landed = true;
      assert.equal(immediate.canJump, true);
      assert.ok(immediate.startJump());
      assert.equal(immediate.jumps, 2);
      const takeoff = immediate.update(dt, 0, 0);
      assert.equal(takeoff.jump?.phase, 0);
      assert.equal(immediate.canJump, false);
      assert.equal(immediate.startJump(), false);
      break;
    }
  }
  assert.equal(landed, true);

  assert.ok(gait.startJump(.2));
  assert.ok(gait.update(dt, 0, 0).lift > .3);
  gait.update(dt, 0, 0, true);
  assert.equal(gait.pose.mode, "idle");
  assert.equal(gait.pose.lift, 0);
  assert.equal(gait.distance, 0);
  assert.equal(gait.canJump, true);

  const takeStep = (strength, seconds, blocked = false) => {
    for (let n = 0; n < Math.ceil(hz * seconds); n++) {
      gait.update(dt, blocked ? 0 : gait.movementPace(strength) * 5 * dt, strength);
    }
  };
  for (const effort of [.26, .65]) {
    takeStep(effort, .4);
    assert.equal(gait.pose.mode, "walk");
    assert.ok(gait.startJump());
    takeStep(effort, .3);
    close(gait.movementPace(effort), valleyPace(effort));
    takeStep(effort, .95);
    assert.equal(gait.pose.mode, "walk");
    assert.ok(gait.pose.speed < 2);
    const released = effort === .26 ? 0 : .44;
    close(gait.movementPace(released), valleyPace(released));
    takeStep(released, .33);
    close(gait.movementPace(effort), valleyPace(effort));
  }

  takeStep(0, .3);
  assert.ok(gait.startJump());
  takeStep(0, .2);
  takeStep(.65, .9);
  assert.equal(gait.pose.mode, "walk");
  close(gait.movementPace(.65), valleyPace(.65));

  assert.ok(gait.startJump());
  takeStep(.65, .25);
  takeStep(.65, 1, true);
  assert.equal(gait.pose.mode, "idle");
  close(gait.movementPace(.65), valleyPace(.65));

  const peer = new ValleyLocomotion();
  const peerStep = (speed, seconds) => {
    for (let n = 0; n < Math.ceil(hz * seconds); n++) peer.update(dt, speed * dt);
  };
  peerStep(1.65, .65);
  assert.equal(peer.pose.mode, "walk");
  peerStep(2.3, .65);
  assert.equal(peer.pose.mode, "walk");
  peerStep(2.5, .65);
  assert.equal(peer.pose.mode, "run");
  peerStep(3, .2);
  assert.ok(peer.startJump());
  peerStep(3, .6);
  assert.equal(peer.pose.mode, "run");
  peerStep(4.8, .5);
  assert.equal(peer.pose.mode, "run");
  peerStep(1.8, .5);
  assert.equal(peer.pose.mode, "walk");
  peer.update(dt, 0, undefined, true);
  peerStep(4.8, .65);
  assert.equal(peer.pose.mode, "run");
}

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
    trail.sample(out, clock.sample(now), dt);
    if (now > 500 && now < 2900)
      assert.ok(Math.abs((out.x - lastRemote) * 10 / dt - 5.1) < .12);
    lastRemote = out.x;
  }
  assert.equal(player.x, 17 * expectedSteps);
  close(lastDistance, player.x / 100);
}

// At 10 FPS, every display frame still predicts three commands without
// waiting for acknowledgments from a high-latency connection.
for (const rtt of [328, 800, 1500]) {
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
        if (seq % 3 === 0) delayedAcks.push({ at: now + rtt, seq, x: 17 * seq });
        return true;
      });
    }
    close(slowDisplay.sample(out, alpha, .1), (slowDisplay.sent - 1 + alpha) * .17);
    assert.ok(slowDisplay.pending <= 3 * Math.ceil(rtt / 100));
    assert.equal(slowDisplay.offsetX, 0);
  }
  assert.equal(slowDisplay.sent, 90);
}

// Ordered packet delivery after a stall cannot skip the intervening path.
const lateClock = new SnapshotClock(), lateTrail = new GuestTrail();
const lateFrames = [];
for (let tick = 0; tick <= 180; tick += 3) {
  const ms = tick * TICK_MS;
  const blockedUntil = ms >= 1500 && ms <= 1810 ? 1810 : ms;
  lateFrames.push({ tick, at: blockedUntil + 164 });
}
let previousRemote = 0, maxDelay = 0, resumed = false;
for (let frame = 1; frame <= 420; frame++) {
  const frameMs = 1000 / 60;
  const now = frame * frameMs;
  while (lateFrames[0]?.at <= now) {
    const { tick, at } = lateFrames.shift();
    lateTrail.push(tick * 17, 0, lateClock.push(tick, at));
  }
  if (now < 164) continue;
  lateTrail.sample(out, lateClock.sample(now), frameMs);
  const delta = out.x - previousRemote;
  assert.ok(delta >= 0 && delta <= 5.1 * frameMs * .1 * 1.2 + 1e-8, `Jitter recovery step: ${delta}`);
  if (now < 1600) assert.equal(lateClock.delay, 180);
  if (now > 2000 && delta > 0) resumed = true;
  previousRemote = out.x;
  maxDelay = Math.max(maxDelay, lateClock.delay);
}
assert.equal(maxDelay, 380);
assert.equal(resumed, true);
close(out.x, 180 * 17);

const idle = new GuestTrail();
idle.push(0, 0, 0);
idle.sample(out, 0, 1000 / 60);
idle.push(51, 0, 10100);
idle.sample(out, 10050, 1000 / 60);
close(out.x, 10.2);
assert.equal(idle.push(10000, 0, 10200), true);
idle.sample(out, 10060, 1000 / 60);
assert.equal(out.x, 10000);

// Peers moving must not repeatedly replay our outstanding commands. A
// correction with the same acknowledgment but a different base still counts.
{
  let advances = 0;
  const counted = new GuestPrediction({ advance(p, dx, dz) {
    advances++;
    flat.advance(p, dx, dz);
  } });
  counted.reset(0, 0, 0);
  counted.step(127, 0, () => true);
  for (let i = 0; i < 12; i++) counted.reconcile(0, 0, 0);
  assert.equal(advances, 1);
  counted.reconcile(4, 0, 0);
  assert.equal(advances, 2);
  assert.equal(counted.x, 21);
}

const predicted = new GuestPrediction(flat);
predicted.reset(0, 0, 65534);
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
predicted.reset(5000, -3000, 0);
assert.equal(predicted.pending, 0);
assert.equal(predicted.sample(out, .5, 0), 0);
assert.deepEqual(out, { x: 5000, z: -3000 });
predicted.step(127, 0, (seq) => {
  assert.equal(seq, 1);
  return true;
});
assert.equal(predicted.reconcile(5017, -3000, 1), false);
assert.equal(predicted.pending, 0);

const wall = { x: 4_612_500, z: -1_755_000 };
for (let n = 0; n < 90; n++) navigation.advance(wall, 17, 0);
assert.ok(wall.x >= 4_613_200 && wall.x < 4_613_400);
assert.ok(navigation.free(wall.x, wall.z));

// Authored scenery centers in map centimeters. Each path starts 3 m away.
for (const [name, x, z, dx, dz] of [
  ["tree trunk", 724, 6812, 0, 15],
  ["boulder", -51059, -4014, 15, 0],
  ["dry-stone wall", 17113, -4540, 14, 5],
  ["wood fence", 12502, -11384, -4, 14],
  ["hay bale", -17206, -10079, 15, 0],
  ["farm cart", 19480, 106819, 15, 0],
]) {
  assert.ok(!navigation.free(x, z), name);
  for (const side of [-1, 1]) {
    const pos = { x: x + side * dx * 20, z: z + side * dz * 20 };
    assert.ok(navigation.free(pos.x, pos.z), name);
    for (let step = 0; step < 40; step++) navigation.advance(pos, -side * dx, -side * dz);
    assert.ok(side * ((pos.x - x) * dx + (pos.z - z) * dz) > 0, name);
    assert.ok(navigation.free(pos.x, pos.z), name);
  }
}

const farmGate = { x: -29515, z: -6473 };
assert.ok(!navigation.free(-29777, -6873) && !navigation.free(-29053, -6633));
for (let step = 0; step < 40; step++) navigation.advance(farmGate, 5, -14);
assert.deepEqual(farmGate, { x: -29315, z: -7033 });

console.log("Guest prediction, packet jitter, gait changes, distance, sequence wrap and world collision passed.");
