import {
  BufferGeometry, CatmullRomCurve3, Color, DataTexture, DoubleSide, Float32BufferAttribute,
  Group, IcosahedronGeometry, InstancedMesh, LinearFilter, LinearMipmapLinearFilter, Mesh,
  MeshLambertMaterial, Object3D, Quaternion, RepeatWrapping, Vector3,
} from "three";
import { flat, hookMaterial } from "../../reference/majo-world/core/mats.js";
import { lerp, mulberry32, randRange, TAU } from "../../reference/majo-world/core/util.js";
import { createShrekCanopySplats } from "./shrek-canopy.js";
import { seaGodIsland, shrekGround, shrekTreeSupports } from "./shrek-layout.js";
import { pavilionPoint, seaGodPavilion } from "./shrek-pavilion-layout.js";

export const SHREK_TREE_HEIGHT = 148;
export const SHREK_TREE_RADIUS = 155;

const barkShadow = new Color(0x423c31);
const barkRidge = new Color(0x9a805b);
const crownMoss = new Color(0x28573a);
const crownOlive = new Color(0x598648);
const crownGold = new Color(0x8ca64d);
const crownSun = new Color(0xcfba69);
const leafUp = new Vector3(0, 0, 1);
const islandCrest = shrekGround(seaGodIsland.x, seaGodIsland.z, -17.5);
const detail = {
  desktop: { trunk: [46, 45], root: [11, 15], bough: [13, 18], branch: [8, 8], stem: [15, 22], aerial: [6, 11], crown: 2, leaves: 3 },
  mobile: { trunk: [29, 31], root: [8, 10], bough: [9, 12], branch: [6, 6], stem: [10, 14], aerial: [5, 7], crown: 1, leaves: 1 },
  distant: { trunk: [16, 17], root: [5, 6], bough: [6, 7], branch: [4, 4], stem: [7, 9], aerial: [4, 5], crown: 1, leaves: 0 },
};

function geometryOf({ positions, colors, indices, normals, uvs }) {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  if (uvs) geometry.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  if (indices) geometry.setIndex(indices);
  if (normals) geometry.setAttribute("normal", new Float32BufferAttribute(normals, 3));
  else geometry.computeVertexNormals();
  return geometry;
}

