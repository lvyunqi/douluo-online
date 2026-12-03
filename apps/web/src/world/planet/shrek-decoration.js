import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { flat } from "../../reference/majo-world/core/mats.js";
import { mulberry32 } from "../../reference/majo-world/core/util.js";

const CELL = 56;
const IRON = 0x303e3e;
const BRASS = 0x9a7240;
const IVORY = 0xe2d7be;
const up = new T.Vector3(0, 1, 0);

const gardens = {
  old: [0xa89a83, 0x8a593f, 0xb74d78, 0xe0ac76],
  market: [0xb3a38c, 0x8b5438, 0xd45d55, 0xe5ae4e],
  academy: [0xcdc6b3, 0x876447, 0x886fc1, 0xd2b4dc],
  outer: [0x9c9d87, 0x785037, 0xe4ce78, 0xc2674f],
  lakeside: [0xb5b2a3, 0x866248, 0x807bc0, 0xf1dcb3],
  shore: [0xb5b2a3, 0x866248, 0x807bc0, 0xf1dcb3],
  plaza: [0xd9cdb3, 0x8a6445, 0xb75d8e, 0xf1db9c],
  tiandou: [0xc4b5a1, 0x80543c, 0xbd5545, 0xefbf67],
  lingdou: [0xa4ae9b, 0x6c634c, 0xd38fae, 0xcae6d3],
  xingluo: [0xbebac0, 0x655646, 0x9176b0, 0xf0c66f],
  mingdu: [0xaeb6b7, 0x736449, 0x7bbdb0, 0xe4aa63],
};

const townLeaves = {
  tiandou: [0x985f38, 0xb67c3b, 0xce9f46, 0xe1b767],
  lingdou: [0x52735f, 0x668b6e, 0x80a77c, 0xa4b984],
  xingluo: [0x536d60, 0x678879, 0x7f9c91, 0x8faf9e],
  mingdu: [0x526d4b, 0x70874c, 0x93a361, 0xb1b874],
};

function primitives() {
  const geometries = {
    box: new T.BoxGeometry(),
    cap: new T.CylinderGeometry(0.46, 0.5, 1, 8),
    base: new T.CylinderGeometry(0.4, 0.5, 1, 8),
    flute: new T.CylinderGeometry(0.48, 0.5, 1, 16),
    shaft: new T.CylinderGeometry(0.4, 0.5, 1, 6),
    bead: new T.IcosahedronGeometry(0.5),
    crown: new T.IcosahedronGeometry(0.5, 1),
  };
  for (const geometry of Object.values(geometries)) {
    geometry.deleteAttribute("uv");
    if (!geometry.index) {
      geometry.setIndex(Array.from({ length: geometry.attributes.position.count }, (_, index) => index));
    }
  }
  return geometries;
}

function batchWriter(pieces, primitives) {
  const pose = new T.Object3D();
  const color = new T.Color();
  const from = new T.Vector3(), to = new T.Vector3(), delta = new T.Vector3();
  function piece(shape, tint, x, y, z, w, h, d, yaw = 0) {
    pose.position.set(x, y, z);
    pose.rotation.set(0, yaw, 0);
    pose.scale.set(w, h, d);
    append(shape, tint);
  }
  function append(shape, tint) {
    pose.updateMatrix();
    const geometry = primitives[shape].clone();
    geometry.applyMatrix4(pose.matrix);
    color.setHex(tint);
    const rgb = new Uint8Array(geometry.attributes.position.count * 3);
    const r = Math.round(color.r * 255), g = Math.round(color.g * 255), b = Math.round(color.b * 255);
    for (let i = 0; i < rgb.length; i += 3) {
      rgb[i] = r; rgb[i + 1] = g; rgb[i + 2] = b;
    }
    geometry.setAttribute("color", new T.BufferAttribute(rgb, 3, true));
    pieces.push(geometry);
  }
  function link(shape, tint, a, b, width, depth = width) {
    from.fromArray(a);
    to.fromArray(b);
    delta.subVectors(to, from);
    pose.position.addVectors(from, to).multiplyScalar(0.5);
    pose.scale.set(width, delta.length(), depth);
    pose.quaternion.setFromUnitVectors(up, delta.normalize());
    append(shape, tint);
  }
  return { piece, link };
}

function merge(pieces) {
  if (!pieces.length) return null;
  const geometry = mergeGeometries(pieces);
  for (const part of pieces) part.dispose();
  geometry.computeBoundingSphere();
  return geometry;
}

