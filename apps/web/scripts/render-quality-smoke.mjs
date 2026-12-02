import assert from "node:assert/strict";
import { BufferAttribute, BufferGeometry } from "three";
import { decodeVideoSettings, defaultVideoSettings, encodeVideoSettings, videoGroups } from "../src/video-settings.js";
import { createRenderQuality, renderDevice } from "../src/world/render-quality.js";
import { trackGeometryResidency } from "../src/world/geometry-residency.js";

{
  const renderer = {
    domElement: new EventTarget(), renderBufferDirect() {}, getContext: () => ({ isContextLost: () => false }),
  };
  const residency = trackGeometryResidency(renderer, 60);
  const makeGeometry = (array) => new BufferGeometry().setAttribute("position", array);
  const attribute = () => new BufferAttribute(new Float32Array(9), 3);
  const old = makeGeometry(attribute());
  const shared = attribute();
  const nearby = makeGeometry(shared);
  const distant = makeGeometry(shared);
  const draw = (geometry) => renderer.renderBufferDirect(null, null, geometry);
  const now = performance.now();
  residency.beginFrame(now);
  draw(old);
  draw(nearby);
  draw(distant);
  assert.equal(residency.stats().residentBytes, 72);
  residency.beginFrame(now + 16_000);
  draw(nearby);
  residency.sweep();
  assert.equal(residency.stats().residentBytes, 36);
  assert.equal(residency.stats().releases, 1);
  assert.equal(residency.stats().geometries, 2);
  assert.equal(old.getAttribute("position").count, 3);

  draw(old);
  assert.equal(residency.stats().residentBytes, 72);
  distant.dispose();
  assert.equal(residency.stats().geometries, 2);
  residency.beginFrame(now + 78_000);
  draw(old);
  residency.sweep();
  assert.equal(residency.stats().residentBytes, 36);
  assert.equal(residency.stats().releasedBytes, 72);
  renderer.domElement.dispatchEvent(new Event("webglcontextrestored"));
  assert.equal(residency.stats().residentBytes, 0);
  assert.equal(residency.stats().geometries, 0);
  draw(old);
  assert.equal(residency.stats().residentBytes, 36);
}

for (const mobile of [false, true]) {
  const applied = [];
  const quality = createRenderQuality(mobile, (...level) => applied.push(level));
  const initial = quality.snapshot();
  quality.update(.9);
  assert.equal(quality.snapshot().level, 0);
  quality.resetSamples();
  for (let n = 0; n < 64; n++) quality.update(.033);
  const reduced = quality.snapshot();
  assert.equal(reduced.level, 1);
  assert.ok(reduced.scale <= initial.scale);
  for (const flag of ["refraction", "clouds", "shafts", "bloom", "ao"]) {
    assert.ok(!reduced.profile[flag] || initial.profile[flag], `Lowering quality enabled ${flag}`);
  }
  quality.update(.4);
  quality.update(.38);
  assert.equal(quality.snapshot().level, 1);
  quality.update(.43);
  assert.deepEqual(applied.at(-1), [3, .43]);
  for (let n = 0; n < 5500; n++) quality.update(1 / 60);
  assert.equal(quality.snapshot().level, 0);
  for (let n = 0; n < 3; n++) quality.update(.1);
  assert.deepEqual(applied.at(-1), [3, .43]);
  quality.startLow(true);
  for (let n = 0; n < 3200; n++) quality.update(1 / 60);
  assert.equal(quality.snapshot().detail, 3);
  assert.equal(quality.snapshot().auto, false);

  for (const [preset, scale] of [["low", .5], ["balanced", .75], ["high", 1]]) {
    quality.configure({ preset });
    const fixed = quality.snapshot();
    assert.equal(fixed.preset, preset);
    assert.equal(fixed.scale, scale);
    assert.equal(fixed.auto, false);
    for (let n = 0; n < 100; n++) quality.update(.033);
    for (let n = 0; n < 3; n++) quality.update(.1);
    assert.deepEqual(quality.snapshot(), fixed);
  }

  quality.configure({ preset: "auto", resolution: "75", bloom: "off" });
  assert.equal(quality.snapshot().auto, true);
  assert.equal(quality.snapshot().level, 0);
  for (let n = 0; n < 2; n++) quality.update(.1);
  assert.equal(quality.snapshot().level, 0);
  quality.update(.1);
  assert.equal(quality.snapshot().level, 4);
  assert.equal(quality.snapshot().scale, .75);
  assert.equal(quality.snapshot().profile.bloom, false);

  quality.configure(defaultVideoSettings);
  assert.equal(quality.snapshot().level, 4);
  assert.equal(quality.snapshot().scale, .43);
}

{
  const quality = createRenderQuality(true, () => {});
  // 120 Hz with every sixth frame taking 30 ms still averages below 16.7 ms.
  for (let i = 0; i < 270; i++) quality.update(i % 6 === 0 ? .030 : 1 / 120);
  assert.ok(quality.snapshot().level > 0);
  const lowered = quality.snapshot().level;
  for (let i = 0; i < 1800; i++) quality.update(1 / 60, .014);
  assert.equal(quality.snapshot().level, lowered);
  for (let i = 0; i < 1500; i++) quality.update(1 / 60, .004);
  assert.equal(quality.snapshot().level, 0);
}

const choices = Object.values(videoGroups).flat();
const lastOptions = Object.fromEntries(choices.map(([id, , options]) => [id, options.at(-1)[0]]));
const encoded = encodeVideoSettings(lastOptions);
assert.equal(encoded.length, 14);
assert.deepEqual(decodeVideoSettings(encoded), lastOptions);
assert.deepEqual(decodeVideoSettings(new Uint8Array(14)), defaultVideoSettings);
assert.equal(decodeVideoSettings(encoded.subarray(1)), null);
for (const [index, [, , options]] of choices.entries()) {
  const invalid = encoded.slice();
  invalid[index] = options.length;
  assert.equal(decodeVideoSettings(invalid), null);
}

const gl = (name) => ({ getParameter: () => name, getExtension: () => null });
assert.equal(renderDevice(gl("ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device))")).software, true);
assert.equal(renderDevice(gl("Mali-G610 MC6")).software, false);
assert.equal(renderDevice(gl("WebKit WebGL")).software, false);
console.log("Automatic quality, manual levels, WebGL detection and geometry residency passed.");