function growWood(quality) {
  const positions = [], colors = [], indices = [];
  const tint = new Color();
  const rng = mulberry32(0x676f6c64);

  function limb(points, widths, sides, rings, flare = 0) {
    const path = new CatmullRomCurve3(points);
    const start = positions.length / 3;
    const frame = path.computeFrenetFrames(rings);
    const phase = rng() * TAU;
    for (let i = 0; i <= rings; i++) {
      const t = i / rings;
      const offset = t * (widths.length - 1);
      const key = Math.min(Math.floor(offset), widths.length - 2);
      const radius = lerp(widths[key], widths[key + 1], offset - key);
      const center = path.getPointAt(t);
      const n = frame.normals[i], b = frame.binormals[i];
      for (let j = 0; j < sides; j++) {
        const angle = TAU * j / sides;
        const ribs = Math.cos(angle * 7 + 1.7 * t + phase);
        const ridges = Math.cos(angle * 11 - 3 * t + phase) * 0.45 + ribs * 0.55;
        const grooves = Math.cos(angle * 19 + 9 * t + phase) * Math.cos(angle * 17 - 6 * t - phase);
        const buttress = flare * (1 - t) ** 3 * Math.max(0, ribs) ** 2;
        const r = radius * (1 + ridges * 0.16 + grooves * 0.045 + buttress);
        const a = Math.cos(angle) * r, d = Math.sin(angle) * r;
        positions.push(center.x + n.x * a + b.x * d, center.y + n.y * a + b.y * d, center.z + n.z * a + b.z * d);
        tint.copy(barkShadow).lerp(barkRidge, 0.43 + ridges * 0.22 + grooves * 0.12 + t * 0.16)
          .toArray(colors, colors.length);
        if (i === rings) continue;
        const p = start + i * sides + j;
        const q = start + i * sides + (j + 1) % sides;
        indices.push(p, q, p + sides, q, q + sides, p + sides);
      }
    }
    return path;
  }

  function radial(angle, distance, height, offsetX = 0, offsetZ = 0) {
    return new Vector3(offsetX + Math.cos(angle) * distance, height, offsetZ + Math.sin(angle) * distance);
  }

  function ground(x, z) {
    return shrekGround(seaGodIsland.x + x, seaGodIsland.z + z, -17.5) - islandCrest;
  }

  const trunk = limb([
    new Vector3(0, -3, 0), new Vector3(-1.8, 16, 0.8), new Vector3(1.1, 36, -1.1),
    new Vector3(0.6, 60, 2.3), new Vector3(-5.7, 89, 3.9), new Vector3(-8.3, 111, -2.4),
    new Vector3(-8.5, 132, -9.0),
  ], [12.2, 10.9, 9.2, 7.2, 5.1, 2.7, 0.1], ...quality.trunk, 0.27);

  for (let i = 0; i < 11; i++) {
    const angle = TAU * (i + rng() * 0.37) / 11;
    const reach = randRange(rng, 16, 28);
    const size = randRange(rng, 2.3, 4.5);
    const out = radial(angle + 0.05, reach, 0);
    out.y = ground(out.x, out.z) - 1.4;
    limb([
      radial(angle, 8, randRange(rng, 10, 18)),
      radial(angle + 0.12, 11, randRange(rng, 2.9, 5.1)),
      radial(angle - 0.13, reach * 0.73, randRange(rng, -0.4, 0.6)),
      out,
    ], [size, size * 0.88, size * 0.49, 0.06], ...quality.root, 0.22);
  }

  const tips = [{ position: trunk.getPointAt(1), size: 15 }];
  const boughs = [
    [0.11, 0.31, 126, 91], [0.82, 0.25, 116, 86], [1.45, 0.37, 104, 97],
    [2.12, 0.29, 113, 88], [2.85, 0.46, 123, 98], [3.50, 0.34, 125, 93],
    [4.34, 0.25, 106, 85], [5.01, 0.40, 110, 94], [5.65, 0.29, 117, 88],
  ];
  const anchors = [];
  for (const [angle, start, reach, height] of boughs) {
    const base = trunk.getPointAt(start);
    const size = randRange(rng, 4.5, 6.6);
    const bend = randRange(rng, -0.28, 0.28);
    const main = limb([
      base,
      radial(angle + bend, reach * 0.24, lerp(base.y, height, 0.30)),
      radial(angle - bend * 0.48, reach * 0.62, height - 19),
      radial(angle + bend * 0.15, reach * 0.84, height - 12),
      radial(angle + bend * 0.65, reach, height),
    ], [size, size * 0.83, size * 0.54, size * 0.25, 0.09], ...quality.bough);
    anchors.push(main.getPointAt(0.31));
    tips.push({ position: main.getPointAt(1), size: randRange(rng, 16, 21) });
    for (let i = 0; i < 4; i++) {
      const begin = main.getPointAt(0.32 + i * 0.17);
      const length = randRange(rng, 16, 29);
      const heading = angle + (i % 2 === 0 ? 1 : -1) * randRange(rng, 0.66, 1.20);
      const end = radial(heading, length, begin.y + randRange(rng, 11, 26), begin.x, begin.z);
      limb([
        begin,
        radial(heading - 0.13, length * 0.55, lerp(begin.y, end.y, 0.47), begin.x, begin.z),
        end,
      ], [size * (0.55 - i * 0.09), size * 0.20, 0.06], ...quality.branch);
      tips.push({ position: end, size: randRange(rng, 11, 16) });
    }
    for (let i = 0; i < 5; i++) {
      const from = main.getPointAt(0.47 + i * 0.096);
      const drop = randRange(rng, 11, 39) + 9 * Number(i % 3 === 1);
      const spread = randRange(rng, -4.5, 5.1);
      const size = randRange(rng, 0.27, 0.78);
      limb([
        from,
        from.clone().add(new Vector3(spread * 0.26, -drop * 0.29, -spread * 0.14)),
        from.clone().add(new Vector3(spread * 0.66, -drop * 0.7, spread * 0.13)),
        from.clone().add(new Vector3(spread, -drop, spread * 0.38)),
      ], [size, size * 0.71, size * 0.45, 0.045], ...quality.aerial);
    }
  }

  for (const { x, z, radius } of shrekTreeSupports.slice(1)) {
    const angle = Math.atan2(z, x), reach = Math.hypot(x, z);
    const underBough = new Vector3(x, 51, z);
    const attach = anchors.reduce((a, b) => a.distanceToSquared(underBough) < b.distanceToSquared(underBough) ? a : b);
    const foot = ground(x, z);
    limb([
      new Vector3(x, foot - 1.5, z),
      radial(angle + 0.045, reach * 0.96, foot + 13),
      radial(angle - 0.022, reach * 1.06, foot + 29),
      attach,
    ], [radius * 1.31, radius * 0.95, radius * 0.78, radius * 0.52], ...quality.stem, 0.16);
  }

  for (let i = 0; i < 7; i++) {
    const angle = i * 2.4 + 0.72;
    const start = radial(angle, i < 3 ? 7.1 : 5.5, i < 3 ? -1.8 : 39 + (i - 3) * 7);
    const reach = randRange(rng, 33, 64);
    const y = randRange(rng, 108, 132) - reach * 0.13;
    const size = i < 3 ? 4.3 : 3.2;
    const end = radial(angle + 0.06, reach, y);
    limb([start, radial(angle - 0.15, reach * 0.34, lerp(start.y, y, 0.53)),
      radial(angle - 0.08, reach * 0.73, y - 17), end],
      [size, size * 0.74, size * 0.50, 0.09], ...quality.stem, 0.15);
    tips.push({ position: end, size: randRange(rng, 15, 19) });
  }

  function byEave(room, u, v, offset) {
    const [x, z] = pavilionPoint(room, u, v);
    return new Vector3(x, room.floor + room.wall - islandCrest + offset, z);
  }

  // Sweep past both hall eaves and fork beyond the ridge. The two entrances stay open below.
  const [hall, ...residences] = seaGodPavilion;
  const near = -(hall.d / 2 + 3.6);
  for (const side of [-1, 1]) {
    const edge = side * (hall.w / 2 + 3.1);
    const lift = side > 0 ? 7.2 : 4.8;
    const path = limb([
      trunk.getPointAt(side > 0 ? 0.25 : 0.18),
      byEave(hall, edge * 0.89, near * 1.12, lift + 1.4),
      byEave(hall, edge, 0, lift),
      byEave(hall, edge * 0.91, -near, lift + 1.2),
      byEave(hall, edge * 0.33, -near * 1.34, lift + 5),
    ], [3.4, 2.8, 2.2, 1.1, 0.07], ...quality.bough);
    tips.push({ position: path.getPointAt(1), size: 4.5 });
    const fork = path.getPointAt(0.68);
    const spray = byEave(hall, edge * 1.16, -near * 0.64, lift + 7);
    limb([fork, byEave(hall, edge * 1.08, -near * 0.52, lift + 3.2), spray],
      [1.1, 0.55, 0.055], ...quality.branch);
    tips.push({ position: spray, size: 3.9 });
    const root = path.getPointAt(0.61);
    limb([root, byEave(hall, edge * 1.09, -near * 0.28, lift * 0.57),
      byEave(hall, edge * 1.12, -near * 0.24, -2.8)],
      [0.66, 0.41, 0.05], ...quality.aerial);
  }

  for (const room of residences) {
    const nearSide = Math.sign(-room.x * Math.cos(room.yaw) + room.z * Math.sin(room.yaw)) || 1;
    const nearEnd = nearSide * (room.w / 2 + 2.4);
    const back = -(room.d / 2 + 2.2);
    const tip = byEave(room, -nearEnd * 1.32, back * 1.4, 9.5);
    const bough = limb([trunk.getPointAt(0.22), byEave(room, nearEnd * 0.82, back * 0.5, room.roof + 2),
      byEave(room, 0, back, 3.5), byEave(room, -nearEnd * 0.86, back * 1.17, 4.8), tip],
      [2.5, 1.9, 1.45, 0.86, 0.06], ...quality.bough);
    tips.push({ position: tip, size: 4.1 });
    const root = bough.getPointAt(0.74);
    limb([root, root.clone().add(new Vector3(0.7, -2.2, Math.sign(room.z))),
      root.clone().add(new Vector3(0.65, -5.2, Math.sign(room.z) * 1.6))],
      [0.52, 0.28, 0.04], ...quality.aerial);
  }

  const material = flat(0xffffff, { vertexColors: true, flatShading: false, surface: "bark",
    look: { scale: 0.7, detail: 0.7, wrap: 0.13 } });
  const wood = new Mesh(geometryOf({ positions, colors, indices }), material);
  wood.name = "life-tree-trunk-and-roots";
  wood.castShadow = wood.receiveShadow = true;
  return { wood, tips };
}

