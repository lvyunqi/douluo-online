import { BufferGeometry, ExtrudeGeometry, Float32BufferAttribute, Group, Mesh, Shape } from "three";
import { bakeStatic, box, cone, cyl, ico, torus } from "../../reference/majo-world/core/geo.js";
import { flat, glow } from "../../reference/majo-world/core/mats.js";
import { hash2 } from "../../reference/majo-world/core/util.js";
import { villagePlots } from "./exploration-farm-layout.js";

export const explorationKinds = {
  village: "田野村落",
  town: "商贸小城",
  harbor: "海滨渔村",
  ruins: "古代遗迹",
  observatory: "高地观星台",
  caravan: "商队营地",
  shrine: "山野祠堂",
};

const themes = {
  field: [0xd9c5a3, 0xbda689, 0x8b5743, 0xb3945c, 0xa7906d],
  coast: [0xe4dcca, 0xb8c8c3, 0x39746f, 0x47647d, 0xb1a994],
  desert: [0xdbb379, 0xc79364, 0x8c533c, 0x596e68, 0xc6a170],
  snow: [0xc1cbd0, 0xa1a6b6, 0x475572, 0x77535b, 0x9a9d9c],
  forest: [0xbcb594, 0xb49979, 0x426554, 0x76503c, 0xa79876],
};

const gableShape = new Shape();
gableShape.moveTo(-0.5, 0).lineTo(0.5, 0).lineTo(0, 1).closePath();
const gableGeometry = new ExtrudeGeometry(gableShape, { depth: 1, bevelEnabled: false });
gableGeometry.translate(0, 0, -0.5).rotateY(Math.PI / 2);
gableGeometry.userData.shared = true;

const hipGeometry = new BufferGeometry();
hipGeometry.setAttribute("position", new Float32BufferAttribute([
  -0.5, 0, 0.5, 0.5, 0, 0.5, 0.24, 1, 0, -0.24, 1, 0,
  0.5, 0, -0.5, -0.5, 0, -0.5,
], 3));
hipGeometry.setIndex([0, 1, 2, 0, 2, 3, 1, 4, 2, 4, 5, 3, 4, 3, 2, 5, 0, 3]);
hipGeometry.computeVertexNormals();
hipGeometry.userData.shared = true;

function palette(theme) {
  const [wall, accent, roof, alternate, trail] = themes[theme] ?? themes.field;
  return {
    wall: flat(wall, { surface: "plaster" }), accent: flat(accent, { surface: "plaster" }),
    roof: flat(roof, { surface: "tile" }), alternate: flat(alternate, { surface: "tile" }),
    trail: flat(trail, { surface: "earth" }),
    stone: flat(0x817e71, { surface: "stone" }), trim: flat(0xc2b9a3, { surface: "stone" }),
    beam: flat(0x624634, { surface: "wood" }), dark: flat(0x373936, { surface: "wood" }),
    brass: flat(0xbba05e, { surface: "metal" }), lantern: glow(0xffc77a, 1.12),
    cloth: flat(0xab5f52, { surface: "cloth" }), leaf: flat(0x657746), grain: flat(0xbba053, { surface: "thatch" }),
    ripple: flat(0x5c9698),
  };
}

// Scale shared units so variations do not grow the primitive cache.
function block(parent, w, h, d, material, x, y, z) {
  const mesh = box(1, 1, 1, material, x, y, z);
  mesh.scale.set(w, h, d);
  parent.add(mesh);
  return mesh;
}

function column(parent, radius, h, material, x, y, z, segments = 8) {
  const mesh = cyl(1, 1, 1, material, x, y, z, segments);
  mesh.scale.set(radius, h, radius);
  parent.add(mesh);
  return mesh;
}

function roof(parent, w, d, y, rise, material, beam, ridge = true) {
  const half = d / 2 + 0.34;
  const length = Math.hypot(half, rise);
  for (const side of [-1, 1]) {
    const plane = block(parent, w + 0.72, 0.23, length + 0.1, material, 0, y + rise / 2, side * half / 2);
    plane.rotation.x = side * Math.atan2(rise, half);
  }
  if (ridge) block(parent, w + 0.8, 0.24, 0.29, beam, 0, y + rise, 0);
}

function foundationY(groundY, x, z, w, d, yaw) {
  const sin = Math.sin(yaw), cos = Math.cos(yaw);
  const center = groundY(x, z);
  let low = center, high = center;
  for (const a of [-w / 2, w / 2]) for (const b of [-d / 2, d / 2]) {
    const y = groundY(x + a * cos + b * sin, z - a * sin + b * cos);
    low = Math.min(low, y);
    high = Math.max(high, y);
  }
  return { low, high };
}

