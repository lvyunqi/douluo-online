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
  const { uForestDepth, uOutgoingForestDepth, uShadowBlend, uShadowStrength } =
    shadow.uniforms;
  const wind = new Vector2();
  let target = null;
  const gl = {
    getRenderTarget: () => target,
    setRenderTarget: (next) => (target = next),
    render: (stage) => {
      assert.ok(stage.overrideMaterial);
      assert.ok(target?.depthTexture);
    },
  };
  const frame = (ms, angle, altitude = 0.7, shafts = false) => {
    const key = new Vector3(Math.sin(angle), altitude, Math.cos(angle));
    shadow.capture(gl, scene, key.normalize(), wind, shafts, ms);
    assert.equal(target, null);
    assert.equal(scene.overrideMaterial, null);
  };

  uShadowStrength.value = 1;
  frame(0, 0);
  const first = uForestDepth.value;
  frame(500, 0.005);
  assert.equal(shadow.captures, 1);
  frame(900, 0.008);
  assert.equal(shadow.captures, 2);
  assert.equal(uOutgoingForestDepth.value, first);
  assert.notEqual(uForestDepth.value, first);
  assert.equal(uShadowBlend.value, 0);
  frame(980, 0.008);
  assert.equal(uShadowBlend.value, 0.15625);
  frame(1060, 0.008);
  assert.equal(uShadowBlend.value, 0.5);
  frame(1220, 0.008);
  assert.equal(uShadowBlend.value, 1);
  frame(1800, 0.008);
  assert.equal(shadow.captures, 2, "paused light and wind reuse the map");

  frame(1810, 0.016);
  assert.equal(uForestDepth.value, first, "the two targets alternate");
  assert.equal(uShadowBlend.value, 0);
  frame(1820, Math.PI);
  assert.equal(uShadowBlend.value, 1, "a time discontinuity skips blending");

  shadow.invalidate();
  frame(1830, 0, 0.2);
  assert.equal(uShadowBlend.value, 1);
  frame(2379, 0.005, 0.2);
  assert.equal(shadow.captures, 5);
  frame(2380, 0.005, 0.2);
  assert.equal(shadow.captures, 6, "low light can update at 550 ms");

  uShadowStrength.value = 0;
  frame(2390, 0.005, 0.2);
  assert.equal(shadow.captures, 6);
  frame(2400, 0.005, 0.2, true);
  assert.equal(shadow.captures, 7, "light shafts can drive the shared pass");
  assert.equal(uShadowBlend.value, 1, "reenabling effects skips stale history");
  console.log("Forest shadow cadence, interpolation, and invalidation passed.");
} finally {
  await vite.close();
}