function foliageTint(color, shade, lit, height, fleck) {
  const sunlight = Math.min(1, Math.max(0, 0.54 + height * 0.4 + fleck * 0.22));
  return color.copy(shade).lerp(lit, sunlight);
}

let foliageMaterial;
function canopyMaterial() {
  if (foliageMaterial) return foliageMaterial;

  const side = 128;
  const pixels = new Uint8Array(side * side * 4);
  const rng = mulberry32(0x6c6f6265);
  for (let p = 0; p < pixels.length; p += 4) {
    pixels[p] = pixels[p + 1] = pixels[p + 2] = 164;
    pixels[p + 3] = 255;
  }
  // Overlapping pointed brush marks read as a surface of leaves even when the
  // separate twig meshes have become too small to resolve.
  for (let i = 0; i < 470; i++) {
    const x = Math.floor(rng() * side), y = Math.floor(rng() * side);
    const angle = rng() * TAU;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    const length = randRange(rng, 2.2, 6.7);
    const width = length * randRange(rng, 0.31, 0.61);
    const ink = randRange(rng, 172, 251);
    const radius = Math.ceil(length);
    for (let dy = -radius; dy <= radius; dy++) for (let dx = -radius; dx <= radius; dx++) {
      const u = (cos * dx + sin * dy) / length;
      const v = (-sin * dx + cos * dy) / width;
      const edge = 1 - Math.abs(u) ** 1.55 - v * v;
      if (edge <= 0) continue;
      const column = (x + dx + side) % side, row = (y + dy + side) % side;
      const p = (row * side + column) * 4;
      const ridge = Math.max(0, 1 - Math.abs(v) * 4) * (1 - Math.abs(u)) * 9;
      const value = Math.min(255, ink + ridge - v * 14);
      pixels[p] = pixels[p + 1] = pixels[p + 2] = lerp(pixels[p], value, Math.min(1, edge * 5));
    }
  }
  const map = new DataTexture(pixels, side, side);
  map.wrapS = map.wrapT = RepeatWrapping;
  map.magFilter = LinearFilter;
  map.minFilter = LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 4;
  map.needsUpdate = true;
  const material = new MeshLambertMaterial({ vertexColors: true, map });
  material.userData.surface = "none";
  material.userData.look = { trans: 0.38, rim: 0.19, wrap: 0.24 };
  material.userData.shared = true;
  foliageMaterial = hookMaterial(material);
  return foliageMaterial;
}

