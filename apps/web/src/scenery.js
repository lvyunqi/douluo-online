import * as T from "three";
import { createVisualRandom } from "@worldforge/web";

const box = new T.BoxGeometry(),
  stone = new T.IcosahedronGeometry(1, 0);
const foliage = new T.IcosahedronGeometry(1, 1);
const pillar = new T.CylinderGeometry(0.82, 1, 1, 9);
const roof = new T.CylinderGeometry(0.46, 1, 1, 4);
roof.rotateY(Math.PI / 4);
const fabric = new T.CylinderGeometry(0.72, 1, 1, 12);
const head = new T.SphereGeometry(1, 12, 10);
const materials = new Map();
function colorMaterial(color) {
  if (!materials.has(color))
    materials.set(color, new T.MeshStandardMaterial({ color, roughness: 0.9 }));
  return materials.get(color);
}
export function traveler(id) {
  const body = new T.Group();
  const robe = [0x36776e, 0x586891, 0xa55658, 0x6d5985][id % 4];
  function part(parent, geo, shade, x, y, z, sx, sy, sz) {
    const mesh = new T.Mesh(geo, colorMaterial(shade));
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    parent.add(mesh);
    return mesh;
  }
  const legs = [],
    arms = [];
  for (const side of [-1, 1]) {
    const leg = new T.Group();
    leg.position.set(side * 0.125, 0.83, 0);
    body.add(leg);
    legs.push(leg);
    part(leg, pillar, 0x404957, 0, -0.33, 0, 0.115, 0.66, 0.123);
    part(leg, head, 0x463d39, 0, -0.72, 0.044, 0.12, 0.105, 0.16);
    const arm = new T.Group();
    arm.position.set(side * 0.235, 1.32, 0);
    body.add(arm);
    arms.push(arm);
    part(arm, fabric, robe, side * 0.045, -0.19, 0, 0.112, 0.41, 0.117);
    part(arm, head, 0xe9b99a, side * 0.055, -0.43, 0.01, 0.079, 0.094, 0.078);
  }
  part(body, fabric, robe, 0, 1.0, 0, 0.31, 0.61, 0.215);
  part(body, fabric, 0xe2c285, 0, 1.01, 0, 0.28, 0.062, 0.203);
  part(body, head, 0xfcceac, 0, 1.6, 0, 0.255, 0.278, 0.237);
  part(body, head, 0x373441, 0, 1.733, -0.035, 0.271, 0.195, 0.248);
  part(body, head, 0x3c3744, 0, 1.92, -0.13, 0.147, 0.15, 0.145);
  part(body, fabric, 0xdfaa66, 0, 1.834, -0.1, 0.136, 0.046, 0.139);
  for (const side of [-1, 1]) {
    part(body, head, 0x343546, side * 0.09, 1.627, 0.211, 0.026, 0.041, 0.016);
    part(body, head, 0x423745, side * 0.217, 1.61, 0.03, 0.057, 0.139, 0.066);
  }
  const lapel = part(
    body,
    box,
    0xf6dfb2,
    0.037,
    1.252,
    0.166,
    0.04,
    0.24,
    0.024,
  );
  lapel.rotation.z = -0.64;
  return {
    body,
    pose(phase, amount) {
      legs.forEach((leg, i) => {
        leg.rotation.x = Math.sin(phase + i * Math.PI) * 0.58 * amount;
        arms[i].rotation.x = -leg.rotation.x * 0.72;
      });
    },
  };
}

