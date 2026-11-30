import assert from "node:assert/strict";
import test from "node:test";
import {
  AdaptiveResolution, cameraBoxFraction, ChaseCamera, DampedSpring, packQuantizedMesh, QuantizedHeightfield,
  SurfaceStock, TerrainLod, viewQuantizedMesh, WakeTrail,
} from "@game-engine/web";
import { quantizedGeometry } from "@game-engine/web/three";
import { Matrix3, Matrix4, Quaternion, Vector3 } from "three";

test("camera stops before the first padded wall, including a near hit on a long arm", () => {
  const box = [[-41.2, 2, -42.15, -32.8, 9.8, -35.85]] as const;
  const focus = { x: -32.3, y: 4.9, z: -39 };
  for (const arm of [4, 9.2, 25]) {
    const end = { x: focus.x - arm, y: focus.y, z: focus.z };
    const cut = cameraBoxFraction(focus, end, box);
    assert.ok(Math.abs(focus.x - cut * arm - (-32.5)) < 1e-8);
  }
  const shell = { ...focus, x: -32.65 };
  assert.equal(cameraBoxFraction(shell, focus, box), 1);
  assert.equal(cameraBoxFraction(shell, { ...shell, x: -42 }, box), 0);
  assert.equal(cameraBoxFraction(focus, { ...focus, x: -25 }, box), 1);
});

test("nonuniform packed chunks retain source normals through the instance transform", () => {
  const normal = new Vector3(1, 1, 0).normalize();
  const packed = packQuantizedMesh({
    position: [0,0,0, 1,-1,0, 0,0,2, 10,1,0], normal: Array(4).fill(normal.toArray()).flat(),
    uv: new Float32Array(8), lodIndices: [[0,1,2]],
  });
  const loaded = viewQuantizedMesh(packed.buffer, {
    vertices: 4, lodCounts: packed.lodCounts, center: packed.center, extent: packed.extent,
  });
  const geometry = quantizedGeometry(loaded);
  const rotation = new Quaternion().setFromAxisAngle(new Vector3(0,1,0), 1.1);
  const instance = new Matrix4().compose(new Vector3(), rotation, new Vector3(.6, 3, 2));
  const decode = new Matrix4().makeScale(loaded.extent[0]/32767, loaded.extent[1]/32767, loaded.extent[2]/32767);
  const n = new Vector3().fromBufferAttribute(geometry.getAttribute("normal"), 0);
  const expected = normal.clone().applyNormalMatrix(new Matrix3().getNormalMatrix(instance));
  n.applyNormalMatrix(new Matrix3().getNormalMatrix(instance.multiply(decode)));
  assert.ok(n.distanceTo(expected) < 1e-6);
  geometry.dispose();
});

test("sustained foreground stalls reduce resolution and a resumed session starts a fresh window", () => {
  const q = new AdaptiveResolution();
  q.observe(50_000);
  assert.equal(q.scale, 1);
  for (let i = 0; i < 40; i++) q.observe(300);
  assert.equal(q.scale, .5);
  q.reset();
  q.observe(0);
  for (let i = 0; i < 1500; i++) q.observe(1000/60);
  assert.equal(q.scale, 1);
});

test("surface emission consumes only the local seeded supply and resets for replay", () => {
  const s = new SurfaceStock(4, 2, -4, -4);
  s.seed(-3, -3, 2);
  assert.ok(s.consumeDirty());
  assert.equal(s.take(4,-3), false);
  assert.equal(s.take(-1,-3), false);
  assert.equal(s.consumeDirty(), false);
  assert.equal(s.take(-3,-3), true);
  assert.equal(s.remaining[0], 128);
  assert.equal(s.take(-3,-3), true);
  assert.equal(s.take(-3,-3), false);
  s.reset();
  assert.equal(s.remaining[0], 255);
});

test("chase camera contracts immediately and releases independently of refresh rate", () => {
  const subject = { x: 0, y: 4, z: 0, yaw: Math.PI - .02, pitch: 0, roll: .4, speed: 19 };
  const replay = (hz: number) => {
    let fraction = 1;
    const camera = new ChaseCamera({ distance: 8, height: 3, fov: 43, cruise: 12, fit: () => fraction });
    const clear = camera.update(subject, 0).position.z;
    fraction = .35;
    const narrow = camera.update(subject, 1 / hz).position.z;
    assert.ok(Math.abs(narrow) < Math.abs(clear) * .36);
    fraction = 1;
    for (let i = 0; i < hz; i++) camera.update(subject, 1 / hz);
    return camera.pose.position.z;
  };
  assert.ok(Math.abs(replay(30) - replay(120)) < 1e-7);
});