function crownLobes(tips, quality) {
  const rng = mulberry32(0x63616e6f);
  const twigTips = [], lobes = [];
  for (const { position, size } of tips) {
    const heading = rng() * TAU;
    const warmth = rng();
    for (let i = 0; i < (size < 5 ? 3 : 4); i++) {
      const angle = heading + i * 2.4;
      const horizontal = i ? size * randRange(rng, 0.37, 0.64) : 0;
      const center = position.clone().add(new Vector3(
        Math.cos(angle) * horizontal, i ? randRange(rng, -1.9, 4.2) : size * 0.25, Math.sin(angle) * horizontal,
      ));
      const width = size * randRange(rng, i ? 0.53 : 0.87, i ? 0.82 : 1.14);
      const scale = new Vector3(width, width * randRange(rng, 0.46, 0.66), width * randRange(rng, 0.83, 1.18));
      center.y = Math.min(center.y, SHREK_TREE_HEIGHT - scale.y * 1.05);
      const edge = Math.hypot(center.x, center.z) + Math.max(scale.x, scale.z) * 1.1;
      if (edge > SHREK_TREE_RADIUS) {
        const fraction = (SHREK_TREE_RADIUS - Math.max(scale.x, scale.z) * 1.1) / Math.hypot(center.x, center.z);
        center.x *= fraction;
        center.z *= fraction;
      }
      lobes.push({ center, scale, warmth: 0.23 + warmth * 0.67, phase: rng() * TAU });
    }
  }
  // Overlapping interior growth joins the branches into a broad umbrella.
  // The smaller terminal lobes still break up the outer edge.
  for (const [count, distance, height, width] of [[13, 83, 100, 29], [9, 48, 115, 32], [6, 24, 126, 25]]) {
    for (let i = 0; i < count; i++) {
      const angle = TAU * (i + rng() * 0.33) / count;
      const reach = distance * randRange(rng, 0.83, 1.14);
      const center = new Vector3(Math.cos(angle) * reach * 1.11, height + randRange(rng, -7, 6), Math.sin(angle) * reach);
      const scale = new Vector3(width * randRange(rng, 0.86, 1.15), randRange(rng, 11, 15),
        width * randRange(rng, 0.81, 1.09));
      center.y = Math.min(center.y, SHREK_TREE_HEIGHT - scale.y * 1.05);
      lobes.push({ center, scale, warmth: randRange(rng, 0.25, 0.78), phase: rng() * TAU, interior: true });
    }
  }
  const shape = new IcosahedronGeometry(1, quality.crown);
  const interiorShape = quality.crown > 1 ? new IcosahedronGeometry(1, 1) : shape;
  const positions = [], colors = [], normals = [], uvs = [];
  const tone = new Color(), shade = new Color(), lit = new Color();
  const normal = new Vector3();
  for (const { center, scale, warmth, phase, interior } of lobes) {
    const geometry = interior ? interiorShape : shape;
    const source = geometry.getAttribute("position");
    const uv = geometry.getAttribute("uv");
    shade.copy(crownMoss).lerp(crownOlive, warmth);
    lit.copy(crownGold).lerp(crownSun, 0.32 + warmth * 0.63);
    for (let i = 0; i < source.count; i++) {
      const x = source.getX(i), y = source.getY(i), z = source.getZ(i);
      const lobe = Math.sin(x * 6.4 + z * 2.9 + phase) * Math.cos(y * 7.8 - z * 4.7);
      const flake = Math.sin((z - x) * 14.1 + y * 5.8 + phase);
      const radius = 0.96 + lobe * 0.095 + flake * 0.038;
      positions.push(center.x + x * scale.x * radius, center.y + y * scale.y * radius, center.z + z * scale.z * radius);
      normal.set(x / scale.x, y / scale.y, z / scale.z).normalize().toArray(normals, normals.length);
      foliageTint(tone, shade, lit, y, lobe + flake * 0.61).toArray(colors, colors.length);
      uvs.push(uv.getX(i) * 3.2 + phase, uv.getY(i) * 2.1 + phase * 0.17);
    }
    for (let i = 0; i < quality.leaves; i++) {
      const angle = rng() * TAU;
      const y = randRange(rng, -0.83, 0.92);
      const spread = Math.sqrt(1 - y * y);
      const direction = new Vector3(Math.cos(angle) * spread, y, Math.sin(angle) * spread);
      const position = direction.clone().multiply(scale).multiplyScalar(randRange(rng, 0.94, 1.09)).add(center);
      twigTips.push({ position, direction, warmth, size: randRange(rng, 0.76, 2.01) });
    }
  }
  shape.dispose();
  if (interiorShape !== shape) interiorShape.dispose();
  const crown = new Mesh(geometryOf({ positions, colors, normals, uvs }), canopyMaterial());
  crown.name = "life-tree-golden-crown";
  crown.castShadow = crown.receiveShadow = true;
  return { crown, twigTips, lobes };
}

