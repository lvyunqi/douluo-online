import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Matrix4, Quaternion, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createServer } from "vite";

// Run in CI. Source loading here compiles TypeScript through Vite.
const loader = await createServer({
  configFile: false,
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});

try {
  const { ValleyAvatarRig } = await loader.ssrLoadModule("/apps/web/src/avatar/valley-rig.ts");
  const bytes = await readFile(new URL("../apps/asset-lab/src/assets/motion/painted-valley-clips.glb", import.meta.url));
  const asset = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), "");
  const rig = new ValleyAvatarRig(asset.scene, asset.animations);
  const matrix = new Matrix4();
  const pelvis = new Quaternion(), chest = new Quaternion(), relative = new Quaternion();
  const up = new Vector3(), forward = new Vector3();
  const degrees = 180 / Math.PI;
  const difference = (a, b) => a.reduce((max, value, i) => Math.max(max, Math.abs(value - b[i])), 0);
  const posture = () => {
    pelvis.setFromRotationMatrix(matrix.fromArray(rig.matrices, 0));
    chest.setFromRotationMatrix(matrix.fromArray(rig.matrices, 16));
    relative.copy(pelvis).invert().multiply(chest);
    up.set(0, 1, 0).applyQuaternion(relative);
    const bend = Math.atan2(up.z, up.y) * degrees;
    forward.set(0, 0, 1).applyQuaternion(pelvis);
    forward.y = 0;
    forward.normalize();
    up.set(0, 1, 0).applyQuaternion(chest);
    return { bend, lean: Math.atan2(up.dot(forward), up.y) * degrees };
  };

  const results = {};
  for (const clip of asset.animations) {
    let maximumBend = 0, maximumLean = 0;
    for (let i = 0; i < 64; i++) {
      const time = clip.duration * (i + .5) / 64;
      rig.sample(clip.name, time, 0, 1, 0, true, true, 0);
      assert.ok(rig.matrices.every(Number.isFinite), clip.name);
      for (let joint = 0; joint < rig.matrices.length / 16; joint++) {
        assert.ok(Math.abs(matrix.fromArray(rig.matrices, joint * 16).determinant() - 1) < 2e-5, `${clip.name} rigid joint ${joint}`);
      }
      const { bend, lean } = posture();
      maximumBend = Math.max(maximumBend, Math.abs(bend));
      maximumLean = Math.max(maximumLean, Math.abs(lean));
    }
    if (!clip.name.startsWith("Jump_")) {
      assert.ok(maximumBend < 13, `${clip.name} spine flexion ${maximumBend}`);
      assert.ok(maximumLean < 22, `${clip.name} torso pitch ${maximumLean}`);
    }
    results[clip.name] = { bend: +maximumBend.toFixed(3), lean: +maximumLean.toFixed(3) };
  }

  // A seek must not depend on the prior action or quaternion hemisphere.
  rig.sample("Sprint", .31, 0, 1, .4, true, true, .8);
  const expected = rig.matrices.slice();
  rig.sample("Idle_Tired", 2.5, 0, 1, -.4, true, true, 1);
  rig.sample("Sprint", .31, 0, 1, .4, true, true, .8);
  assert.deepEqual(rig.matrices, expected);

  for (const hz of [30, 60, 120]) {
    for (const [from, to] of [["Idle", "Walk"], ["Walk", "Run"], ["Run", "Sprint"], ["Sprint", "Idle"], ["Idle_Tired", "Idle"], ["Run", "Jump_Start"]]) {
      rig.sample(from, .31, 0, 1, 0, true, true, 0);
      const outgoing = rig.matrices.slice();
      rig.sample(to, .31, 0, 1, 0, true, false, 0);
      assert.ok(difference(rig.matrices, outgoing) < 1e-5, `${from}/${to} snapped on entry`);
      let previous = new Quaternion().setFromRotationMatrix(matrix.fromArray(rig.matrices, 16));
      for (let i = 1; i <= hz; i++) {
        rig.sample(to, .31 + i / hz, 1 / hz, 1, 0, true, false, 0);
        const next = new Quaternion().setFromRotationMatrix(matrix.fromArray(rig.matrices, 16));
        assert.ok(previous.angleTo(next) < 12 / hz, `${from}/${to} abrupt chest motion at ${hz} Hz`);
        previous = next;
      }
    }
  }
  rig.dispose();
  console.log("Female posture, 33 clips and 30/60/120 Hz transitions", results);
} finally {
  await loader.close();
}
