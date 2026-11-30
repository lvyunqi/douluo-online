import assert from "node:assert/strict";
import test from "node:test";
import { ClothSurface, clothGridEdges, clothGridTethers } from "../src/cloth-surface.ts";

function panel() {
  const rest = new Float32Array(4*5*3), pinned = new Uint8Array(4*5);
  for (let row = 0; row < 5; row++) {
    for (let column = 0; column < 4; column++) {
      const i = row*4+column;
      rest.set([column*.3,2-row*.3,0],i*3);
      pinned[i] = row === 0 ? 1 : 0;
    }
  }
  return { rest, pinned, edges: clothGridEdges(4,5), capsules: [] };
}

test("cloth roots stay pinned, constraints remain coherent and buffers are reused", () => {
  const options = panel(), cloth = new ClothSurface(options);
  const rendered = cloth.rendered;
  for (let i = 0; i < 180; i++) cloth.update(1/60,options.rest,new Float32Array(),[2,-9.8,1]);
  assert.equal(cloth.rendered,rendered);
  assert.deepEqual(rendered.slice(0,12),options.rest.slice(0,12));
  assert.ok(cloth.maxStretch < 1.05,`${cloth.maxStretch}`);
  assert.ok(rendered.every(Number.isFinite));
  assert.ok(Math.abs(rendered[rendered.length-1]) > .001,"The hem must move independently of the root");
});

test("fixed-step cloth produces the same static-input result at 30, 60, 120 and 240 Hz", () => {
  const results: Float32Array[] = [];
  for (const hz of [30,60,120,240]) {
    const options = panel(), cloth = new ClothSurface(options);
    cloth.update(0,options.rest,new Float32Array(),[0,-9.8,0],true);
    for (let i = 0; i < hz; i++) cloth.update(1/hz,options.rest,new Float32Array(),[2,-9.8,1]);
    results.push(cloth.rendered.slice());
  }
  for (const result of results.slice(1))
    assert.ok(result.every((value,i) => Math.abs(value-results[0][i]) < 1e-5));
});

test("folded cloth preserves its crease while shear and geodesic tethers resist extension", () => {
  const options = panel();
  options.edges.unshift(...clothGridTethers(4,5,options.rest));
  const cloth = new ClothSurface({ ...options, shapeMemory: 0 });
  const folded = options.rest.slice();
  for (let row = 2; row < 5; row++) {
    for (let column = 0; column < 4; column++) {
      const at = (row*4+column)*3;
      folded[at+1] = 1.7;
      folded[at+2] = (row-1)*.3;
    }
  }
  cloth.update(0,folded,new Float32Array(),[0,0,0],true);
  for (let i = 0; i < 30; i++) cloth.update(1/60,folded,new Float32Array(),[0,0,0]);
  assert.ok(cloth.rendered.every((value,i) => Math.abs(value-folded[i]) < 1e-5),
    "Compressed bending chords must allow a crease instead of unfolding the fabric");
  assert.ok(cloth.maxStretch < 1.0001);
  const tethers = clothGridTethers(4,5,folded);
  const acrossFold = tethers.find(edge => edge.a === 0 && edge.b === 8);
  assert.ok(acrossFold && Math.abs(acrossFold.restLength!-.6) < 1e-6,
    "Tethers must follow the sewn path through a fold");
  assert.ok(tethers.some(edge => edge.a === 4 && edge.b === 6 && Math.abs(edge.restLength!-.6) < 1e-6),
    "Horizontal tethers must carry a local impact across the same panel");
  assert.throws(() => clothGridTethers(2,5,new Float32Array(30)),RangeError);
});

test("capsules only resolve penetration and retain separation instead of pulling cloth onto limbs", () => {
  const options = panel();
  const cloth = new ClothSurface({ ...options, shapeMemory: 0, capsules: [{ a: 0, b: 1, radius: .2 }] });
  const colliders = new Float32Array([.45,0,-1,.45,1.5,-1]);
  cloth.update(0,options.rest,colliders,[0,0,0],true);
  for (let i = 0; i < 60; i++) cloth.update(1/60,options.rest,colliders,[0,0,0]);
  assert.ok(cloth.rendered.every((value,i) => Math.abs(value-options.rest[i]) < 1e-5));
  for (let i = 1; i <= 60; i++) {
    colliders[2] = colliders[5] = -1+.9*i/60;
    cloth.update(1/60,options.rest,colliders,[0,0,0]);
  }
  assert.ok(cloth.rendered.some((value,i) => i%3 === 2 && value > .01));
  assert.ok(cloth.maxStretch < 1.15,`${cloth.maxStretch}`);
});

test("compressed structural edges allow unresolved folds without pushing the sheet apart", () => {
  const options = panel();
  const cloth = new ClothSurface({ ...options, shapeMemory: 0 });
  const compressed = options.rest.map((value, i) => i%3 === 1 ? 2+(value-2)*.5 : value);
  cloth.update(0,compressed,new Float32Array(),[0,0,0],true);
  for (let i = 0; i < 30; i++) cloth.update(1/60,compressed,new Float32Array(),[0,0,0]);
  assert.ok(cloth.rendered.every((value,i) => Math.abs(value-compressed[i]) < 1e-5));
  assert.ok(cloth.maxStretch < 1.0001);
  // Extension-only structural edges must still contribute to the strain metric.
  cloth.rendered[3] += 1;
  assert.ok(cloth.maxStretch > 2);
});

test("wrapped panels share both side seams and teleports discard accumulated velocity", () => {
  const edges = clothGridEdges(8,5,true);
  assert.ok(edges.some(edge => edge.a === 7 && edge.b === 0));
  const options = panel(), cloth = new ClothSurface(options);
  cloth.update(0,options.rest,new Float32Array(),[0,-9.8,0],true);
  for (let i = 0; i < 30; i++) cloth.update(1/60,options.rest,new Float32Array(),[4,-9.8,2]);
  const moved = options.rest.map((value,i) => value+(i%3 === 0 ? 50 : 0));
  cloth.update(0,moved,new Float32Array(),[0,0,0],true);
  assert.ok(cloth.rendered.every((value,i) => Math.abs(value-moved[i]) < 1e-5));
  assert.throws(() => cloth.update(NaN,moved,new Float32Array(),[0,0,0]),RangeError);
  assert.throws(() => clothGridEdges(1,4),RangeError);
  assert.throws(() => new ClothSurface({ ...options, simulationHz: 0 }),RangeError);
  assert.throws(() => new ClothSurface({ ...options, simulationHz: 481 }),RangeError);
});

test("a moving collider transfers normal momentum and cloth releases after impact", () => {
  const rest = new Float32Array([0,0,0]);
  const cloth = new ClothSurface({ rest, pinned: new Uint8Array(1), edges: [],
    capsules: [{ a: 0, b: 1, radius: .2 }], clearance: 0, damping: 0, shapeMemory: 0 });
  const colliders = new Float32Array([-.5,0,-.3,.5,0,-.3]);
  cloth.update(0,rest,colliders,[0,0,0],true);
  colliders[2] = colliders[5] = -.1;
  cloth.update(1/120,rest,colliders,[0,0,0]);
  assert.ok(cloth.rendered[2] >= .0999);
  colliders[2] = colliders[5] = -2;
  cloth.update(1/120,rest,colliders,[0,0,0]);
  assert.ok(cloth.rendered[2] >= .2999,"Impact must transfer body momentum without binding to the collider");
});