function lamp({ piece, link }, stone, ornate, near) {
  piece("base", stone, 0, 0.12, 0, 0.72, 0.3, 0.72);
  piece("base", IRON, 0, 0.38, 0, 0.39, 0.45, 0.39);
  piece("shaft", IRON, 0, 1.98, 0, 0.16, 3.25, 0.16);
  piece("cap", IRON, 0, 3.58, 0, 0.43, 0.15, 0.43);
  piece("cap", IRON, 0, 4.09, 0, 0.57, 0.13, 0.57);
  piece("base", BRASS, 0, 4.23, 0, 0.36, 0.19, 0.36);
  piece("bead", BRASS, 0, 4.37, 0, 0.13, 0.15, 0.13);
  for (const x of [-0.15, 0.15]) for (const z of [-0.15, 0.15]) {
    link("box", IRON, [x, 3.64, z], [x * 1.22, 4.03, z * 1.22], 0.035);
  }
  if (!near) return;
  for (const y of [0.58, 1.19, 3.29, 3.51, 4.02]) {
    const w = y === 4.02 ? 0.48 : y > 3 ? 0.22 : 0.25;
    piece("cap", BRASS, 0, y, 0, w, 0.035, w);
  }
  if (ornate) for (const side of [-1, 1]) {
    link("shaft", IRON, [0, 2.98, 0], [0.22 * side, 3.23, 0], 0.05);
    link("shaft", BRASS, [0.22 * side, 3.23, 0], [0.14 * side, 3.39, 0], 0.055);
  }
}

function bench({ piece, link }, wood, near) {
  for (const x of [-0.87, 0.87]) {
    for (const z of [-0.27, 0.25]) {
      piece("box", IRON, x, 0.055, z, 0.25, 0.14, 0.2);
      link("box", IRON, [x, 0, z], [x, 0.49, z * 0.83], 0.105);
    }
    link("box", IRON, [x, 0.46, -0.25], [x, 1.02, -0.36], 0.105);
    if (near) {
      link("shaft", IRON, [x, 0.46, 0.22], [x, 0.72, 0.23], 0.065);
      link("box", IRON, [x, 0.73, 0.25], [x, 0.75, -0.31], 0.1, 0.06);
    }
  }
  for (let i = 0; i < (near ? 4 : 2); i++) {
    const step = near ? 0.135 : 0.27;
    piece("box", i % 2 ? wood : 0x986e4a, 0, 0.48, -0.27 + step * (i + 0.5), 2.34, 0.075, step - 0.016);
  }
  for (const y of [0.72, 0.92]) {
    piece("box", wood, 0, y, -0.28 - (y - 0.72) * 0.24, 2.34, 0.153, 0.076);
  }
}

function bed({ piece, link }, [stone, , flower, accent], grass, near) {
  const [w, d, h] = grass ? [3.35, 2.3, 0.23] : [2.55, 1.12, 0.48];
  if (grass) {
    piece("box", 0x608b42, 0, h - 0.04, 0, w - 0.18, 0.25, d - 0.18);
  } else {
    piece("box", stone, 0, h * 0.43, 0, w - 0.1, h * 1.4, d - 0.1);
    piece("box", 0x565137, 0, h + 0.122, 0, w - 0.19, 0.045, d - 0.18);
  }
  const rim = grass ? 0.12 : 0.1;
  for (const side of [-1, 1]) {
    piece("box", stone, 0, h, side * (d - rim) / 2, w, rim, rim);
    piece("box", stone, side * (w - rim) / 2, h, 0, rim, rim, d - rim * 2);
    if (!grass && near) for (const x of [-0.81, 0, 0.81]) {
      piece("box", 0x898471, x, 0.22, side * d * 0.46, 0.046, 0.29, 0.033);
    }
  }
  const random = mulberry32(grass ? 792 : 433);
  const count = grass ? (near ? 24 : 10) : (near ? 28 : 12);
  for (let i = 0; i < count; i++) {
    const x = (random() - 0.5) * (w - 0.32), z = (random() - 0.5) * (d - 0.29);
    const y = h + (grass ? 0.015 : 0.14);
    const stem = 0.17 + random() * (grass ? 0.29 : 0.35);
    const a = random() * Math.PI * 2;
    const end = [x + Math.cos(a) * 0.12, y + stem, z + Math.sin(a) * 0.12];
    const leaf = i % 2 ? 0x537740 : 0x76954e;
    if (!grass || i % 4 === 0) {
      const span = 0.145 + random() * 0.09;
      link("box", leaf, [x, y, z], end, 0.035);
      piece("bead", i % 3 ? flower : accent, ...end, span, span * 0.65, span, a);
      if (near) {
        piece("bead", 0xefc473, end[0], end[1] + 0.043, end[2], span * 0.33, 0.063, span * 0.33);
        piece("bead", leaf, (x + end[0]) * 0.5 + 0.05, y + stem * 0.39, z, 0.21, 0.08, 0.12, a);
      }
    } else {
      link("box", leaf, [x, y, z], end, 0.07, 0.029);
      if (near) link("box", leaf, [x, y, z], [x - 0.14, y + stem * 0.76, z + 0.09], 0.06, 0.025);
    }
  }
}

