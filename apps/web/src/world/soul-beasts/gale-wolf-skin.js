import { GaussianBatch } from "@worldforge/render-gaussian";
import {
  DataTexture, DoubleSide, DynamicDrawUsage, FloatType, InstancedBufferAttribute,
  NearestFilter, NormalBlending, RGBAFormat, Vector2, Vector3,
} from "three";

const recordTexels = 5;
const textureWidth = 1024;
const depthBuckets = 16384;

function floatTexture(values, width, height, scope) {
  const texture = scope.own(new DataTexture(values, width, height, RGBAFormat, FloatType));
  texture.minFilter = NearestFilter;
  texture.magFilter = NearestFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

// The rest clouds remain immutable. A draw uploads their sorted indices and the
// small bone palette, while both centers and Gaussian axes deform on the GPU.
// Keeping every follicle in one batch also keeps shoulders and hips in the same
// alpha ordering as the torso.
export function createGaleWolfSkin(points, binding, scope) {
  const count = points.length;
  const { boneIndices, boneWeights, matrices, rotations } = binding;
  const boneCount = matrices.length / 16;
  if (!Number.isInteger(boneCount) || boneCount < 1 || boneCount > 64
    || rotations.length !== boneCount * 4
    || boneIndices.length !== count * 2 || boneWeights.length !== count) {
    throw new Error("Invalid gale wolf skin binding");
  }

  // The released SDK exposes alpha/add styles. Additive construction gives an
  // immutable batch without its static-center sorter, then the public material
  // is configured for alpha compositing and the deforming sorter below.
  const batch = scope.own(new GaussianBatch(points, { blend: "add" }));
  const { mesh } = batch;
  const { geometry, material } = mesh;
  mesh.name = "gale-wolf-skinned-coat";
  mesh.renderOrder = 2;
  material.blending = NormalBlending;
  material.depthWrite = false;
  material.side = DoubleSide;

  const centers = geometry.getAttribute("center");
  const scales = geometry.getAttribute("sigma");
  const orientations = geometry.getAttribute("orientation");
  const pigments = geometry.getAttribute("pigment");
  const restCenters = centers.array;
  const textureHeight = Math.max(1, Math.ceil(count * recordTexels / textureWidth));
  const records = new Float32Array(textureWidth * textureHeight * 4);
  for (let index = 0; index < count; index++) {
    const first = boneIndices[index * 2], second = boneIndices[index * 2 + 1];
    const weight = boneWeights[index];
    if (first >= boneCount || second >= boneCount || !Number.isFinite(weight)
      || weight < 0 || weight > 1) {
      throw new Error("Invalid gale wolf skin influence " + index);
    }
    const offset = index * recordTexels * 4;
    records.set([centers.getX(index), centers.getY(index), centers.getZ(index), weight], offset);
    records.set([scales.getX(index), scales.getY(index), scales.getZ(index), first], offset + 4);
    records.set([
      orientations.getX(index), orientations.getY(index),
      orientations.getZ(index), orientations.getW(index),
    ], offset + 8);
    records.set([
      pigments.getX(index), pigments.getY(index), pigments.getZ(index), pigments.getW(index),
    ], offset + 12);
    records[offset + 16] = second;
  }
  const restTexture = floatTexture(records, textureWidth, textureHeight, scope);
  // Five RGBA texels per bone avoids depending on a device's vertex-uniform
  // limit. Rows contain four matrix columns followed by a rotation quaternion.
  const palette = new Float32Array(boneCount * 20);
  const boneTexture = floatTexture(palette, 5, boneCount, scope);
  material.uniforms.wolfRest = { value: restTexture };
  material.uniforms.wolfRestSize = { value: new Vector2(textureWidth, textureHeight) };
  material.uniforms.wolfBones = { value: boneTexture };
  material.uniforms.wolfBoneCount = { value: boneCount };

  material.vertexShader = material.vertexShader.replace(
    /attribute vec3 center,sigma;\s*attribute vec4 orientation,pigment;/,
    `attribute float pointIndex;
uniform sampler2D wolfRest, wolfBones;
uniform vec2 wolfRestSize;
uniform float wolfBoneCount;
vec4 wolfRecord(float offset) {
  float index = pointIndex * 5. + offset;
  vec2 uv = vec2(mod(index, wolfRestSize.x), floor(index / wolfRestSize.x));
  return texture2D(wolfRest, (uv + .5) / wolfRestSize);
}
vec4 wolfBone(float bone, float column) {
  return texture2D(wolfBones, vec2((column + .5) / 5., (bone + .5) / wolfBoneCount));
}
mat4 wolfMatrix(float bone) {
  return mat4(wolfBone(bone, 0.), wolfBone(bone, 1.), wolfBone(bone, 2.), wolfBone(bone, 3.));
}
vec4 wolfMultiply(vec4 a, vec4 b) {
  return vec4(a.w * b.xyz + b.w * a.xyz + cross(a.xyz, b.xyz), a.w * b.w - dot(a.xyz, b.xyz));
}`,
  ).replace("void main(){", `void main(){
  vec4 rest = wolfRecord(0.);
  vec4 shape = wolfRecord(1.);
  vec4 coatRotation = wolfRecord(2.);
  vec4 pigment = wolfRecord(3.);
  float first = shape.w;
  float second = wolfRecord(4.).x;
  float weight = rest.w;
  vec4 restPosition = vec4(rest.xyz, 1.);
  vec3 center = (weight * (wolfMatrix(first) * restPosition)
    + (1. - weight) * (wolfMatrix(second) * restPosition)).xyz;
  vec4 firstRotation = wolfBone(first, 4.);
  vec4 secondRotation = wolfBone(second, 4.);
  secondRotation *= dot(firstRotation, secondRotation) < 0. ? -1. : 1.;
  vec4 skinRotation = normalize(weight * firstRotation + (1. - weight) * secondRotation);
  vec4 orientation = wolfMultiply(skinRotation, normalize(coatRotation));
  vec3 sigma = shape.xyz;`);
  material.needsUpdate = true;
  for (const name of ["center", "sigma", "orientation", "pigment"]) geometry.deleteAttribute(name);
  const pointIndex = new InstancedBufferAttribute(new Float32Array(count), 1);
  pointIndex.setUsage(DynamicDrawUsage);
  geometry.setAttribute("pointIndex", pointIndex);

  const depth = new Float32Array(count);
  const buckets = new Uint16Array(count);
  const offsets = new Uint32Array(depthBuckets);
  const boneDepth = new Float64Array(boneCount * 4);
  const previousView = new Vector3(Infinity, 0, 0);
  let dirty = true;

  function updatePalette() {
    for (let bone = 0; bone < boneCount; bone++) {
      const offset = bone * 20;
      for (let component = 0; component < 16; component++) palette[offset + component] = matrices[bone * 16 + component];
      for (let component = 0; component < 4; component++) palette[offset + 16 + component] = rotations[bone * 4 + component];
    }
    boneTexture.needsUpdate = true;
  }

  function sort(x, y, z) {
    // Project each bone once, then each center needs only two four-term dots.
    for (let bone = 0; bone < boneCount; bone++) {
      const m = bone * 16, d = bone * 4;
      for (let column = 0; column < 4; column++) {
        const offset = m + column * 4;
        boneDepth[d + column] = x * matrices[offset] + y * matrices[offset + 1] + z * matrices[offset + 2];
      }
    }
    let minimum = Infinity, maximum = -Infinity;
    for (let index = 0; index < count; index++) {
      const p = index * 3, a = boneIndices[index * 2] * 4, b = boneIndices[index * 2 + 1] * 4;
      const px = restCenters[p], py = restCenters[p + 1], pz = restCenters[p + 2];
      const first = boneDepth[a] * px + boneDepth[a + 1] * py + boneDepth[a + 2] * pz + boneDepth[a + 3];
      const second = boneDepth[b] * px + boneDepth[b + 1] * py + boneDepth[b + 2] * pz + boneDepth[b + 3];
      const value = boneWeights[index] * first + (1 - boneWeights[index]) * second;
      depth[index] = value;
      minimum = Math.min(minimum, value);
      maximum = Math.max(maximum, value);
    }
    offsets.fill(0);
    const multiplier = maximum > minimum ? (depthBuckets - 1) / (maximum - minimum) : 0;
    for (let index = 0; index < count; index++) {
      const bucket = Math.min(depthBuckets - 1, Math.max(0, Math.floor((depth[index] - minimum) * multiplier)));
      buckets[index] = bucket;
      offsets[bucket]++;
    }
    let cursor = 0;
    for (let bucket = 0; bucket < depthBuckets; bucket++) {
      const size = offsets[bucket];
      offsets[bucket] = cursor;
      cursor += size;
    }
    // Original index resolves ties so a seek always restores identical order.
    for (let index = 0; index < count; index++) pointIndex.array[offsets[buckets[index]]++] = index;
    pointIndex.needsUpdate = true;
  }

  return {
    mesh, count,
    invalidate() { dirty = true; },
    draw(camera, seconds) {
      batch.update(camera, 0, seconds);
      mesh.updateWorldMatrix(true, false);
      mesh.modelViewMatrix.multiplyMatrices(camera.matrixWorldInverse, mesh.matrixWorld);
      const elements = mesh.modelViewMatrix.elements;
      const x = elements[2], y = elements[6], z = elements[10];
      if (dirty) updatePalette();
      if (dirty || x !== previousView.x || y !== previousView.y || z !== previousView.z) {
        sort(x, y, z);
        previousView.set(x, y, z);
      }
      dirty = false;
    },
  };
}