// Build the static landscape once. One instanced draw per shape shares geometry,
// material and vertex colours across hundreds of roofs, trees and meadow patches.
export function eastRoad(scene) {
  const random = createVisualRandom(131124);
  const batches = new Map(),
    transform = new T.Object3D();
  function add(geo, color, x, y, z, sx, sy, sz, ry = 0, rz = 0) {
    transform.position.set(x, y, z);
    transform.scale.set(sx, sy, sz);
    transform.rotation.set(0, ry, rz);
    transform.updateMatrix();
    if (!batches.has(geo)) batches.set(geo, []);
    batches.get(geo).push([transform.matrix.clone(), color]);
  }
  const timber = 0x955d49,
    tile = 0x365e60,
    trim = 0xd4ab71;
  function pavilion(x, z, w, h, open) {
    for (const side of [-1, 1])
      for (const end of [-1, 1]) {
        const px = x + side * w * 0.36,
          pz = z + end * w * 0.23;
        add(pillar, 0xe0c899, px, 0.33, pz, 0.43, 0.66, 0.43);
        add(pillar, timber, px, h * 0.5, pz, 0.29, h, 0.29);
        add(box, trim, px, h - 0.42, pz, 0.85, 0.3, 0.8, 0, side * 0.15);
      }
    if (!open) add(box, 0xe7d3aa, x, h * 0.43, z, w * 0.68, h * 0.8, w * 0.42);
    add(box, timber, x, h - 0.14, z, w * 0.99, 0.38, w * 0.58);
    add(roof, tile, x, h + 0.58, z, w * 0.88, 1.5, w * 0.58);
    add(box, 0x779686, x, h + 1.37, z, w * 0.72, 0.24, 0.24);
    for (const s of [-1, 1])
      add(
        box,
        tile,
        x + s * w * 0.39,
        h + 1.48,
        z,
        w * 0.11,
        0.18,
        0.22,
        0,
        s * 0.28,
      );
  }
  add(box, 0x97b977, 0, -0.46, 160, 760, 0.84, 1100);
  add(box, 0xd6c79a, 0, -0.006, 194, 8, 0.07, 478);
  pavilion(0, 13, 12, 5.2, true);
  for (const s of [-1, 1]) {
    add(box, 0xd3c7a9, s * 12, 1.15, 13, 15, 2.3, 0.9);
    add(box, tile, s * 12, 2.38, 13, 15, 0.22, 1.2);
    pavilion(s * 24, 11, 10, 5, false);
  }
  pavilion(-6, 397, 9, 4, false);
  for (let i = 0; i < 15; i++) {
    const z = -15 + random() * 408,
      side = i % 2 ? 1 : -1;
    pavilion(
      side * (19 + random() * 23),
      z,
      6 + random() * 4,
      3 + random() * 2,
      false,
    );
  }
  // A stream crosses the route at the bridge.
  add(box, 0x74b9b1, 0, 0.041, 92, 440, 0.024, 11);
  add(box, 0xcbaf87, 0, 0.13, 92, 7, 0.22, 14);
  for (const s of [-1, 1]) {
    add(box, timber, s * 3.45, 0.91, 92, 0.16, 0.16, 14);
    for (let k = -6; k <= 6; k += 3)
      add(pillar, trim, s * 3.45, 0.59, 92 + k, 0.14, 1.08, 0.14);
  }
  for (let i = 0; i < 100; i++) {
    const x = (random() - 0.5) * 230;
    if (Math.abs(x) > 4)
      add(
        box,
        0xc4ded2,
        x,
        0.067,
        92 + (random() - 0.5) * 10,
        0.4 + random() * 2,
        0.015,
        0.04,
      );
  }
  const greens = [0x699b70, 0x82ab6d, 0x97ba73, 0x6da587, 0xabc181],
    blooms = [0xe5ac9c, 0xf2c7ad, 0xd69496];
  for (let i = 0; i < 460; i++) {
    const x = (i % 2 ? 1 : -1) * (8 + random() * 132),
      z = -43 + random() * 520;
    if (Math.abs(z - 92) < 6 || (Math.abs(z - 13) < 6 && Math.abs(x) < 32))
      continue;
    const h = 2 + random() * 4,
      colors = random() < 0.09 ? blooms : greens;
    add(pillar, 0x765f49, x, h * 0.45, z, 0.26, h, 0.26);
    for (let k = 0; k < 5; k++) {
      const a = k * 2.4,
        r = k === 4 ? 0 : h * 0.31;
      add(
        foliage,
        colors[Math.floor(random() * colors.length)],
        x + Math.cos(a) * r,
        h + (k === 4 ? h * 0.32 : 0),
        z + Math.sin(a) * r,
        h * 0.54,
        h * 0.38,
        h * 0.53,
        a,
      );
    }
  }
  for (let i = 0; i < 1450; i++) {
    const z = -24 + random() * 443,
      x = (i % 2 ? 1 : -1) * (4.3 + random() * 44);
    if (Math.abs(z - 92) < 6) continue;
    add(
      stone,
      i % 5 ? 0x83ac69 : 0xb7bf76,
      x,
      0.08,
      z,
      0.22 + random() * 0.82,
      0.18 + random() * 0.27,
      0.23 + random() * 0.48,
      random() * 6,
    );
    if (i % 11 === 0) add(stone, 0xf1d3a1, x, 0.36, z, 0.13, 0.13, 0.13);
  }
  for (let i = 0; i < 80; i++) {
    const a = i * 0.37,
      r = 186 + random() * 260,
      h = 25 + random() * 95;
    add(
      stone,
      i % 2 ? 0x779994 : 0x83a5a0,
      Math.sin(a) * r,
      5,
      168 + Math.cos(a) * r,
      36 + random() * 40,
      h,
      47 + random() * 38,
      a,
    );
  }
  const mat = new T.MeshStandardMaterial({
    color: 0xffffff,
    flatShading: true,
  });
  const shade = new T.Color();
  for (const [geo, items] of batches) {
    const mesh = new T.InstancedMesh(geo, mat, items.length);
    items.forEach(([matrix, color], i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, shade.setHex(color));
    });
    mesh.computeBoundingSphere();
    scene.add(mesh);
  }
}