function tree({ piece, link }, theme, near) {
  const pink = theme === "market" || theme === "plaza";
  const leaves = townLeaves[theme] ?? (pink ? [0xa56879, 0xc18697, 0xe2acb6, 0xc995a2] : [0x426b3d, 0x5d8247, 0x789857, 0x89a55a]);
  const bark = 0x66503e;
  link("shaft", bark, [-0.065, -0.34, 0], [0.12, 3.85, 0.03], 0.52);
  const random = mulberry32(pink ? 4471 : 401);
  const twig = mulberry32(816);
  for (let i = 0; i < 7; i++) {
    const a = i * 2.399963, r = i < 5 ? 1.42 + random() * 0.55 : 0.63;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const y = i < 5 ? 3.8 + random() * 1.23 : 5.15 + random() * 0.53;
    link("shaft", bark, [0.095, 2.34 + i * 0.21, 0], [x * 0.77, y + 0.18, z * 0.77], 0.18);
    piece(near && i % 2 === 0 ? "crown" : "bead", leaves[i % 4], x, y, z, 2.46, 1.94, 2.25, a);
    if (near) for (let j = 0; j < 3; j++) {
      const angle = a + j * 2.09;
      const span = 0.85 + twig() * 0.64;
      piece("bead", leaves[(i + j + 1) % 4], x + Math.cos(angle) * 0.84, y + 0.19 + twig() * 0.65,
        z + Math.sin(angle) * 0.73, span, span * 0.77, span, angle);
    }
  }
  if (near) for (let i = 0; i < 5; i++) {
    const a = i * 1.26;
    link("shaft", bark, [0, 0.24, 0], [Math.cos(a) * 0.52, -0.045, Math.sin(a) * 0.52], 0.16);
  }
}

function column({ piece, link }, near) {
  piece("box", 0xa99f87, 0, 0.1, 0, 2.45, 0.27, 2.45);
  piece("box", IVORY, 0, 0.35, 0, 2.17, 0.24, 2.17);
  piece("base", IVORY, 0, 0.62, 0, 1.97, 0.38, 1.97);
  piece("flute", IVORY, 0, 3.64, 0, 1.44, 5.94, 1.44);
  piece("base", 0xc8baa2, 0, 6.64, 0, 1.73, 0.23, 1.73);
  piece("base", IVORY, 0, 6.84, 0, 1.98, 0.23, 1.98);
  piece("box", IVORY, 0, 7.11, 0, 2.06, 0.32, 2.06);
  piece("box", 0xf3e6ca, 0, 7.36, 0, 2.28, 0.19, 2.28);
  if (near) for (let i = 0; i < 16; i++) {
    const a = i * Math.PI / 8;
    const x = Math.cos(a), z = Math.sin(a);
    link("box", 0xf0e2c7, [x * 0.704, 0.85, z * 0.704], [x * 0.685, 6.51, z * 0.685], 0.063);
  }
  const count = near ? 42 : 21;
  const random = mulberry32(1411);
  for (let i = 0; i <= count; i++) {
    const a = i / count * Math.PI * 4.6;
    const x = Math.cos(a), z = Math.sin(a), y = 0.72 + 6.03 * i / count;
    const aNext = (i + 1) / count * Math.PI * 4.6;
    if (i < count) link("shaft", 0x465b35, [x * 0.77, y, z * 0.77],
      [Math.cos(aNext) * 0.77, y + 6.03 / count, Math.sin(aNext) * 0.77], 0.072);
    const span = 0.29 + random() * 0.27;
    piece("bead", [0x4e753d, 0x698b49, 0x829b55][i % 3], x * 0.82, y, z * 0.82, span, 0.33, span, a);
    if (near && i % 3 !== 0) {
      const b = a + (i % 2 ? 0.36 : -0.36);
      piece("bead", 0x668745, Math.cos(b) * 0.86, y - 0.11, Math.sin(b) * 0.86, 0.32, 0.29, 0.27, b);
    }
    if (near && i % 9 === 4) piece("bead", 0xbe90a7, x * 0.97, y + 0.08, z * 0.97, 0.22, 0.18, 0.22);
  }
}

