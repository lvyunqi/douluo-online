import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { BufferAttribute, BufferGeometry, Matrix4, Box3, MeshLambertMaterial } from "three";
import { decodeVideoSettings, defaultVideoSettings, encodeVideoSettings, videoGroups } from "../src/video-settings.js";
import { createRenderQuality, renderDevice } from "../src/world/render-quality.js";
import { trackGeometryResidency } from "../src/world/geometry-residency.js";
import { addMaterialHook, hookMaterial } from "../src/reference/majo-world/core/mats.js";
import { createShrekArchitecture } from "../src/world/planet/shrek-architecture.js";
import { shrekLayout } from "../src/world/planet/shrek-layout.js";

// Compare every static cell on both driver paths, including packed attributes,
// local origins, triangle indices, shadow eligibility and owned GPU lifetimes.
function architectureCells(root) {
  const records = [];
  const matrix = new Matrix4(), box = new Box3();
  for (const mesh of root.children.filter(object => object.isMesh)) {
    const geometry = mesh.geometry;
    assert.ok(geometry.attributes.normal.array instanceof Int16Array);
    assert.ok(geometry.attributes.color.array instanceof Uint16Array);
    assert.equal(geometry.attributes.normal.normalized, true);
    assert.equal(geometry.attributes.color.normalized, true);
    assert.equal(mesh.material.vertexColors, true);
    for (let i = 0; i < (mesh.isBatchedMesh ? mesh.instanceCount : 1); i++) {
      let range;
      if (mesh.isBatchedMesh) {
        const id = mesh.getGeometryIdAt(i);
        range = mesh.getGeometryRangeAt(id);
        mesh.getMatrixAt(i, matrix);
        mesh.getBoundingBoxAt(id, box).applyMatrix4(matrix);
      } else {
        range = { vertexStart: 0, vertexCount: geometry.attributes.position.count,
          indexStart: 0, indexCount: geometry.index.count };
        mesh.updateMatrix();
        box.copy(geometry.boundingBox).applyMatrix4(mesh.matrix);
      }
      const hash = createHash("sha256");
      for (const name of ["position", "normal", "uv", "color"]) {
        const attribute = geometry.attributes[name];
        const { array, itemSize } = attribute;
        const start = range.vertexStart * itemSize;
        const count = range.vertexCount * itemSize;
        hash.update(new Uint8Array(array.buffer, array.byteOffset + start * array.BYTES_PER_ELEMENT,
          count * array.BYTES_PER_ELEMENT));
      }
      const indices = new Uint32Array(range.indexCount);
      for (let j = 0; j < indices.length; j++) {
        indices[j] = geometry.index.array[range.indexStart + j] - range.vertexStart;
        assert.ok(indices[j] < range.vertexCount);
      }
      hash.update(new Uint8Array(indices.buffer));
      records.push({ bounds: [...box.min.toArray(), ...box.max.toArray()],
        shadow: mesh.castShadow, surface: mesh.material.userData.surface, hash: hash.digest("hex") });
    }
  }
  return records.sort((a, b) => a.hash.localeCompare(b.hash));
}

for (const mobile of [false, true]) {
  const heightAt = (x, z) => 17 + Math.sin(x * .01) + Math.cos(z * .02);
  const fallback = createShrekArchitecture(shrekLayout, heightAt, { mobile });
  const multiDraw = createShrekArchitecture(shrekLayout, heightAt, { mobile, multiDraw: true });
  const actual = architectureCells(multiDraw), expected = architectureCells(fallback);
  assert.equal(actual.length, expected.length);
  for (let i = 0; i < actual.length; i++) {
    assert.equal(actual[i].hash, expected[i].hash);
    assert.equal(actual[i].shadow, expected[i].shadow);
    assert.equal(actual[i].surface, expected[i].surface);
    for (let j = 0; j < 6; j++) assert.ok(Math.abs(actual[i].bounds[j] - expected[i].bounds[j]) < .0002);
  }
  assert.equal(multiDraw.userData.stats().instances, fallback.userData.stats().instances);
  assert.ok(multiDraw.userData.stats().staticBytes < 7_000_000);
  if (mobile) multiDraw.traverse(mesh => assert.equal(mesh.castShadow, false));
  for (const root of [fallback, multiDraw]) {
    const resources = new Set();
    root.traverse(mesh => {
      if (!mesh.isMesh) return;
      resources.add(mesh.geometry);
      if (!mesh.material.userData.shared) resources.add(mesh.material);
    });
    const released = new Set();
    for (const resource of resources) resource.addEventListener("dispose", () => released.add(resource));
    root.userData.dispose();
    assert.deepEqual(released, resources);
  }
}

{
  const disposed = hookMaterial(new MeshLambertMaterial());
  const live = hookMaterial(new MeshLambertMaterial());
  disposed.dispose();
  const seen = new Set();
  addMaterialHook(material => seen.add(material));
  assert.equal(seen.has(disposed), false);
  assert.equal(seen.has(live), true);
  live.dispose();
}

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
    if (preset === "balanced") assert.equal(fixed.profile.antialiasing, "fxaa");
    for (let n = 0; n < 100; n++) quality.update(.033);
    for (let n = 0; n < 3; n++) quality.update(.1);
    assert.deepEqual(quality.snapshot(), fixed);
  }

  quality.configure({ preset: "balanced", antialiasing: "msaa" });
  assert.equal(quality.snapshot().profile.antialiasing, "msaa");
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

// A software rasterizer keeps the automatic ladder on its lowest rung until a
// manual preset or an explicit force() takes over.
for (const mobile of [false, true]) {
  const quality = createRenderQuality(mobile, () => {}, { software: true });
  assert.equal(quality.snapshot().software, true);
  assert.equal(quality.snapshot().pinned, true);
  assert.equal(quality.snapshot().level, 4);
  for (let n = 0; n < 5500; n++) quality.update(1 / 60);
  assert.equal(quality.snapshot().level, 4);
  quality.configure({ preset: "high" });
  assert.equal(quality.snapshot().level, 0);
  assert.equal(quality.snapshot().pinned, false);
  for (let n = 0; n < 100; n++) quality.update(.033);
  assert.equal(quality.snapshot().level, 0);
  quality.configure({ preset: "auto" });
  assert.equal(quality.snapshot().level, 4);
  assert.equal(quality.snapshot().pinned, true);
  quality.configure({ preset: "auto", bloom: "on" });
  assert.equal(quality.snapshot().level, 4);
  assert.equal(quality.snapshot().profile.bloom, true);
  quality.force(1);
  assert.equal(quality.snapshot().level, 1);
  assert.equal(quality.snapshot().pinned, false);
  quality.force(null);
  assert.equal(quality.snapshot().level, 4);
  assert.equal(quality.snapshot().pinned, true);
  quality.configure({ preset: "balanced", resolution: "50" });
  assert.equal(quality.snapshot().level, 1);
  assert.equal(quality.snapshot().scale, .5);
  assert.equal(quality.snapshot().pinned, false);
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
assert.equal(renderDevice(gl("Apple Software Renderer")).software, true);
console.log("Automatic quality, software pinning, manual levels, WebGL detection and geometry residency passed.");
