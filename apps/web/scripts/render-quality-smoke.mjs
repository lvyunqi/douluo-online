import assert from "node:assert/strict";
import { createRenderQuality, renderDevice } from "../src/world/render-quality.js";

for (const mobile of [false, true]) {
  const applied = [];
  const quality = createRenderQuality(mobile, (...level) => applied.push(level));
  quality.update(.9);
  assert.equal(quality.snapshot().level, 0);
  quality.resetSamples();
  for (let n = 0; n < 64; n++) quality.update(.033);
  assert.equal(quality.snapshot().detail, 1);
  quality.update(.4);
  quality.update(.38);
  assert.equal(quality.snapshot().detail, 1);
  quality.update(.43);
  assert.deepEqual(applied.at(-1), [3, .43]);
  for (let n = 0; n < 3200; n++) quality.update(1 / 60);
  assert.equal(quality.snapshot().level, 0);
  for (let n = 0; n < 3; n++) quality.update(.1);
  assert.deepEqual(applied.at(-1), [3, .43]);
  quality.startLow(true);
  for (let n = 0; n < 3200; n++) quality.update(1 / 60);
  assert.equal(quality.snapshot().detail, 3);
  assert.equal(quality.snapshot().auto, false);
}

const gl = (name) => ({ getParameter: () => name, getExtension: () => null });
assert.equal(renderDevice(gl("ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device))")).software, true);
assert.equal(renderDevice(gl("Mali-G610 MC6")).software, false);
assert.equal(renderDevice(gl("WebKit WebGL")).software, false);
console.log("Long-frame recovery, fixed low settings and WebGL renderer detection passed.");
