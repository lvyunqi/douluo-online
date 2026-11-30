import assert from "node:assert/strict";
import { createServer } from "vite";

const loader = await createServer({
  configFile: false,
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});

const turn = Math.PI * 2;
const phaseAdvance = (from, to) => (to - from + turn) % turn;
const difference = (a, b) => a.reduce((max, value, i) => Math.max(max, Math.abs(value - b[i])), 0);

try {
  const { HeroMotion } = await loader.ssrLoadModule("/apps/web/src/hero-motion.ts");
  const { HeroPreview } = await loader.ssrLoadModule("/apps/asset-lab/src/hero-preview.ts");
  const results = [];
  for (const hz of [30, 60, 120]) {
    const rig = new HeroMotion();
    const preview = new HeroPreview(rig);
    const dt = 1 / hz;
    let frame = 0, timeOffset = 0;
    const tick = (action, step = dt, reset = false, heading = 0) => {
      if (step > 0) frame++;
      preview.sample({ seconds: timeOffset + frame * dt, dt: step, reset }, "female", action, heading);
    };
    tick("walk", 0, true);
    let phases = 0, maxStep = 0;
    for (let i = 0; i < 8 * hz; i++) {
      const before = rig.phase;
      tick(i < 5 * hz ? "walk" : "run");
      const advance = phaseAdvance(before, rig.phase);
      assert.ok(advance > 0 && advance < 11 * dt, `phase snapped at frame ${frame}/${hz}: ${advance}`);
      phases += advance;
      maxStep = Math.max(maxStep, advance);
    }
    assert.equal(rig.action, "run");
    const beforeGesture = rig.matrices.slice();
    tick("jump", 0);
    assert.deepEqual(rig.matrices, beforeGesture);
    tick("jump");
    assert.ok(difference(rig.matrices, beforeGesture) < 0.7, "jump entry snapped");
    for (let i = 0; i < Math.round(hz * 0.33); i++) tick("jump");
    assert.ok(preview.lift > 5);
    const airLift = preview.lift;
    tick("strike", 0);
    assert.equal(preview.lift, airLift);
    tick("strike");
    assert.ok(preview.lift > airLift * 0.8, "canceling the jump snapped to the ground");
    for (let i = 0; i < hz * 2; i++) tick("strike");
    assert.equal(preview.lift, 0);
    assert.equal(rig.action, "idle");

    frame = 0;
    timeOffset = 86_399.25;
    tick("walk", 0, true);
    const expected = rig.matrices.slice();
    timeOffset = 2;
    tick("walk", 0, true);
    timeOffset = 86_399.25;
    tick("walk", 0, true);
    assert.deepEqual(rig.matrices, expected);
    results.push({ hz, cycles: phases / turn, maxPhaseStep: maxStep });
  }
  assert.ok(Math.abs(results[0].cycles - results[2].cycles) < 0.05);
  console.log("Avatar continuity at 30/60/120 Hz:", results);
} finally {
  await loader.close();
}