function crownLeaves(twigTips) {
  const positions = [], colors = [], indices = [];
  const vein = new Color(0xb6ab6d);
  const edge = new Color(0xffffff);
  const shape = [
    [0, 0, 0], [-0.16, 0.27, 0.06], [0.16, 0.27, 0.06],
    [-0.18, 0.53, 0.01], [0.18, 0.53, 0.01], [0, 0.41, 0.16], [0, 0.79, -0.06],
  ];
  for (const [x, y, angle, size] of [[0, 0, 0.08, 1], [0.13, 0.31, -1.2, 0.7],
    [-0.1, 0.16, 1.13, 0.78], [0.03, 0.44, 0.6, 0.75]]) {
    const first = positions.length / 3;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    for (const [index, [u, v, w]] of shape.entries()) {
      positions.push(x + (u * cos - v * sin) * size, y + (u * sin + v * cos) * size, w * size);
      (index === 5 ? vein : edge).toArray(colors, colors.length);
    }
    for (const vertex of [0, 5, 1, 0, 2, 5, 1, 5, 3, 2, 4, 5, 3, 5, 6, 4, 6, 5]) indices.push(first + vertex);
  }
  const material = flat(0xffffff, { vertexColors: true, side: DoubleSide, surface: "none",
    look: { trans: 0.64, rim: 0.22, wrap: 0.35 } });
  const leaves = new InstancedMesh(geometryOf({ positions, colors, indices }), material, twigTips.length);
  leaves.name = "life-tree-leaf-silhouettes";
  const pose = new Object3D();
  const spin = new Quaternion();
  const color = new Color(), shade = new Color(), lit = new Color();
  const rng = mulberry32(0x6c656166);
  for (const [i, { position, direction, size, warmth }] of twigTips.entries()) {
    pose.position.copy(position);
    pose.quaternion.setFromUnitVectors(leafUp, direction).multiply(spin.setFromAxisAngle(leafUp, rng() * TAU));
    pose.scale.setScalar(size);
    pose.updateMatrix();
    leaves.setMatrixAt(i, pose.matrix);
    shade.copy(crownMoss).lerp(crownOlive, warmth);
    lit.copy(crownGold).lerp(crownSun, 0.3 + warmth * 0.6);
    leaves.setColorAt(i, foliageTint(color, shade, lit, direction.y + 0.38, rng() - 0.46));
  }
  leaves.computeBoundingSphere();
  return leaves;
}

