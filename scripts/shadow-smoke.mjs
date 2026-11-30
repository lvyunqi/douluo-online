import assert from "node:assert/strict";
import { Scene, Vector2, Vector3 } from "three";
import { createServer } from "vite";

const vite = await createServer({
  configFile: false,
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
try {
  const { ForestShadow } = await vite.ssrLoadModule(
    "/apps/web/src/environment-shadows.ts",
  );
  const scene = new Scene();
  const shadow = new ForestShadow();
  const {
    uForestDepth,
    uFarShadowShift,
    uNearForestDepth,
    uNearShadowMatrix,
    uNearShadowSlope,
    uOutgoingForestDepth,
    uOutgoingShadowSlope,
    uNearShadowFocus,
    uShadowBlend,
    uShadowStrength,
  } = shadow.uniforms;
  const wind = new Vector2();
  let target = null;
  let selectedVolume = null;
  const rendered = [];
  const gl = {
    getRenderTarget: () => target,
    setRenderTarget: (next) => (target = next),
    render: (stage, camera) => {
      assert.ok(stage.overrideMaterial);
      assert.ok(target?.depthTexture);
      assert.ok(selectedVolume);
      assert.equal(target.width, camera.right === 530 ? 384 : 448);
      assert.equal(target.height, target.width);
      rendered.push(camera.right);
      selectedVolume = null;
    },
  };
  const frame = (ms, angle, { altitude = 0.7, shafts = false, x = 230 } = {}) => {
    const key = new Vector3(Math.sin(angle), altitude, Math.cos(angle));
    rendered.length = 0;
    shadow.capture(gl, scene, key.normalize(), wind, shafts, ms, x, 208, (volume) => {
      selectedVolume = volume;
    });
    assert.equal(target, null);
    assert.equal(scene.overrideMaterial, null);
    return rendered.slice();
  };

  uShadowStrength.value = 1;
  assert.deepEqual(frame(0, 0), [530, 192]);
  assert.equal(uFarShadowShift.value.length(), 0);
  assert.equal(uShadowBlend.value, 1);
  const first = uNearForestDepth.value;
  const initialSlope = uNearShadowSlope.value.clone();
  assert.deepEqual(frame(124, 0.001), []);
  assert.deepEqual(frame(125, 0.002), [192]);
  assert.ok(uFarShadowShift.value.x > 0, "far shadow moves between captures");
  assert.equal(uOutgoingForestDepth.value, first);
  assert.ok(uNearShadowSlope.value.x > initialSlope.x);
  assert.ok(uOutgoingShadowSlope.value.equals(initialSlope));
  assert.notEqual(uNearForestDepth.value, first);
  assert.equal(uShadowBlend.value, 0);
  frame(180, 0.002);
  assert.equal(uShadowBlend.value, 0.5);
  frame(235, 0.002);
  assert.equal(uShadowBlend.value, 1);
  assert.deepEqual(frame(250, 0.002), [], "paused light and wind reuse both maps");

  const lastMatrix = uNearShadowMatrix.value.clone();
  assert.deepEqual(frame(260, 0.002, { x: 239 }), [192]);
  assert.equal(uNearForestDepth.value, first, "the two local targets alternate");
  const shifted = uNearShadowMatrix.value;
  assert.notDeepEqual(shifted.toArray(), lastMatrix.toArray());
  for (const axis of [12, 13]) {
    const pixels = (shifted.elements[axis] - lastMatrix.elements[axis]) * 224;
    assert.ok(Math.abs(pixels - Math.round(pixels)) < 1e-8);
  }
  assert.deepEqual(uNearShadowFocus.value.toArray(), [239, 208]);
  assert.deepEqual(frame(271, 0.002, { x: 400 }), [192], "a teleport refreshes the local window");
  assert.equal(uShadowBlend.value, 1, "a teleport skips stale history");
  assert.ok(uOutgoingShadowSlope.value.equals(uNearShadowSlope.value));

  const far = uForestDepth.value;
  assert.deepEqual(frame(1799, 0.012, { x: 400 }), [192]);
  assert.deepEqual(frame(1800, 0.012, { x: 400 }), [530]);
  assert.equal(uFarShadowShift.value.length(), 0);
  assert.equal(uForestDepth.value, far, "the distant pass reuses its only target");
  assert.deepEqual(frame(1810, Math.PI, { x: 400 }), [530, 192]);
  assert.equal(uShadowBlend.value, 1, "a discontinuous light direction skips blending");

  shadow.invalidate();
  assert.deepEqual(frame(1900, 0, { altitude: 0.2 }), [530, 192]);
  assert.deepEqual(frame(2999, 0.012, { altitude: 0.2 }), [192]);
  assert.deepEqual(frame(3000, 0.012, { altitude: 0.2 }), [530], "long distant shadows use the shorter interval");
  const due = { altitude: 0.2, x: 230 };
  assert.deepEqual(frame(4260, 0.022, due), [530], "distant updates stay staggered even on slow frames");
  assert.deepEqual(frame(4270, 0.022, due), [192]);

  uShadowStrength.value = 0;
  assert.deepEqual(frame(4280, 0), []);
  assert.deepEqual(frame(4290, 0, { shafts: true }), [530, 192]);
  assert.equal(uShadowBlend.value, 1, "light shafts can reinitialize both maps");
  console.log("Local and distant shadow scheduling, window movement, and interpolation passed.");
} finally {
  await vite.close();
}