function panel({ piece, link }, length, height, start, end, endPost, near) {
  const w = length / 2;
  function pier(x, grade) {
    piece("box", 0xb5ac95, x, grade + 0.16, 0, 0.45, 0.5, 0.49);
    piece("box", IVORY, x, grade + height - 0.04, 0, 0.47, 0.15, 0.48);
    piece("box", 0xacaa96, x, grade + height * 0.48, 0, 0.34, height * 0.92, 0.36);
  }
  pier(-w, start);
  if (endPost) pier(w, end);
  link("box", IRON, [-w, height + start, 0], [w, height + end, 0], 0.09, 0.14);
  link("box", IRON, [-w, 0.25 + start, 0], [w, 0.25 + end, 0], 0.065, 0.075);
  const bars = Math.max(2, Math.round(length / (near ? 0.47 : 0.86)));
  for (let i = 1; i < bars; i++) {
    const mix = i / bars;
    const y = T.MathUtils.lerp(start, end, mix);
    const x = length * mix - w;
    piece("box", IRON, x, y + (height + 0.24) / 2, 0, 0.058, height - 0.24, 0.062);
    if (near && i % 2 === 0) piece("box", BRASS, x, y + height * 0.62, 0, 0.15, 0.15, 0.063, 0.45);
  }
}

