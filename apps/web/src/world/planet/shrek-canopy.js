import { Color, Frustum, Matrix4, Quaternion, Sphere, Vector3 } from "three";
import { GaussianBatch } from "@worldforge/render-gaussian";
import { mulberry32, smoothstep } from "../../reference/majo-world/core/util.js";

const green = new Color(0x346743), olive = new Color(0x96aa54);
const amber = new Color(0xdbbf6c);
const goldenAngle = Math.PI * (3 - Math.sqrt(5));
const up = new Vector3(0, 1, 0);

function sampleCanopy(lobes, budget) {
  const random = mulberry32(74292);
  const samples = [];
  const weights = lobes.map(({ scale, interior }) =>
    (scale.x * scale.z + scale.y * (scale.x + scale.z)) * (interior ? 0.49 : 1));
  const area = weights.reduce((sum, weight) => sum + weight, 0);
  const tone = new Color(), normal = new Vector3();
  const tilt = new Quaternion(), spin = new Quaternion();
  let covered = 0;
  for (const [i, { center, scale, warmth }] of lobes.entries()) {
    covered += weights[i];
    const count = Math.round(budget * covered / area) - samples.length;
    const phase = random() * Math.PI * 2;
    for (let j = 0; j < count; j++) {
      const v = 1 - 2 * (j + 0.32 + random() * 0.36) / count;
      const a = phase + goldenAngle * j + (random() - 0.5) * 0.42;
      const r = Math.sqrt(1 - v * v), x = r * Math.cos(a), z = r * Math.sin(a);
      const edge = 0.9 + random() * 0.30;
      const px = center.x + x * scale.x * edge, py = center.y + v * scale.y * edge;
      const pz = center.z + z * scale.z * edge;
      const light = Math.min(1, Math.max(0, 0.32 + v * 0.36 + warmth * 0.30 + (random() - 0.5) * 0.37));
      if (light < 0.65) tone.copy(green).lerp(olive, light / 0.65);
      else tone.copy(olive).lerp(amber, (light - 0.65) / 0.35);
      const size = Math.min(1.70, Math.sqrt(scale.x * scale.z) * (0.072 + random() * 0.073));
      normal.set(x / scale.x, v / scale.y, z / scale.z).normalize();
      tilt.setFromUnitVectors(up, normal).multiply(spin.setFromAxisAngle(up, random() * Math.PI));
      samples.push({ p: [px, py, pz], s: [size, size * (0.40 + random() * 0.28), size * 0.76],
        rotation: tilt.toArray(), c: `#${tone.getHexString()}`, a: 0.67 + random() * 0.29 });
    }
  }
  return samples;
}

export function createShrekCanopySplats(tree, getLobes, { mobile = false } = {}) {
  const range = mobile ? 255 : 390;
  const budget = mobile ? 1480 : 4200;
  const center = new Vector3(0, 93, 0);
  const worldCenter = new Vector3();
  const viewProjection = new Matrix4(), frustum = new Frustum(), worldBounds = new Sphere();
  let batch;
  return {
    update(camera, seconds, daylight) {
      tree.localToWorld(worldCenter.copy(center));
      const distance = camera.position.distanceTo(worldCenter);
      if (distance >= range) {
        if (batch) batch.mesh.visible = false;
        return;
      }
      if (!batch) {
        const points = sampleCanopy(getLobes(), budget);
        batch = new GaussianBatch(points, { blend: "alpha" });
        const bounds = new Sphere(center.clone(), 0);
        const point = new Vector3();
        for (const { p, s } of points) {
          bounds.radius = Math.max(bounds.radius, point.fromArray(p).distanceTo(center) + 2.8 * Math.max(...s));
        }
        batch.mesh.geometry.boundingSphere = bounds;
        batch.mesh.frustumCulled = true;
        batch.mesh.name = "life-tree-gaussian-canopy";
        tree.add(batch.mesh);
      }
      viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(viewProjection, camera.coordinateSystem, camera.reversedDepth);
      worldBounds.copy(batch.mesh.geometry.boundingSphere).applyMatrix4(tree.matrixWorld);
      if (!frustum.intersectsSphere(worldBounds)) {
        batch.mesh.visible = false;
        return;
      }
      batch.mesh.material.uniforms.tint.value.setRGB(0.60 + daylight * 0.40, 0.71 + daylight * 0.29, 0.83 + daylight * 0.17);
      batch.update(camera, 0, seconds, 1 - smoothstep(range - 50, range, distance));
    },
    stats() {
      return { points: batch?.count ?? 0, visible: batch?.mesh.visible ?? false, bytes: batch?.instanceBytes ?? 0 };
    },
  };
}
