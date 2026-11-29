import assert from "node:assert/strict";
import {
  DampedSpring,
  StrandMotion,
  prepareChain,
} from "../apps/web/src/secondary-motion.ts";

const shape = {
  nodes: [
    [0, 2, 0],
    [0.4, 1, 0],
    [0.7, 0, 0.3],
    [1, -1, 0.6],
  ],
  stiffness: 18,
  damping: 6,
};
function run(hz) {
  const rest = prepareChain(shape);
  const chain = new StrandMotion(rest),
    angle = new DampedSpring();
  for (let i = 0; i < hz; i++) {
    chain.advance(1 / hz, 18, -10, 4);
    angle.step(0.8, 9, 1 / hz);
  }
  assert.deepEqual([...chain.positions.slice(0, 3)], shape.nodes[0]);
  for (let i = 1; i < shape.nodes.length; i++) {
    const length = (get) =>
      Math.hypot(...[0, 1, 2].map((k) => get(i, k) - get(i - 1, k)));
    const rest = length((j, k) => shape.nodes[j][k]);
    assert(
      Math.abs(rest - length((j, k) => chain.positions[3 * j + k])) < 0.00001,
    );
  }
  const end = [...chain.positions, angle.value];
  assert(Math.abs(end[9] - shape.nodes[3][0]) > 0.05);
  chain.reset();
  assert.deepEqual(chain.positions, Float32Array.from(shape.nodes.flat()));
  chain.advance(30, 18, -10, 4);
  assert(chain.positions.every(Number.isFinite));
  const bounded = new StrandMotion(rest);
  bounded.advance(4 / 60, 18, -10, 4);
  assert.deepEqual(chain.positions, bounded.positions);
  return end;
}
const reference = run(60);
for (const hz of [30, 90, 120, 144]) {
  const end = run(hz);
  assert(
    end.every((v, i) => Math.abs(v - reference[i]) < 1e-6),
    `pose diverged at ${hz} Hz`,
  );
}
console.log(
  "Pinned root, fixed edge lengths, refresh-rate equivalence, reset and bounded catch-up passed.",
);
