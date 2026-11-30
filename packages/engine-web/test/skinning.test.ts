import assert from "node:assert/strict";
import test from "node:test";
import { RigidSkinPalette, createRigidSkinningShader } from "../src/skinning.ts";

function matrix(axis: readonly number[], angle: number, translation = [0, 0, 0]) {
  const length = Math.hypot(...axis);
  const [x, y, z] = axis.map(value => value / length);
  const c = Math.cos(angle), s = Math.sin(angle), t = 1 - c;
  return [
    t*x*x+c, t*x*y+s*z, t*x*z-s*y, 0,
    t*x*y-s*z, t*y*y+c, t*y*z+s*x, 0,
    t*x*z+s*y, t*y*z-s*x, t*z*z+c, 0,
    ...translation, 1,
  ];
}

function multiply(a: readonly number[], b: readonly number[]) {
  return [
    a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1],
    a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0],
    a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3],
    a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2],
  ];
}

// Independent quaternion-product oracle for the GLSL cross-product form.
function transform(dualQuaternion: readonly number[], point: readonly number[]) {
  const real = dualQuaternion.slice(0, 4), dual = dualQuaternion.slice(4);
  const conjugate = [-real[0], -real[1], -real[2], real[3]];
  const rotated = multiply(multiply(real, [...point, 0]), conjugate);
  const translation = multiply(dual, conjugate);
  return rotated.slice(0, 3).map((value, i) => value + 2 * translation[i]);
}

function blend(values: Float32Array, weight: number) {
  const dot = values.slice(0, 4).reduce((sum, value, i) => sum + value * values[8 + i], 0);
  const hemisphere = dot < 0 ? -1 : 1;
  const mixed = Array.from({length: 8}, (_, i) => values[i] * (1-weight) + values[8+i] * weight * hemisphere);
  const length = Math.hypot(...mixed.slice(0, 4));
  return mixed.map(value => value / length);
}

function close(actual: readonly number[], expected: readonly number[], epsilon = 1e-6) {
  assert.equal(actual.length, expected.length);
  actual.forEach((value, i) => assert.ok(Math.abs(value - expected[i]) < epsilon, `${i}: ${value} != ${expected[i]}`));
}

test("rigid palettes reproduce matrices across all conversion branches and reuse storage", () => {
  const palette = new RigidSkinPalette(1), storage = palette.values;
  close(transform(Array.from(storage), [1, 2, 3]), [1, 2, 3]);
  for (let sample = 0; sample < 360; sample++) {
    const axis = sample < 3 ? [Number(sample===0), Number(sample===1), Number(sample===2)]
      : [Math.sin(sample), Math.cos(sample*.7), Math.sin(sample*1.3)];
    const angle = sample < 3 ? Math.PI : sample * .137;
    const m = matrix(axis, angle, [Math.sin(sample)*3, Math.cos(sample), sample*.01]);
    palette.update(m);
    const point = [.7, -1.2, 2.1];
    const expected = [0, 1, 2].map(row => m[row]*point[0] + m[4+row]*point[1] + m[8+row]*point[2] + m[12+row]);
    close(transform(Array.from(palette.values), point), expected);
    assert.equal(palette.values, storage);
  }
});

test("blending keeps the rotation volume at a deeply bent joint", () => {
  const palette = new RigidSkinPalette(2);
  const angle = 150 * Math.PI / 180;
  const a = matrix([1, 0, 0], 0), b = matrix([1, 0, 0], angle);
  palette.update([...a, ...b]);
  const dual = blend(palette.values, .5);
  const origin = transform(dual, [0, 0, 0]);
  const basis = [[1,0,0], [0,1,0], [0,0,1]].map(p => transform(dual,p).map((value,i) => value-origin[i]));
  for (const column of basis) assert.ok(Math.abs(Math.hypot(...column) - 1) < 1e-6);
  for (let i=0; i<3; i++) for (let j=i+1; j<3; j++) {
    assert.ok(Math.abs(basis[i].reduce((sum,v,k) => sum+v*basis[j][k],0)) < 1e-6);
  }
  // The old linear blend collapses this cross-section to cos(angle/2)^2.
  assert.ok(Math.cos(angle/2)**2 < .07);
  close(transform(dual, [0,1,0]), [0,Math.cos(angle/2),Math.sin(angle/2)]);
});

test("hemisphere alignment remains continuous across a matrix conversion sign change", () => {
  const palette = new RigidSkinPalette(2);
  palette.update([...matrix([0,1,0], -119*Math.PI/180), ...matrix([0,1,0], -121*Math.PI/180)]);
  assert.ok(palette.values.slice(0,4).reduce((sum,v,i)=>sum+v*palette.values[8+i],0) < 0);
  close(transform(blend(palette.values,.5),[1,0,0]), [-.5,0,Math.sqrt(3)/2]);
  close(transform(blend(palette.values,0),[1,2,3]), transform(Array.from(palette.values.slice(0,8)),[1,2,3]));
  close(transform(blend(palette.values,1),[1,2,3]), transform(Array.from(palette.values.slice(8)),[1,2,3]));
});

test("palette and shader reject invalid sizes before allocating or rendering", () => {
  for (const count of [0,-1,1.5,NaN]) {
    assert.throws(()=>new RigidSkinPalette(count),RangeError);
    assert.throws(()=>createRigidSkinningShader(count),RangeError);
  }
  assert.throws(()=>new RigidSkinPalette(2).update(new Float32Array(16)),RangeError);
  assert.match(createRigidSkinningShader(39),/uniform vec4 skinDual\[78\]/);
});
