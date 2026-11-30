import assert from "node:assert/strict";
import test from "node:test";
import {
  ballisticHeight,
  decayFactor,
  fallTime,
  gravityFromApex,
  smoothstep,
} from "../src/math.ts";
import { createVisualRandom } from "../src/random.ts";

test("smoothstep clamps values and eases across the interval", () => {
  assert.equal(smoothstep(0, 1, -1), 0);
  assert.equal(smoothstep(0, 1, 0), 0);
  assert.equal(smoothstep(0, 1, 0.5), 0.5);
  assert.equal(smoothstep(0, 1, 1), 1);
  assert.equal(smoothstep(0, 1, 2), 1);
});

test("exponential decay is stable when a time interval is split", () => {
  const whole = decayFactor(0.4, 3);
  const half = decayFactor(0.2, 3);
  assert.ok(Math.abs(whole - half ** 2) < 1e-12);
  assert.equal(decayFactor(-1, 3), Math.exp(3));
});

test("ballistic helpers preserve the configured apex and fall time", () => {
  const gravity = gravityFromApex(9, 1.4);
  assert.ok(Math.abs(ballisticHeight(0, (gravity * 1.4) / 2, gravity, 0.7) - 9) < 1e-12);
  assert.ok(Math.abs(fallTime(9, gravity) - 0.7) < 1e-12);
});

test("visual random streams retain the existing generator sequence", () => {
  assert.equal(createVisualRandom(123)(), 0.2837369213812053);
  const first = createVisualRandom(123);
  const second = createVisualRandom(123);
  for (let i = 0; i < 8; i++) assert.equal(first(), second());
  assert.notEqual(createVisualRandom(123)(), createVisualRandom(124)());
});
