import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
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

  const { ValleyAvatarRig } = await loader.ssrLoadModule("/apps/web/src/avatar/valley-rig.ts");
  const bytes = await readFile(new URL("../apps/asset-lab/src/assets/motion/painted-valley-clips.glb", import.meta.url));
  const { scene, animations } = await new GLTFLoader().parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), "",
  );
  const modelScale = 1.94 / 20.4;
  for (const [clip, speed, expectedStride] of [["Walk", 0.72, 0.985], ["Run", 5, 2.599]]) {
    for (const hz of [30, 60, 120]) {
      const rig = new ValleyAvatarRig(scene, animations);
      rig.sample(clip, 133, 0, 1, 0, true, true, 0, 0);
      const duration = rig.duration;
      const metresPerCycle = rig.cycleDistance * modelScale;
      assert.ok(Math.abs(metresPerCycle - expectedStride) < 0.001, `${clip} fitted stride ${metresPerCycle}`);
      assert.equal(rig.time, 0);
      let cycles = 0;
      const dt = 1 / hz;
      for (let i = 1; i <= 2 * hz; i++) {
        const before = rig.time / duration;
        rig.sample(clip, 133 + i * dt, dt, 1, 0, true, false, 0, speed * dt / modelScale);
        cycles += (rig.time / duration - before + 1) % 1;
      }
      assert.ok(Math.abs(cycles * metresPerCycle - speed * 2) < 1e-8, `${clip} stride drift at ${hz} Hz`);
      const stopped = rig.time;
      rig.sample(clip, 136, dt, 1, 0, true, false, 0, 0);
      assert.ok(Math.abs(rig.time - stopped) < 1e-9, `${clip} stepped with no displacement`);
      rig.dispose();
    }
  }
  console.log("Painted Valley clip travel matches avatar displacement at 30/60/120 Hz.");
} finally {
  await loader.close();
}