function street(root, groundY, material, x, z, w, d, lift = 0.13, step = 3) {
  const verts = [], indices = [];
  const cols = Math.ceil(w / step), rows = Math.ceil(d / step);
  for (let row = 0; row <= rows; row++) for (let col = 0; col <= cols; col++) {
    const a = x + (col / cols - 0.5) * w, b = z + (row / rows - 0.5) * d;
    verts.push(a, groundY(a, b) + lift, b);
    if (row < rows && col < cols) {
      const corner = row * (cols + 1) + col;
      indices.push(corner, corner + cols + 1, corner + 1, corner + 1, corner + cols + 1, corner + cols + 2);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(verts, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  root.add(new Mesh(geometry, material));
}

function house(set, x, z, yaw, shape, index) {
  const { root, mats, mobile, groundY, solids, theme } = set;
  const [w, d, h] = shape;
  const floor = foundationY(groundY, x, z, w + 0.32, d + 0.32, yaw);
  const base = floor.high + 0.1;
  const rise = (h > 4.7 ? 2.0 : 1.4) + (theme === "snow" ? 0.75 : theme === "desert" ? -0.45 : 0);
  const group = new Group();
  group.position.set(x, base, z);
  group.rotation.y = yaw;
  root.add(group);
  const footing = base - floor.low + 0.42;
  block(group, w + 0.32, footing, d + 0.32, mats.stone, 0, -footing / 2 + 0.12, 0);
  const facade = index % 3 === 1 ? mats.accent : mats.wall;
  const roofMat = index % 3 === 0 ? mats.alternate : mats.roof;
  const gableBase = rise * 0.34 / (d / 2 + 0.34);
  block(group, w, h + gableBase, d, facade, 0, (h + gableBase) / 2, 0);
  block(group, w + 0.14, 0.2, d + 0.14, mats.beam, 0, h - 0.16, 0);
  if (index % 3 === 2 && h > 4.7 && theme !== "snow") {
    const hip = new Mesh(hipGeometry, roofMat);
    hip.position.y = h + gableBase - 0.015;
    hip.scale.set(w + 0.72, rise - gableBase + 0.075, d + 0.68);
    group.add(hip);
    block(group, w + 0.73, 0.14, d + 0.69, roofMat, 0, hip.position.y, 0);
    block(group, (w + 0.72) * 0.48, 0.17, 0.22, mats.beam, 0, h + rise + 0.055, 0);
  } else {
    const gable = new Mesh(gableGeometry, facade);
    gable.position.y = h + gableBase;
    gable.scale.set(w, rise - gableBase, d);
    group.add(gable);
    roof(group, w, d, h, rise, roofMat, mats.beam);
  }
  block(group, 1.2, 2.1, 0.12, mats.dark, 0, 1.06, d / 2 + 0.04);
  block(group, 1.64, 0.18, 0.51, mats.trim, 0, 0.06, d / 2 + 0.28);
  if (theme === "snow" || theme === "forest") for (const side of [-1, 1]) {
    for (const depth of [-1, 1]) block(group, 0.22, h, 0.22, mats.beam, side * (w / 2 - 0.06), h / 2, depth * (d / 2 - 0.06));
  }
  if (theme === "desert") {
    block(group, w + 0.30, 0.23, d + 0.31, mats.trim, 0, h * 0.65, 0);
    block(group, w * 0.56, 0.22, 0.19, mats.accent, 0, 2.48, d / 2 + 0.12);
  }
  if (!mobile) {
    block(group, 1.58, 0.2, 0.21, mats.beam, 0, 2.18, d / 2 + 0.1);
    const chimneyX = index % 2 ? w * 0.33 : -w * 0.33;
    block(group, 0.68, 1.95, 0.65, mats.stone, chimneyX, h + 0.71, -d * 0.23);
    block(group, 0.84, 0.16, 0.81, mats.trim, chimneyX, h + 1.73, -d * 0.23);
  }
  for (const wx of [-w * 0.28, w * 0.28]) {
    for (const wy of h > 4.7 ? [1.6, h - 1.3] : [1.65]) {
      block(group, 0.8, 1.08, 0.11, mats.dark, wx, wy, d / 2 + 0.035);
      if (!mobile) {
        block(group, 1.01, 0.13, 0.23, mats.trim, wx, wy - 0.51, d / 2 + 0.08);
        block(group, 0.09, 1.06, 0.09, mats.beam, wx, wy, d / 2 + 0.09);
        block(group, 0.09, 0.96, 0.11, mats.beam, wx - 0.45, wy, d / 2 + 0.09);
        block(group, 0.09, 0.96, 0.11, mats.beam, wx + 0.45, wy, d / 2 + 0.09);
        block(group, 0.76, 0.09, 0.09, mats.beam, wx, wy, d / 2 + 0.09);
      }
    }
  }
  if (!mobile && index % 3 === 0) {
    const awning = block(group, 2.18, 0.11, 1.20, mats.cloth, 0, 2.47, d / 2 + 0.57);
    awning.rotation.x = 0.22;
    block(group, 2.18, 0.22, 0.10, mats.cloth, 0, 2.24, d / 2 + 1.12);
  }
  for (const side of [-1, 1]) {
    block(group, 0.11, 0.92, 0.66, mats.dark, side * (w / 2 + 0.025), h * 0.59, 0);
    block(group, 0.72, 0.90, 0.12, mats.dark, side * w * 0.29, h * 0.57, -d / 2 - 0.04);
    if (mobile) continue;
    block(group, 0.20, 0.13, 0.87, mats.trim, side * (w / 2 + 0.04), h * 0.59 - 0.46, 0);
    block(group, 1.02, 0.11, 0.24, mats.trim, side * w * 0.29, h * 0.57 - 0.45, -d / 2 - 0.07);
    if (index % 3 === 1) {
      block(group, 0.13, h, 0.16, mats.beam, side * (w / 2 - 0.16), h / 2, -d / 2);
      const brace = block(group, 0.10, 1.2, 0.10, mats.beam, side * (w / 2 - 0.50), h - 0.73, -d / 2);
      brace.rotation.z = side * 0.56;
    }
  }
  solids.push({ x, z, width: w, depth: d, yaw, y0: floor.low - 0.2, y1: base + h + rise, eaves: 0.4 });
}

function place(set, x, z, yaw = 0) {
  const group = new Group();
  group.position.set(x, set.groundY(x, z), z);
  group.rotation.y = yaw;
  set.root.add(group);
  return group;
}

function lamp(set, x, z) {
  const group = place(set, x, z);
  const { mats } = set;
  block(group, 0.42, 0.23, 0.42, mats.stone, 0, 0.1, 0);
  block(group, 0.13, 2.8, 0.13, mats.dark, 0, 1.48, 0);
  block(group, 0.45, 0.1, 0.45, mats.brass, 0, 2.76, 0);
  block(group, 0.34, 0.44, 0.34, mats.lantern, 0, 3.00, 0);
  block(group, 0.48, 0.17, 0.48, mats.dark, 0, 3.28, 0);
}

function stall(set, x, z, yaw, index) {
  const group = place(set, x, z, yaw);
  const { mats, mobile } = set;
  for (const a of [-1.32, 1.32]) for (const b of [-0.81, 0.81]) block(group, 0.13, 2.6, 0.13, mats.beam, a, 1.27, b);
  const canvas = block(group, 3.04, 0.16, 1.97, index % 2 ? mats.alternate : mats.cloth, 0, 2.53, 0);
  canvas.rotation.x = 0.14;
  block(group, 2.48, 0.8, 0.72, mats.beam, 0, 0.4, 0.49);
  block(group, 2.78, 0.12, 0.95, mats.trim, 0, 0.85, 0.49);
  if (!mobile) for (const a of [-0.85, 0, 0.86]) {
    block(group, 0.56, 0.17, 0.50, mats.dark, a, 0.97, 0.49);
    block(group, 0.47, 0.10, 0.42, a === 0 ? mats.leaf : mats.grain, a, 1.08, 0.49);
  }
}

function well(set, x, z, roofed) {
  const group = place(set, x, z);
  const { mats } = set;
  column(group, 1.62, 0.78, mats.stone, 0, 0.38, 0, 10);
  column(group, 1.7, 0.20, mats.trim, 0, 0.82, 0, 10);
  column(group, 1.18, 0.04, mats.ripple, 0, 0.93, 0, 10);
  if (roofed) {
    for (const a of [-1.23, 1.23]) block(group, 0.17, 2.7, 0.17, mats.beam, a, 1.76, 0);
    roof(group, 2.97, 1.96, 3.05, 0.74, mats.roof, mats.beam);
    block(group, 2.57, 0.15, 0.15, mats.beam, 0, 1.88, 0);
    block(group, 0.06, 0.79, 0.06, mats.dark, 0, 1.47, 0);
  }
  set.solids.push({ x, z, width: 3.1, depth: 3.1, yaw: 0, y0: group.position.y - 0.2, y1: group.position.y + 0.88 });
}

function tent(set, x, z, yaw, index) {
  const group = place(set, x, z, yaw);
  const { mats } = set;
  roof(group, 4.3, 4.5, 0.7, 2.2, index % 2 ? mats.alternate : mats.cloth, mats.beam, false);
  block(group, 4, 1.28, 2.2, mats.accent, 0, 0.64, 0);
  for (const a of [-1.77, 1.77]) block(group, 0.12, 2.23, 0.12, mats.beam, a, 1.13, 0);
  set.solids.push({ x, z, width: 4, depth: 2.2, yaw, y0: group.position.y - 0.2, y1: group.position.y + 1.28 });
}

function doorway(group, width, y, z, mats) {
  for (const x of [-width / 2, width / 2]) {
    block(group, 0.79, y, 0.84, mats.stone, x, y / 2, z);
    block(group, 0.96, 0.16, 0.99, mats.trim, x, y, z);
  }
  block(group, width + 0.9, 0.43, 0.86, mats.trim, 0, y + 0.32, z);
}

function pedestal(set, group, radius, material) {
  const { x, y, z } = group.position;
  const { low } = foundationY(set.groundY, x, z, radius * 2, radius * 2, 0);
  const height = y - low + 0.62;
  column(group, radius, height, material, 0, 0.24 - height / 2, 0);
  return low - 0.38;
}

function terracedFields(set, x, z) {
  const { root, groundY, mats, mobile } = set;
  street(root, groundY, mats.trail, x, z, 14, 15);
  for (const dx of [-5.2, -2.6, 0, 2.6, 5.2]) {
    street(root, groundY, mats.grain, x + dx, z, 1.29, 13, 0.19);
    if (mobile) continue;
    for (const dz of [-5.3, -2.3, 0.7, 3.7, 6.1]) {
      const group = place(set, x + dx, z + dz);
      block(group, 1.16, 0.36, 1.42, mats.leaf, 0, 0.22, 0);
    }
  }
}

function plantRow(vertices, groundY, seed, x, z, length, crop, mobile) {
  const barley = crop === "barley";
  const rootCrop = crop === "roots" || crop === "winter";
  const spacing = mobile ? 2.03 : 1.37;
  const count = Math.floor(length / spacing);
  for (let i = 0; i < count; i++) {
    const jitter = hash2(x * 7 + seed, i + z * 13);
    const a = x + (jitter - 0.5) * 0.43;
    const b = z + (i - (count - 1) / 2) * spacing + (jitter - 0.5) * 0.57;
    const y = groundY(a, b) + 0.13;
    const size = 0.80 + 0.35 * jitter;
    const leaves = barley ? 3 : mobile ? 3 : 4;
    const height = (barley ? 0.95 : rootCrop ? 0.34 : 0.48) * size;
    const spread = (barley ? 0.34 : rootCrop ? 0.31 : 0.47) * size;
    for (let leaf = 0; leaf < leaves; leaf++) {
      const angle = jitter * 6.28 + leaf * 2 * Math.PI / leaves;
      const dx = Math.cos(angle), dz = Math.sin(angle);
      const w = (barley ? 0.13 : rootCrop ? 0.13 : 0.21) * size;
      const hub = [a + dx * spread * 0.55, y + height * 0.57, b + dz * spread * 0.55];
      const tip = [a + dx * spread, y + height, b + dz * spread];
      const left = [hub[0] + dz * w, hub[1] - 0.09, hub[2] - dx * w];
      const right = [hub[0] - dz * w, hub[1] - 0.09, hub[2] + dx * w];
      vertices.push(a, y, b, ...hub, ...left, ...left, ...hub, ...tip,
        a, y, b, ...right, ...hub, ...hub, ...right, ...tip);
    }
  }
  return count;
}

function cart(set, x, z, yaw) {
  const { mobile, mats } = set;
  const group = place(set, x, z, yaw);
  block(group, 1.32, 0.16, 1.95, mats.beam, 0, 0.73, 0);
  for (const side of [-1, 1]) {
    block(group, 0.12, 0.38, 2.02, mats.beam, side * 0.65, 0.97, 0);
    block(group, 0.11, 0.11, 1.47, mats.beam, side * 0.47, 0.72, -1.56).rotation.x = -0.12;
    const wheel = torus(0.54, 0.087, mats.dark, side * 0.81, 0.64, 0.23, 4, mobile ? 8 : 12);
    wheel.rotation.y = Math.PI / 2;
    group.add(wheel);
    for (let i = 0; i < (mobile ? 2 : 3); i++) {
      block(group, 0.08, 1.08, 0.08, mats.trim, side * 0.81, 0.64, 0.23).rotation.x = i * Math.PI / (mobile ? 2 : 3);
    }
    column(group, 0.15, 0.22, mats.beam, side * 0.83, 0.64, 0.23, 6).rotation.z = Math.PI / 2;
  }
  for (const edge of [-1, 1]) block(group, 1.22, 0.38, 0.12, mats.beam, 0, 0.97, edge * 0.95);
  for (const offset of [-0.31, 0.31]) {
    column(group, 0.31, 0.92, mats.grain, offset, 1.11, 0.24, 6).rotation.x = Math.PI / 2;
    column(group, 0.32, 0.08, mats.dark, offset, 1.11, 0.24, 6).rotation.x = Math.PI / 2;
  }
}

function farmTools(set, x, z) {
  const { mats } = set;
  const group = place(set, x, z, 0.41);
  block(group, 0.15, 1.46, 0.15, mats.beam, 0, 0.69, 0);
  block(group, 2.16, 0.12, 0.15, mats.beam, 0, 1.00, 0);
  for (const offset of [-0.86, 0.81]) block(group, 0.14, 1.32, 0.14, mats.beam, offset, 0.64, 0);
  const shovel = new Group();
  shovel.position.set(-0.48, 0.08, 0.42);
  shovel.rotation.set(-0.30, 0.13, -0.16);
  group.add(shovel);
  block(shovel, 0.07, 1.06, 0.07, mats.beam, 0, 0.72, 0);
  block(shovel, 0.32, 0.32, 0.075, mats.stone, 0, 0.16, 0).rotation.z = Math.PI / 4;
  block(shovel, 0.22, 0.08, 0.08, mats.beam, 0, 1.26, 0);
  const rake = new Group();
  rake.position.set(0.42, 0.10, 0.43);
  rake.rotation.set(-0.32, 0, 0.17);
  group.add(rake);
  block(rake, 0.065, 1.16, 0.07, mats.beam, 0, 0.75, 0);
  block(rake, 0.47, 0.08, 0.08, mats.dark, 0, 0.16, 0);
  for (const tine of [-0.2, -0.1, 0, 0.1, 0.2]) {
    block(rake, 0.045, 0.14, 0.04, mats.dark, tine, 0.07, 0);
  }
  column(group, 0.33, 0.51, mats.beam, 1.58, 0.24, 0.04, 7);
  column(group, 0.35, 0.11, mats.trim, 1.58, 0.47, 0.04, 7);
  column(group, 0.27, 0.05, mats.leaf, 1.58, 0.52, 0.04, 7);
}

function villageFarm(set, plots, seed) {
  const { root, groundY, mats, mobile } = set;
  if (plots.length === 0) return;
  const soil = flat(0x694c33, { surface: "earth" });
  const furrow = flat(0x8b6546, { surface: "earth" });
  const plantsByMaterial = new Map();
  // Keep the planting surface close to uneven terrain even when the crops use mobile geometry.
  const detailStep = 2;
  let planted = 0, area = 0;
  for (const [plot, [x, z, width, depth, crop]] of plots.entries()) {
    area += width * depth;
    street(root, groundY, soil, x, z, width, depth, 0.16, detailStep);
    const matsForPlot = crop === "barley" ? mats.grain : mats.leaf;
    const vertices = plantsByMaterial.get(matsForPlot) ?? [];
    plantsByMaterial.set(matsForPlot, vertices);
    const rows = Math.max(3, Math.floor((width - 1.4) / (mobile ? 2.85 : 2.25)));
    for (let i = 0; i < rows; i++) {
      const rowX = x + ((i + 0.5) / rows - 0.5) * (width - 1.2);
      const length = depth - 2;
      street(root, groundY, furrow, rowX, z, crop === "barley" ? 1.24 : 1.06, length, 0.28, detailStep);
      planted += plantRow(vertices, groundY, seed + plot * 83, rowX, z, length, crop, mobile);
      if (crop === "irrigated") {
        street(root, groundY, mats.ripple, rowX - 0.82, z, 0.39, length, 0.26, detailStep);
      }
    }
    if (crop === "winter") {
      for (const dx of [-width * 0.25, width * 0.25]) {
        const cover = place(set, x + dx, z - depth * 0.32);
        roof(cover, 1.52, 1.32, 0.20, 0.58, mats.trim, mats.beam, false);
      }
    }
  }
  for (const [material, vertices] of plantsByMaterial) {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(vertices, 3));
    geometry.computeVertexNormals();
    root.add(new Mesh(geometry, material));
  }
  const [cartX, cartZ, , cartDepth] = plots[0];
  const [toolsX, toolsZ, , toolsDepth] = plots.at(-1);
  cart(set, cartX, cartZ - cartDepth / 2 - 1.4, Math.PI / 2 + 0.12);
  farmTools(set, toolsX, toolsZ + toolsDepth / 2 + 1.1);
  root.userData.farm = { plots: plots.length, area, planted, carts: 1, tools: 2 };
}

function orchard(set, x, z) {
  const { mats, mobile } = set;
  for (const dx of [-4, 4]) for (const dz of [-4.8, 0, 4.8]) {
    const group = place(set, x + dx, z + dz);
    column(group, 0.17, 2.44, mats.beam, 0, 1.2, 0, 5);
    const crown = ico(1.67, mats.leaf, 0, 2.59, 0, mobile ? 0 : 1);
    crown.scale.set(1.16, 0.81, 1.04);
    group.add(crown);
    if (!mobile) for (const [a, b] of [[-0.79, 1], [0.73, -0.93], [1.2, 0.41]]) {
      group.add(ico(0.16, mats.cloth, a, 2.49, b));
    }
  }
}

function streetGarden(set, x, z, yaw, tree) {
  const { mats, mobile } = set;
  const group = place(set, x, z, yaw);
  block(group, 3.4, 0.34, 1.36, mats.stone, 0, 0.16, 0);
  block(group, 3.52, 0.14, 1.45, mats.trim, 0, 0.36, 0);
  block(group, 3.16, 0.10, 1.11, mats.dark, 0, 0.45, 0);
  for (const a of [-1.02, 0, 1.02]) {
    const shrub = ico(0.52, mats.leaf, a, 0.65, 0, 0);
    shrub.scale.set(1, 0.72, 0.85);
    group.add(shrub);
    if (!mobile) group.add(ico(0.15, a === 0 ? mats.grain : mats.cloth, a, 0.91, a * 0.16, 0));
  }
  if (!tree) return;
  column(group, 0.18, 3.25, mats.beam, 0, 1.86, 0, 6);
  const crown = ico(1.73, mats.leaf, 0, 3.63, 0, mobile ? 0 : 1);
  crown.scale.set(1.12, 0.96, 0.84);
  group.add(crown);
}

function dryingRacks(set, x, z) {
  const { mats, mobile } = set;
  for (const dx of [-4.6, 4.6]) {
    const group = place(set, x + dx, z);
    for (const a of [-2.65, 2.65]) for (const b of [-1.65, 1.65]) {
      block(group, 0.18, 2.73, 0.18, mats.beam, a, 1.33, b);
    }
    for (const b of [-1.65, 1.65]) {
      block(group, 5.7, 0.13, 0.16, mats.dark, 0, 2.66, b);
      if (!mobile) for (const a of [-2, -1, 0, 1, 2]) {
        const fish = ico(1, mats.ripple, a, 2.3, b);
        fish.scale.set(0.15, 0.41, 0.10);
        fish.rotation.z = a * 0.13;
        group.add(fish);
      }
    }
    block(group, 5.6, 0.17, 3.49, mats.grain, 0, 2.75, 0);
    for (const a of [-1.6, 0, 1.6]) column(group, 0.42, 0.62, mats.beam, a, 0.28, 0);
  }
}

function windmill(set, x, z) {
  const { mats, mobile } = set;
  const group = place(set, x, z);
  const base = group.position.y;
  const bottom = pedestal(set, group, 2.35, mats.stone);
  const tower = cyl(1.64, 2.15, 6.8, mats.wall, 0, 3.5, 0, 8);
  group.add(tower, cone(2.23, 2.4, mats.roof, 0, 8.15, 0, 8));
  block(group, 0.86, 1.68, 0.2, mats.dark, 0, 0.95, 2.04);
  for (let i = 0; i < 4; i++) {
    const arm = new Group();
    arm.position.set(0, 5.85, 2.25);
    arm.rotation.z = Math.PI * (0.15 + i / 2);
    group.add(arm);
    block(arm, 0.18, 4.65, 0.2, mats.beam, 0, 2.25, 0);
    block(arm, 0.88, 2.65, 0.14, mats.trim, 0.41, 3.07, 0.08);
    if (!mobile) for (const y of [2.11, 2.83, 3.55, 4.26]) block(arm, 0.98, 0.11, 0.21, mats.beam, 0.40, y, 0.1);
  }
  column(group, 0.34, 0.43, mats.dark, 0, 5.85, 2.32).rotation.x = Math.PI / 2;
  set.solids.push({ x, z, width: 4, depth: 4, yaw: 0, y0: bottom, y1: base + 8.6 });
}

function clocktower(set, x, z) {
  const { mats, mobile } = set;
  const group = place(set, x, z);
  const base = group.position.y;
  const { low } = foundationY(set.groundY, x, z, 6.75, 6.75, 0);
  const height = base - low + 1.22;
  block(group, 6.75, height, 6.75, mats.stone, 0, 0.77 - height / 2, 0);
  block(group, 5.8, 10.7, 5.8, mats.wall, 0, 5.42, 0);
  block(group, 6.1, 0.38, 6.1, mats.trim, 0, 4.63, 0);
  block(group, 6.1, 0.38, 6.1, mats.trim, 0, 10.49, 0);
  block(group, 1.7, 2.66, 0.16, mats.dark, 0, 1.35, 2.94);
  for (const yaw of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
    const dial = new Group();
    dial.rotation.y = yaw;
    group.add(dial);
    column(dial, 1.06, 0.11, mats.brass, 0, 8.69, 2.97, 16).rotation.x = Math.PI / 2;
    column(dial, 0.86, 0.08, mats.dark, 0, 8.69, 3.05, 16).rotation.x = Math.PI / 2;
    block(dial, 0.09, 0.63, 0.07, mats.trim, 0, 8.89, 3.13).rotation.z = 0.23;
    block(dial, 0.09, 0.45, 0.07, mats.trim, 0.1, 8.63, 3.13).rotation.z = 1.29;
    if (!mobile) for (const [dx, dy] of [[0, 0.68], [0, -0.68], [-0.68, 0], [0.68, 0]]) {
      block(dial, 0.11, 0.11, 0.06, mats.brass, dx, 8.69 + dy, 3.13);
    }
  }
  const spire = cone(4.68, 5.85, mats.roof, 0, 13.65, 0, 4);
  spire.rotation.y = Math.PI / 4;
  group.add(spire);
  column(group, 0.14, 1.45, mats.brass, 0, 17, 0);
  set.solids.push({ x, z, width: 6.1, depth: 6.1, yaw: 0, y0: low - 0.45, y1: base + 15 });
}

function beacon(set, x, z) {
  const group = place(set, x, z);
  const { mats } = set;
  const base = group.position.y;
  const bottom = pedestal(set, group, 2.55, mats.stone);
  group.add(cyl(1.48, 1.98, 8.4, mats.wall, 0, 4.4, 0, 10));
  column(group, 1.78, 0.45, mats.cloth, 0, 4.3, 0, 10);
  column(group, 2.12, 0.32, mats.trim, 0, 8.78, 0, 10);
  column(group, 1.39, 1.45, mats.lantern, 0, 9.56, 0, 10);
  for (let i = 0; i < 8; i++) {
    const angle = i * Math.PI / 4;
    block(group, 0.15, 1.67, 0.15, mats.dark, Math.cos(angle) * 1.42, 9.57, Math.sin(angle) * 1.42);
  }
  group.add(cone(1.94, 1.96, mats.roof, 0, 11.15, 0, 10));
  block(group, 0.89, 1.71, 0.22, mats.dark, 0, 0.98, 1.96);
  set.solids.push({ x, z, width: 4.3, depth: 4.3, yaw: 0, y0: bottom, y1: base + 11.7 });
}

function stoneCircle(set, x, z, observatory) {
  const group = place(set, x, z);
  const { mats, mobile } = set;
  const radius = observatory ? 7.8 : 9.6;
  for (let i = 0; i < 8; i++) {
    const angle = i * Math.PI / 4;
    const dx = Math.sin(angle) * radius, dz = Math.cos(angle) * radius;
    const pedestal = place(set, x + dx, z + dz, angle);
    const h = observatory ? 2 + (i % 2) * 0.65 : 1 + (i % 3) * 0.88;
    block(pedestal, 1.67, 0.33, 1.65, mats.trim, 0, 0.1, 0);
    block(pedestal, 1.18, h, 1.12, mats.stone, 0, h / 2, 0).rotation.z = observatory ? 0 : (i % 2 ? -0.11 : 0.1);
    block(pedestal, 1.27, 0.24, 1.21, mats.trim, 0, h, 0);
    if (!mobile || observatory) block(pedestal, 0.42, 0.47, 0.07, mats.brass, 0, h * 0.62, 0.61).rotation.z = Math.PI / 4;
    set.solids.push({ x: x + dx, z: z + dz, width: 1.36, depth: 1.36, yaw: angle,
      y0: pedestal.position.y - 0.2, y1: pedestal.position.y + h });
  }
  if (observatory) {
    column(group, 4.0, 0.32, mats.trim, 0, 0.12, 0, 16);
    column(group, 2.75, 0.25, mats.stone, 0, 0.34, 0, 16);
    column(group, 0.72, 2.92, mats.stone, 0, 1.7, 0);
    group.add(ico(0.93, mats.ripple, 0, 3.64, 0, 1));
    const gimbal = new Group();
    gimbal.position.y = 3.64;
    group.add(gimbal);
    for (const [r, rx, ry] of [[2.01, 0.12, 0], [1.76, 1.14, 0.5], [1.52, 0.46, 1.22]]) {
      const ring = torus(r, 0.10, mats.brass, 0, 0, 0, mobile ? 4 : 6, mobile ? 16 : 24);
      ring.rotation.set(rx, ry, 0.35);
      gimbal.add(ring);
    }
    set.solids.push({ x, z, width: 1.6, depth: 1.6, yaw: 0, y0: group.position.y, y1: group.position.y + 3.3 });
  } else {
    doorway(group, 4.8, 4.4, 0, mats);
    block(group, 1.18, 0.13, 0.44, mats.brass, 0, 4.94, 0);
    for (const dx of [-2.4, 2.4]) set.solids.push({ x: x + dx, z, width: 0.86, depth: 0.9, yaw: 0,
      y0: group.position.y - 0.2, y1: group.position.y + 4.4 });
  }
}

function shrine(set, x, z) {
  const { mats, mobile } = set;
  const group = place(set, x, z);
  for (const side of [-1, 1]) for (const depth of [-1, 1]) {
    block(group, 0.45, 3.7, 0.45, mats.cloth, side * 2.47, 1.68, depth * 1.91);
    block(group, 0.68, 0.38, 0.68, mats.trim, side * 2.47, 0.15, depth * 1.91);
  }
  block(group, 6.18, 0.35, 4.97, mats.beam, 0, 3.49, 0);
  roof(group, 6.6, 5.13, 3.68, 1.36, mats.roof, mats.dark);
  roof(group, 3.6, 3.11, 4.75, 1.05, mats.alternate, mats.brass);
  block(group, 2.03, 0.78, 1.11, mats.stone, 0, 0.4, -0.76);
  block(group, 2.18, 0.16, 1.26, mats.trim, 0, 0.79, -0.76);
  for (const dx of [-0.64, 0, 0.64]) {
    column(group, 0.11, 0.44, mats.brass, dx, 1.06, -0.76, 6);
    column(group, 0.062, 0.15, mats.lantern, dx, 1.33, -0.76, 6);
  }
  if (!mobile) for (const [dx, dz] of [[-4, -2], [4, -2], [-4, 1], [4, 1]]) lamp(set, x + dx, z + dz);
}

function firepit(set, x, z) {
  const { mats } = set;
  const group = place(set, x, z);
  column(group, 1.31, 0.3, mats.dark, 0, 0.12, 0);
  for (let i = 0; i < 8; i++) {
    const angle = i * Math.PI / 4;
    block(group, 0.69, 0.37, 0.48, mats.stone, 1.16 * Math.sin(angle), 0.18, 1.16 * Math.cos(angle)).rotation.y = angle;
  }
  for (const dx of [-0.3, 0.3]) group.add(cone(0.29, 0.75, mats.lantern, dx, 0.51, 0, 5));
  set.solids.push({ x, z, width: 2.5, depth: 2.5, yaw: 0, y0: group.position.y - 0.2, y1: group.position.y + 0.39 });
}

function settlement(set, kind, seed, theme, id) {
  const { root, groundY, mats, mobile } = set;
  const town = kind === "town", harbor = kind === "harbor";
  const lots = town ? [-40, -30, -18.4, -7.6, 7.6, 18.4, 30, 40] : [-20, -8.2, 8.2, 20];
  const span = town ? 89 : 51;
  street(root, groundY, mats.trail, 0, 0, span, town ? 6.9 : 5.5);
  street(root, groundY, mats.trail, 0, 13, town ? 7 : 4.6, town ? 55 : 38, 0.16);
  street(root, groundY, town ? mats.trim : mats.trail, 0, 0, town ? 20 : 12, town ? 16 : 11, 0.21);
  for (const side of [-1, 1]) for (const [i, x] of lots.entries()) {
    const index = i + (side === 1 ? lots.length : 0);
    const variant = Math.floor(hash2(seed + 19, index + 31) * 3);
    const z = side * (10.1 + variant * 0.85 + (Math.abs(x) < 9 ? 3.55 : 0));
    const shape = town ? [[8.2, 7.7, 5.8], [8.7, 7.5, 7.2], [7.35, 7.15, 5.0]][variant] :
      [[6.2, 5.7, 3.45], [7.2, 6.45, 3.7], [6.8, 5.7, 4.7]][variant];
    house(set, x, z, side < 0 ? 0 : Math.PI, shape, variant);
  }
  if (town) {
    street(root, groundY, mats.trail, 0, 26, 59, 4.5);
    for (const [index, x] of [-20, -10, 10, 20].entries()) house(set, x, 32, Math.PI, [7.4, 6.9, 5.35], index);
    clocktower(set, 7.2, -25.8);
    for (const x of [-7, 7]) for (const z of [-5.95, 5.95]) stall(set, x, z, z < 0 ? 0 : Math.PI, x > 0 ? 1 : 0);
    for (const x of mobile ? [-20, 20] : [-34, -16, 16, 34]) for (const z of [-3.9, 3.9]) lamp(set, x, z);
    for (const x of [-29, -14, 14, 29]) for (const z of [-5.5, 5.5]) {
      streetGarden(set, x, z, 0, theme !== "snow" && (Math.abs(x) === 29 || theme === "forest"));
    }
    if (theme === "coast") dryingRacks(set, -33, 30);
    else if (theme === "forest") orchard(set, 35, 31);
    else if (theme === "desert") terracedFields(set, -35, 31);
    else for (const x of [-5.5, 5.5]) streetGarden(set, x, 38, Math.PI / 2, theme !== "snow");
  } else if (harbor) {
    beacon(set, 0, -18.35);
    for (const [index, x] of [-8, 8].entries()) stall(set, x, 21.6, Math.PI, index);
    for (const [x, z] of [[-16, -4], [15, 4]]) lamp(set, x, z);
    dryingRacks(set, 0, -26.3);
    streetGarden(set, -12, 4, 0, false);
    streetGarden(set, 12, -4, 0, false);
  } else if (theme === "forest") {
    if (id === "exploration-forestwatch" || id === "exploration-snowbough") windmill(set, 0, -19.3);
    else shrine(set, 0, -19.3);
    orchard(set, -11, 25);
  } else if (theme === "snow") {
    house(set, 0, -23, 0, [9.2, 8.4, 6.15], 1);
    stall(set, -10.8, 23.5, -Math.PI / 2, 0);
    stall(set, 10.8, 23.5, Math.PI / 2, 1);
    firepit(set, -6.95, 21);
    firepit(set, 6.95, 21);
  } else if (theme === "desert") {
    if (id === "exploration-sunwheel") windmill(set, 0, -21);
    else tent(set, 0, -21, 0, 0);
    tent(set, -11, 22, -Math.PI / 2, 1);
    lamp(set, -3.5, 23);
    lamp(set, 3.5, 23);
  } else {
    windmill(set, 0, -17.8);
  }
  villageFarm(set, villagePlots({ id, kind, theme }), seed);
  well(set, town ? 7 : 4.3, town ? 1.55 : 0, !town && !harbor);
}

function remote(set, kind) {
  const { root, groundY, mats, mobile } = set;
  street(root, groundY, mats.trail, 0, 15, 4.35, 30);
  if (kind === "ruins" || kind === "observatory") {
    stoneCircle(set, 0, -1, kind === "observatory");
    if (!mobile && kind === "ruins") for (const [x, z, angle] of [[-6, 4, 0.2], [5, -5, 1.3], [-3, -6, 2.2]]) {
      const group = place(set, x, z, angle);
      block(group, 2.9, 0.56, 0.9, mats.stone, 0, 0.17, 0).rotation.z = 0.18;
      block(group, 0.65, 0.38, 0.55, mats.trim, 1.8, 0.12, 0.4);
    }
  } else if (kind === "caravan") {
    street(root, groundY, mats.trail, 0, 0, 16, 16, 0.17);
    for (const [i, [x, z, yaw]] of [[-7.9, -4.2, 0.3], [0, -8.4, 0], [7.9, -4.2, -0.3], [6.5, 4.9, -0.6], [-6.5, 4.9, 0.6]].entries()) {
      tent(set, x, z, yaw, i);
    }
    firepit(set, 0, 0);
    lamp(set, -2.45, 12.25);
    lamp(set, 2.45, 12.25);
  } else {
    shrine(set, 0, -4);
    for (const [x, z] of [[-3, 8.5], [3, 8.5]]) lamp(set, x, z);
    const gate = place(set, 0, 11);
    doorway(gate, 3.4, 2.96, 0, mats);
    roof(gate, 4.7, 1.32, 3.5, 0.62, mats.alternate, mats.beam);
  }
}

/** Builds a static settlement in the site's local X/Z plane. Positive Z faces its main approach. */
export function createExplorationModel(site, { mobile = false, groundY = () => 0 } = {}) {
  const { id, kind, seed = 0, theme = kind === "harbor" ? "coast" : kind === "caravan" ? "desert" : "field" } = site;
  const root = new Group();
  root.name = `exploration-${kind}`;
  const mats = palette(theme);
  const solids = [];
  const set = { root, groundY, mats, mobile, solids, theme };
  if (kind === "town" || kind === "village" || kind === "harbor") settlement(set, kind, seed, theme, id);
  else remote(set, kind);
  root.userData.solids = solids;
  const model = bakeStatic(root, { castShadow: false });
  root.traverse((node) => {
    if (node.isMesh && !node.geometry.userData.shared) node.geometry.dispose();
  });
  return model;
}