test("terrain tiles preserve cover and every mixed edge shares stitch and hold flags", () => {
  const cells = 128;
  const field = new QuantizedHeightfield(cells, [-64, -64], 1, (x, z) => 2 + x * .04 - z * .013);
  assert.ok(Math.abs(field.sample(-22.3, 7.8) - (2 - 22.3 * .04 - 7.8 * .013)) < field.scale);
  const selector = new TerrainLod(field, 4);
  for (const x of [-66, -30, 0, 24, 63]) {
    const tiles = selector.select({ x, y: 4, z: x * .78 });
    assert.equal(tiles.reduce((area, tile) => area + tile.size ** 2, 0), cells * cells);
    const grid = new Int32Array(cells * cells).fill(-1);
    for (const [i, tile] of tiles.entries()) {
      for (let z = tile.z; z < tile.z + tile.size; z++) {
        for (let xx = tile.x; xx < tile.x + tile.size; xx++) {
          const node = z * cells + xx;
          assert.equal(grid[node], -1);
          grid[node] = i;
        }
      }
    }
    for (const tile of tiles) {
      for (let j = 0; j < tile.size; j++) {
        const edges = [
          [tile.x - 1, tile.z + j], [tile.x + tile.size, tile.z + j],
          [tile.x + j, tile.z - 1], [tile.x + j, tile.z + tile.size],
        ];
        for (const [side, [nx, nz]] of edges.entries()) {
          if (nx < 0 || nx >= cells || nz < 0 || nz >= cells) continue;
          const other = tiles[grid[nz * cells + nx]];
          assert.ok(Math.max(other.size, tile.size) <= 2 * Math.min(other.size, tile.size));
          if (other.size > tile.size) {
            assert.ok(tile.stitch & (1 << side));
            assert.ok(other.hold & (1 << (side ^ 1)));
          }
        }
      }
    }
  }
});

test("mesh streams use 20 bytes per vertex and respect half-step position error", () => {
  const position = [0, 1, 2, 16, 3, 6, 8.014, 1.553, 4.123];
  const packed = packQuantizedMesh({
    position, normal: [0,1,0, 0,1,0, 0,1,0], uv: [0,0, 1,1, .2,.7],
    material: [1, 3, 7], wind: [0, 1, .5], lodIndices: [[0, 1, 2], [2, 1, 0]],
  });
  assert.equal(packed.buffer.byteLength, 20 * 3 + 6 * 2);
  assert.deepEqual(Array.from(packed.lodCounts), [3, 6]);
  const decoded = viewQuantizedMesh(packed.buffer, {
    vertices: 3, center: packed.center, extent: packed.extent, lodCounts: packed.lodCounts,
  });
  assert.deepEqual(decoded.indices, packed.indices);
  assert.equal(decoded.positions.buffer, packed.buffer);
  for (let i = 0; i < position.length; i++) {
    const d = i % 3;
    const value = packed.center[d] + packed.extent[d] * packed.positions[4 * Math.floor(i / 3) + d] / 32767;
    assert.ok(Math.abs(value - position[i]) <= packed.extent[d] / 65534 + 1e-10);
  }
});

test("visual springs produce the same landing rebound at different fixed update rates", () => {
  const sample = (hz: number) => {
    const spring = new DampedSpring(8, .4);
    spring.impulse(-1.6);
    for (let i = 0; i < hz; i++) spring.step(.78 / hz);
    return spring;
  };
  assert.ok(Math.abs(sample(30).position - sample(120).position) < 1e-12);
  assert.ok(Math.abs(sample(30).velocity - sample(120).velocity) < 1e-12);
});

test("wake expires, resets at teleports, and mirrors horizontal ground flow", () => {
  const field = new WakeTrail(24, 2, 4, 712);
  const emitter = { x: 0, y: 1.2, z: 0, yaw: 0, speed: 12 };
  const sample = { x: 0, y: 0, z: 0 };
  const floor = () => 0;
  for (let i = 0; i < 35; i++) {
    emitter.z -= .2;
    field.update(1 / 60, emitter, floor);
  }
  assert.ok(field.size > 6);
  field.sample(.8, 0, -4, sample);
  assert.ok(Math.abs(sample.x) > .01);
  assert.ok(Math.abs(sample.y) < 1e-6);
  emitter.z -= 50;
  field.update(1 / 60, emitter, floor);
  assert.equal(field.size, 0);
  emitter.z -= 4;
  field.update(1 / 60, emitter, floor);
  for (let i = 0; i < 130; i++) field.update(1 / 60, emitter, floor);
  assert.equal(field.size, 0);
});

test("resolution responds to the target refresh and resists rapid changes", () => {
  const quality = new AdaptiveResolution({ targetHz: 120 });
  for (let i = 0; i < 140; i++) quality.observe(1000 / 60);
  assert.equal(quality.scale, .85);
  for (let i = 0; i < 40; i++) quality.observe(1000 / 60);
  assert.equal(quality.scale, .85);
  for (let i = 0; i < 650; i++) quality.observe(1000 / 120);
  assert.equal(quality.scale, 1);
});
