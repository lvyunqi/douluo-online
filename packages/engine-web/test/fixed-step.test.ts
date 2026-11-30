import assert from "node:assert/strict";
import test from "node:test";
import { FixedStepAccumulator } from "../src/fixed-step.ts";

test("fixed-step accumulation reports simulation steps and interpolation", () => {
  const clock = new FixedStepAccumulator(20, 4);
  assert.deepEqual(clock.advance(10), {
    steps: 0,
    alpha: 0.5,
    droppedSteps: 0,
  });
  assert.deepEqual(clock.advance(10), {
    steps: 1,
    alpha: 0,
    droppedSteps: 0,
  });
});

test("fixed-step work is capped after a long frame", () => {
  const clock = new FixedStepAccumulator(20, 4);
  const buffer = { steps: 0, alpha: 0, droppedSteps: 0 };
  assert.equal(clock.advance(200, buffer), buffer);
  assert.deepEqual(buffer, {
    steps: 4,
    alpha: 0,
    droppedSteps: 6,
  });
});

test("fixed-step counts stay stable at common display refresh rates", () => {
  for (const refreshRate of [60, 120, 144]) {
    const clock = new FixedStepAccumulator(1000 / 30, 4);
    let steps = 0;
    for (let frame = 0; frame < refreshRate; frame++) {
      steps += clock.advance(1000 / refreshRate).steps;
    }
    assert.equal(steps, 30, `${refreshRate} Hz should advance 30 simulation steps`);
    assert.ok(clock.advance(0).alpha >= 0);
  }
});

test("reset and negative deltas do not leave stale simulation time", () => {
  const clock = new FixedStepAccumulator(20, 4);
  assert.deepEqual(clock.advance(-10), {
    steps: 0,
    alpha: 0,
    droppedSteps: 0,
  });
  clock.advance(10);
  clock.reset();
  assert.deepEqual(clock.advance(0), {
    steps: 0,
    alpha: 0,
    droppedSteps: 0,
  });
});

test("fixed-step configuration rejects invalid values", () => {
  assert.throws(() => new FixedStepAccumulator(0, 4), RangeError);
  assert.throws(() => new FixedStepAccumulator(20, 0), RangeError);
  assert.throws(() => new FixedStepAccumulator(20, 1.5), RangeError);
});
