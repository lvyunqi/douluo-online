import { Color, Quaternion, Vector3 } from "three";
import { GaussianBatch } from "@worldforge/render-gaussian";
import { mulberry32 } from "../../reference/majo-world/core/util.js";

const up = new Vector3(0, 1, 0);
const lightDirection = new Vector3(-0.4, 0.67, 0.55).normalize();

export function createSculptureSplats(geometry, { mobile, standalone, densityAt }) {
  const count = standalone ? (mobile ? 8192 : 24576) : (mobile ? 1152 : 3072);
  const position = geometry.attributes.position, normals = geometry.attributes.normal;
  const colors = geometry.attributes.color, index = geometry.index.array;
  const faces = [], totals = [], densities = [];
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  const edge = new Vector3(), cross = new Vector3(), normal = new Vector3();
  let area = 0;
  for (let i = 0; i < index.length; i += 3) {
    a.fromBufferAttribute(position, index[i]);
    b.fromBufferAttribute(position, index[i + 1]);
    c.fromBufferAttribute(position, index[i + 2]);
    const faceArea = cross.subVectors(b, a).cross(edge.subVectors(c, a)).length() * 0.5;
    if (faceArea < 1e-9) continue;
    const density = densityAt((a.x + b.x + c.x) / 3, (a.y + b.y + c.y) / 3, (a.z + b.z + c.z) / 3);
    area += faceArea * density;
    faces.push(i);
    totals.push(area);
    densities.push(density);
  }

  const random = mulberry32(95177);
  const points = [], center = new Vector3(), scratch = new Vector3();
  const rotation = new Quaternion(), turn = new Quaternion(), color = new Color();
  const spacing = Math.sqrt(area / count);
  let face = 0;
  for (let i = 0; i < count; i++) {
    const sample = (i + random()) * area / count;
    while (totals[face] < sample && face < totals.length - 1) face++;
    const offset = faces[face];
    // Spread neighboring preview samples across each triangle instead of letting them clump.
    const baryU = standalone ? (0.5 + i * 0.7548776662) % 1 : random();
    const baryV = standalone ? (0.5 + i * 0.5698402910) % 1 : random();
    const radial = Math.sqrt(baryU), t = baryV;
    const weights = [1 - radial, radial * (1 - t), radial * t];
    center.set(0, 0, 0);
    normal.set(0, 0, 0);
    let red = 0, green = 0, blue = 0;
    for (let v = 0; v < 3; v++) {
      const j = index[offset + v], weight = weights[v];
      center.addScaledVector(scratch.fromBufferAttribute(position, j), weight);
      normal.addScaledVector(scratch.fromBufferAttribute(normals, j), weight);
      red += colors.getX(j) * weight;
      green += colors.getY(j) * weight;
      blue += colors.getZ(j) * weight;
    }
    normal.normalize();
    center.addScaledVector(normal, 0.0011);
    rotation.setFromUnitVectors(up, normal).multiply(turn.setFromAxisAngle(up, random() * Math.PI * 2));
    const light = 0.54 + Math.max(0, normal.dot(lightDirection)) * 0.51;
    const variation = random();
    const tone = light * (standalone ? 0.99 + variation * 0.04 : 0.95 + variation * 0.12);
    color.setRGB(red * tone, green * tone, blue * tone);
    const radius = spacing / Math.sqrt(densities[face]) * (standalone ? 0.56 + random() * 0.09 : 0.21 + random() * 0.20);
    const transverseRadius = radius * (0.74 + random() * 0.21);
    const opacity = standalone ? 0.92 + random() * 0.07 : 0.83 + random() * 0.16;
    points.push({ p: center.toArray(), s: [radius, standalone ? 0.0007 : 0.0005, transverseRadius],
      c: `#${color.getHexString()}`, a: opacity, rotation: rotation.toArray() });
  }

  const batch = new GaussianBatch(points, { blend: "alpha" });
  batch.mesh.name = "石雕表面高斯";
  batch.mesh.geometry.boundingSphere = geometry.boundingSphere.clone();
  batch.mesh.geometry.boundingSphere.radius += spacing * 3;
  batch.mesh.frustumCulled = true;
  return batch;
}
