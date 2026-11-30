import assert from "node:assert/strict";
import test from "node:test";
import { FrameSamples, OrbitCamera, radialStick } from "@game-engine/web";

test("orbit camera clamps pitch, limits zoom, and settles independently of frame rate", () => {
  const camera = new OrbitCamera({ initialPitch: 0.31 });
  camera.orbit(Math.PI / 2, 10);
  assert.equal(camera.zoom, 1);
  camera.magnify(10);
  assert.equal(camera.zoom, 1.65);
  for (let i = 0; i < 60; i++) camera.update(1 / 60);
  const sixty = camera.yaw;
  assert.equal(camera.pitch, Math.PI / 2);
  const other = new OrbitCamera({ initialPitch: 0.31 });
  other.orbit(Math.PI / 2, 10);
  for (let i = 0; i < 120; i++) other.update(1 / 120);
  assert.ok(Math.abs(sixty - other.yaw) < 1e-12);
  other.resetOrientation();
  other.update(1);
  assert.equal(other.pitch, 0.31);
  assert.ok(other.settled());
});

test("radial stick applies a dead zone and preserves the travel bound", () => {
  assert.deepEqual(radialStick(0, 0, 10), {
    offsetX: 0,
    offsetY: 0,
    x: 0,
    y: 0,
  });
  const diagonal = radialStick(10, 10, 10);
  assert.ok(Math.hypot(diagonal.offsetX, diagonal.offsetY) <= 10.000001);
  assert.ok(Math.abs(diagonal.x - diagonal.y) < 1e-12);
  assert.equal(radialStick(0.5, 0, 10).x, 0);
  assert.ok(Math.abs(radialStick(5.65, 0, 10).x - 0.5) < 1e-12);
  assert.equal(radialStick(3, 4, 10, 0.13, diagonal), diagonal);
  assert.throws(() => radialStick(0, 0, 0), RangeError);
});

test("frame samples expose rolling P95 and FPS diagnostics", () => {
  const samples = new FrameSamples(3, 100);
  samples.push(10, 4, true);
  samples.push(20, 8, true);
  assert.equal(samples.push(30, 12, false), false);
  assert.equal(samples.push(40, 16, true, 2), true);
  assert.deepEqual(samples.report(), {
    samples: 3,
    fps: 30,
    frameP95Ms: 40,
    drawP95Ms: 16,
    discardedSteps: 2,
  });
  samples.resetRate();
  assert.equal(samples.report().fps, null);
  assert.equal(samples.report().samples, 3);
});