export function createShrekLifeTree({ mobile = false, distant = false } = {}) {
  const group = new Group();
  group.name = "golden-ancient-tree";
  const tiers = new Map();
  let active, splats;
  function select(next) {
    if (next === active) return;
    if (active) tiers.get(active).visible = false;
    active = next;
    let model = tiers.get(active);
    if (!model) {
      const quality = detail[active];
      const { wood, tips } = growWood(quality);
      const { crown, twigTips, lobes } = crownLobes(tips, quality);
      splats ??= createShrekCanopySplats(group, () => lobes, { mobile });
      model = new Group();
      model.add(wood, crown);
      if (twigTips.length) model.add(crownLeaves(twigTips));
      if (active === "distant") wood.castShadow = crown.castShadow = false;
      tiers.set(active, model);
      group.add(model);
    }
    model.visible = true;
  }

  const near = mobile ? "mobile" : "desktop";
  const center = new Vector3();
  const switchDistance = mobile ? 230 : 340;
  select(distant ? "distant" : near);
  group.userData.update = (camera, seconds = 0, daylight = 1) => {
    group.getWorldPosition(center);
    center.y += SHREK_TREE_HEIGHT * 0.48;
    const limit = switchDistance + (active === near ? 45 : 0);
    select(camera.position.distanceToSquared(center) < limit * limit ? near : "distant");
    splats.update(camera, seconds, daylight);
  };
  group.userData.stats = () => ({ quality: active, canopy: splats.stats() });
  return group;
}