export function createShrekDecoration(decorations, heightAt, { mobile = false } = {}) {
  const root = new T.Group();
  root.name = "史莱克城街景";
  const material = flat(0xffffff, { vertexColors: true, surface: "none", look: { wrap: 0.13, trans: 0.12 } });
  const lampMaterial = new T.MeshBasicMaterial({ toneMapped: false, color: 0xc6a366 });
  lampMaterial.userData.glowAtFullStrength = [2.45, 1.17, 0.43];
  const lampDay = lampMaterial.color.clone();
  const lampNight = new T.Color().setRGB(...lampMaterial.userData.glowAtFullStrength);
  const styles = new Map();
  const shapes = primitives();
  const glass = new T.CylinderGeometry(0.202, 0.162, 0.39, 4).rotateY(Math.PI / 4);
  const matrix = new T.Matrix4(), pose = new T.Object3D();
  const counts = {};
  const byCell = new Map();
  const sphere = new T.Sphere(), frustum = new T.Frustum();
  for (const prop of decorations) {
    const ix = Math.floor(prop.x / CELL), iz = Math.floor(prop.z / CELL);
    const key = ix + "," + iz;
    let cell = byCell.get(key);
    if (!cell) {
      const x = (ix + 0.5) * CELL, z = (iz + 0.5) * CELL;
      cell = { x, z, props: [], y: 0, near: null, far: null, glow: null, active: null };
      byCell.set(key, cell);
    }
    const y = heightAt(prop.x, prop.z);
    const item = { ...prop, y };
    if (prop.kind === "rail") {
      const dx = Math.cos(prop.yaw) * prop.length / 2, dz = -Math.sin(prop.yaw) * prop.length / 2;
      item.start = heightAt(prop.x - dx, prop.z - dz) - y;
      item.end = heightAt(prop.x + dx, prop.z + dz) - y;
    }
    cell.props.push(item);
    cell.y += y;
    counts[prop.kind] = (counts[prop.kind] ?? 0) + 1;
  }
  const cells = [...byCell.values()];
  for (const cell of cells) cell.y = cell.y / cell.props.length + 3;

  function template(kind, theme, near) {
    const key = kind + ":" + theme + ":" + near;
    let geometry = styles.get(key);
    if (geometry) return geometry;
    const pieces = [], art = batchWriter(pieces, shapes);
    const palette = gardens[theme] ?? gardens.outer;
    if (kind === "lamp") lamp(art, palette[0], theme === "plaza" || theme === "academy", near);
    if (kind === "bench") bench(art, palette[1], near);
    if (kind === "planter" || kind === "green") bed(art, palette, kind === "green", near);
    if (kind === "tree") tree(art, theme, near);
    if (kind === "column") column(art, near);
    geometry = merge(pieces);
    styles.set(key, geometry);
    return geometry;
  }

  function buildGlow(cell) {
    const pieces = [];
    for (const { kind, x, y, z, scale = 1 } of cell.props) {
      if (kind !== "lamp") continue;
      const bulb = glass.clone();
      bulb.scale(scale, scale, scale);
      bulb.translate(x - cell.x, y + 3.835 * scale, z - cell.z);
      pieces.push(bulb);
    }
    const geometry = merge(pieces);
    if (!geometry) return;
    cell.glow = new T.Mesh(geometry, lampMaterial);
    cell.glow.position.set(cell.x, 0, cell.z);
    cell.glow.matrixAutoUpdate = false;
    cell.glow.updateMatrix();
    root.add(cell.glow);
  }

  function build(cell, near) {
    const pieces = [];
    for (const { kind, theme = "outer", x, y, z, start, end, endPost, yaw = 0, scale = 1, height, length } of cell.props) {
      let geometry;
      if (kind === "rail") {
        const parts = [];
        panel(batchWriter(parts, shapes), length, height ?? 1.22, start, end, endPost, near);
        geometry = merge(parts);
      } else {
        geometry = template(kind, theme, near).clone();
      }
      pose.position.set(x - cell.x, y, z - cell.z);
      pose.rotation.y = yaw;
      pose.scale.set(scale, kind === "column" ? (height ?? 7.45) / 7.45 : scale, scale);
      pose.updateMatrix();
      geometry.applyMatrix4(pose.matrix);
      pieces.push(geometry);
    }
    const mesh = new T.Mesh(merge(pieces), material);
    mesh.position.set(cell.x, 0, cell.z);
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    mesh.receiveShadow = true;
    root.add(mesh);
    return mesh;
  }

  const candidates = [];
  const resident = new Map();
  const cacheLimit = mobile ? 22 : 38;
  let drawn = 0, nearCount = 0, triangles = 0, lamps = 0;
  root.userData.update = (camera, night = 0, forcedDetail = null) => {
    if (!root.visible && drawn === 0) return;
    const range = mobile ? 167 : 228, nearRange = mobile ? 54 : 86;
    matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(matrix);
    candidates.length = 0;
    const { x, y, z } = camera.position;
    for (const cell of cells) {
      if (cell.active) cell.active.visible = false;
      if (cell.glow) cell.glow.visible = false;
      cell.active = null;
      if (!root.visible) continue;
      const distance = Math.hypot(cell.x - x, (cell.y - y) * 1.2, cell.z - z);
      sphere.center.set(cell.x, cell.y, cell.z);
      sphere.radius = 48;
      if (distance > range || !frustum.intersectsSphere(sphere)) continue;
      cell.distance = distance;
      candidates.push(cell);
    }
    candidates.sort((a, b) => a.distance - b.distance);
    drawn = nearCount = triangles = lamps = 0;
    let builds = forcedDetail ? Infinity : (mobile ? 2 : 3);
    for (const cell of candidates) {
      const lod = forcedDetail ?? (cell.distance < nearRange ? "near" : "far");
      if (!cell[lod] && builds > 0) {
        cell[lod] = build(cell, lod === "near");
        if (!cell.glow) buildGlow(cell);
        builds--;
      }
      cell.active = cell[lod] ?? cell.far ?? cell.near;
      if (!cell.active) continue;
      resident.delete(cell.active);
      resident.set(cell.active, cell);
      cell.active.visible = true;
      drawn++;
      if (cell.active === cell.near) nearCount++;
      triangles += cell.active.geometry.index.count / 3;
      if (cell.glow) {
        cell.glow.visible = true;
        triangles += cell.glow.geometry.index.count / 3;
        lamps++;
      }
    }
    for (const [mesh, cell] of resident) {
      if (resident.size <= cacheLimit) break;
      if (mesh === cell.active) continue;
      if (mesh === cell.near) cell.near = null;
      else cell.far = null;
      mesh.geometry.dispose();
      mesh.removeFromParent();
      resident.delete(mesh);
    }
    const nightStrength = T.MathUtils.smoothstep(night, 0.2, 0.85);
    lampMaterial.color.copy(lampDay).lerp(lampNight, nightStrength);
  };
  root.userData.stats = () => ({ props: { ...counts }, chunks: cells.length, drawn, near: nearCount,
    drawCalls: drawn + lamps, triangles, resident: resident.size });
  root.userData.dispose = () => {
    for (const geometry of styles.values()) geometry.dispose();
    for (const geometry of Object.values(shapes)) geometry.dispose();
    glass.dispose();
    for (const child of root.children) child.geometry.dispose();
    lampMaterial.dispose();
    resident.clear();
    root.clear();
  };
  return root;
}
