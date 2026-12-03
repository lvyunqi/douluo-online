import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, FrontSide, Group, InstancedMesh, Mesh, Object3D } from "three";
import { flat } from "../../reference/majo-world/core/mats.js";
import { hash2, TAU } from "../../reference/majo-world/core/util.js";
import { desertDunes, desertWeight } from "./biome.js";

// Grid coordinates determine placement for both detail tiers. Distances, scales, and heights are in metres.
const scatter = {
  grass: { pitch: 24, chance: .63, range: [125, 195], cap: [20, 42], scale: [.65, 1.55], pad: .9 },
  scrub: { pitch: 35, chance: .74, range: [168, 250], cap: [18, 36], scale: [.65, 1.45], pad: 1.2 },
  yucca: { pitch: 66, chance: .62, range: [210, 315], cap: [12, 22], scale: [.78, 1.65], pad: 1.5 },
  scree: { pitch: 42, chance: .67, range: [155, 245], cap: [13, 32], scale: [.58, 1.31], pad: 3.2 },
  spire: { pitch: 141, chance: .62, range: [360, 575], cap: [8, 16], scale: [.75, 1.7], pad: 4 },
  arch: { pitch: 700, chance: .64, range: [585, 850], cap: [2, 3], scale: [.93, 1.55], pad: 10 },
};
const sandstone = [0xc87945, 0xb8663f, 0xe0a162, 0xd18d51, 0xba6c45, 0xeab374];
const dryGrass = [0xa79a52, 0xc2a965, 0xd7b979];
const aridGreens = [0x65744e, 0x82905b, 0xaca669, 0x59674b];
const desertGate = { x: desertDunes.x, z: desertDunes.z - 32, yaw: 0, scale: 1.35 };

function sculpt() {
  const positions = [], colors = [];
  const color = new Color();
  function face(a, b, c, tint, light = 1) {
    positions.push(...a, ...b, ...c);
    color.setHex(tint).multiplyScalar(light);
    for (let i = 0; i < 3; i++) colors.push(color.r, color.g, color.b);
  }
  return {
    face,
    geometry() {
      const geo = new BufferGeometry();
      geo.setAttribute("position", new Float32BufferAttribute(positions, 3));
      geo.setAttribute("color", new Float32BufferAttribute(colors, 3));
      geo.computeVertexNormals();
      return geo;
    },
  };
}

function connectRings(rings, face, tint, reverse = false) {
  const segments = rings[0].length;
  for (let layer = 1; layer < rings.length; layer++) {
    const lower = rings[layer - 1], upper = rings[layer];
    for (let facet = 0; facet < segments; facet++) {
      const next = (facet + 1) % segments;
      const color = tint(layer, facet);
      const light = .84 + .22 * hash2(facet, layer);
      if (reverse) {
        face(lower[next], upper[facet], lower[facet], color, light);
        face(lower[next], upper[next], upper[facet], color, light);
      } else {
        face(lower[facet], upper[facet], lower[next], color, light);
        face(upper[facet], upper[next], lower[next], color, light);
      }
    }
  }
  const top = rings.at(-1);
  for (let facet = 1; facet < segments - 1; facet++) {
    if (reverse) face(top[0], top[facet], top[facet + 1], tint(rings.length, facet));
    else face(top[0], top[facet + 1], top[facet], tint(rings.length, facet));
  }
}

function stone(face, x, z, width, height, depth, seed, tall = false) {
  const rings = (tall ? [[-.21, 1.0], [.12, .93], [.33, .81], [.41, .68], [.47, .74],
    [.69, .61], [.73, .65], [.9, .50], [1, .33]] : [[-.21, .88], [.18, 1], [.65, .78], [1, .47]]);
  const shape = rings.map(([heightRatio, radius], layer) => {
    const dx = width * .36 * heightRatio * (hash2(seed, 39) - .35);
    const dz = depth * .51 * heightRatio * (hash2(seed, 82) - .52);
    return Array.from({ length: 6 }, (_, j) => {
      const a = j * TAU / 6 + seed * .3;
      const bump = .74 + .33 * hash2(seed * 3 + layer, j + 44);
      const edge = radius * bump;
      return [x + dx + Math.cos(a) * width * edge, height * heightRatio + (hash2(seed + j, layer) - .5) * height * .055,
        z + dz + Math.sin(a) * depth * edge];
    });
  });
  connectRings(shape, face, (layer, facet) => sandstone[(layer + (facet > 3 ? 1 : 0) + seed) % sandstone.length]);
}

function arch(face) {
  const curve = [
    [-5.95, -1.4, 1.46], [-5.88, .50, 1.38], [-5.70, 2.00, 1.28],
    [-5.28, 3.36, 1.14], [-4.62, 4.58, 1.12], [-3.48, 5.68, 1.08],
    [-1.93, 6.44, .97], [-.26, 6.80, 1.05], [1.37, 6.37, .87],
    [2.96, 5.78, .81], [4.08, 4.68, 1.01], [4.63, 3.49, .90],
    [5.07, 2.04, 1.16], [5.58, .47, 1.38], [5.93, -1.4, 1.55],
  ];
  const rings = curve.map(([x, y, width], i) => {
    const a = curve[Math.max(i - 1, 0)], b = curve[Math.min(i + 1, curve.length - 1)];
    const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy);
    return Array.from({ length: 7 }, (_, facet) => {
      const angle = TAU * facet / 7;
      const r = (.81 + .27 * hash2(i + 28, facet + 61)) * width;
      const side = Math.cos(angle) * r;
      return [x - side * dy / length, y + side * dx / length,
        Math.sin(angle) * r * 1.38 + .44 * Math.sin(i * .56)];
    });
  });
  connectRings(rings, face, (i, j) => sandstone[(i + (j > 3 ? 1 : 0)) % sandstone.length], true);
  stone(face, -6.4, 2.0, 1.95, 2.4, 1.1, 3);
  stone(face, 6.6, -.7, 1.37, 1.9, 1.4, 9);
}

function leaves(face, seed, count, fanned) {
  const colors = fanned ? aridGreens : dryGrass;
  for (let leaf = 0; leaf < count; leaf++) {
    const angle = leaf * 2.39996 + hash2(leaf, seed);
    const x = Math.cos(angle), z = Math.sin(angle);
    const length = fanned ? .37 + .64 * hash2(seed, leaf) : .33 + .43 * hash2(seed, leaf);
    const bend = fanned ? .44 + .72 * hash2(seed + 42, leaf) : .15 + .39 * hash2(seed + 42, leaf);
    const width = fanned ? .092 : .037;
    const b = [x * bend * .39 - z * width, length * .64, z * bend * .39 + x * width];
    const c = [x * bend * .39 + z * width, length * .64, z * bend * .39 - x * width];
    const a = [x * .13, -.04, z * .13], d = [x * bend, length, z * bend];
    const color = colors[leaf % colors.length];
    face(a, b, c, color, .84);
    face(c, b, d, color);
  }
}

function scrub(face) {
  const seeds = [[0, 0, .98], [-.55, -.39, .56], [.43, -.46, .65], [.62, .28, .51], [-.42, .5, .58]];
  for (const [i, [x, z, height]] of seeds.entries()) {
    const transformed = (a, b, c, tint, light) => {
      function vertex([vx, vy, vz]) { return [vx * height + x * vy, vy * height, vz * height + z * vy]; }
      face(vertex(a), vertex(b), vertex(c), tint, light);
    };
    leaves(transformed, 17 + i, 7, true);
  }
}

export function buildDesertProp(kind) {
  const { face, geometry } = sculpt();
  const plant = kind === "grass" || kind === "scrub" || kind === "yucca";
  if (kind === "arch") arch(face);
  if (kind === "spire") {
    stone(face, 0, 0, 1.42, 5.3, 1.19, 7, true);
    stone(face, 2.56, -1.3, 1.1, 3.4, .83, 17, true);
    stone(face, -1.75, .56, 1.47, 1.96, 1.18, 18);
  }
  if (kind === "scree") {
    stone(face, 0, 0, .96, .74, .61, 8);
    stone(face, -.99, .63, .47, .31, .37, 4);
    stone(face, .93, -.35, .52, .53, .45, 21);
    stone(face, -.31, 1.21, .25, .23, .24, 29);
  }
  if (kind === "grass") leaves(face, 32, 13, false);
  if (kind === "yucca") leaves(face, 17, 19, true);
  if (kind === "scrub") scrub(face);
  return new Mesh(geometry(), flat(0xffffff, {
    vertexColors: true, surface: plant ? "none" : "rock", side: plant ? DoubleSide : FrontSide,
  }));
}

function samplePoint(kind, rule, world, i, j) {
  const r = hash2(i + rule.pitch, j - 23);
  if (r > rule.chance) return null;
  const x = rule.pitch * (i + .12 + .76 * hash2(i * 2 + 13, j - 3));
  const z = rule.pitch * (j + .12 + .76 * hash2(i + 81, j * 2 - 28));
  if ((x - desertDunes.x) ** 2 + (z - desertDunes.z) ** 2 < 8 ** 2) return null;
  const weight = desertWeight(x, z);
  if (weight < .33 || r > rule.chance * (.22 + .78 * weight)) return null;
  if (world.isReserved(x, z, rule.pad) || world.riverDist(x, z, 8) < 7.9) return null;
  const y = world.baseHeightAt(x, z);
  if (y < world.seaLevel + 9) return null;
  const scale = rule.scale[0] + (rule.scale[1] - rule.scale[0]) * hash2(i + 99, j + 51);
  const yaw = hash2(i + 22, j - 49) * TAU;
  if (kind === "arch" || kind === "spire") {
    const reach = (kind === "arch" ? 6.4 : 3.1) * scale;
    const dx = reach * Math.cos(yaw), dz = reach * Math.sin(yaw);
    for (const sign of [-1, 1]) {
      const h = world.baseHeightAt(x + sign * dx, z - sign * dz);
      if (Math.abs(h - y) > .85 * scale ||
          world.isReserved(x + sign * dx, z - sign * dz, rule.pad)) return null;
    }
  }
  return { x, y, z, yaw, scale };
}

export function createDesertScenery(scene, world, mobile) {
  const tier = mobile ? 0 : 1;
  const group = new Group();
  group.name = "desert-scenery";
  scene.add(group);
  const batches = Object.entries(scatter).map(([kind, rule]) => ({
    kind, rule, range: rule.range[tier], limit: rule.cap[tier], placements: new Map(),
  }));
  const pose = new Object3D();
  let lastX = Infinity, lastY = Infinity, lastZ = Infinity, active = false;
  return {
    update(camera) {
      const { x, y, z } = camera.position;
      if ((x - lastX) ** 2 + (z - lastZ) ** 2 + (y - lastY) ** 2 < 20 ** 2) return;
      lastX = x; lastZ = z; lastY = y;
      active = desertWeight(x, z) > .17 && y - world.baseHeightAt(x, z) < (mobile ? 285 : 440);
      group.visible = active;
      if (!active) return;
      for (const batch of batches) {
        const { kind, rule, range, limit, placements } = batch;
        const pitch = rule.pitch, maxDistance = range * range;
        const nearby = [];
        const gateDistance = (desertGate.x - x) ** 2 + (desertGate.z - z) ** 2;
        if (kind === "arch" && gateDistance < maxDistance) {
          const y = world.baseHeightAt(desertGate.x, desertGate.z);
          nearby.push({ site: { ...desertGate, y }, d2: gateDistance });
        }
        for (let i = Math.floor((x - range) / pitch); i <= Math.floor((x + range) / pitch); i++) {
          for (let j = Math.floor((z - range) / pitch); j <= Math.floor((z + range) / pitch); j++) {
            const key = i * 65_536 + j;
            if (!placements.has(key)) {
              if (placements.size >= 768) placements.delete(placements.keys().next().value);
              placements.set(key, samplePoint(kind, rule, world, i, j));
            }
            const site = placements.get(key);
            if (!site) continue;
            if (kind === "arch" && (site.x - desertGate.x) ** 2 + (site.z - desertGate.z) ** 2 < 165 ** 2) continue;
            const d2 = (site.x - x) ** 2 + (site.z - z) ** 2;
            if (d2 < maxDistance) nearby.push({ site, d2 });
          }
        }
        if (!nearby.length) {
          if (batch.mesh) batch.mesh.visible = false;
          continue;
        }
        nearby.sort((a, b) => a.d2 - b.d2);
        if (!batch.mesh) {
          const model = buildDesertProp(kind);
          batch.mesh = new InstancedMesh(model.geometry, model.material, limit);
          batch.mesh.name = `desert-${kind}`;
          batch.mesh.receiveShadow = true;
          group.add(batch.mesh);
        }
        const mesh = batch.mesh;
        mesh.visible = true;
        mesh.count = Math.min(nearby.length, limit);
        for (let i = 0; i < mesh.count; i++) {
          const site = nearby[i].site;
          pose.position.set(site.x, site.y, site.z);
          pose.rotation.y = site.yaw;
          pose.scale.setScalar(site.scale);
          pose.updateMatrix();
          mesh.setMatrixAt(i, pose.matrix);
        }
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
      }
    },
    stats() {
      let visible = 0, drawCalls = 0, triangles = 0;
      const byKind = {};
      for (const { kind, mesh } of batches) {
        const count = active && mesh?.visible ? mesh.count : 0;
        byKind[kind] = count;
        if (!count) continue;
        visible += count;
        drawCalls++;
        triangles += count * mesh.geometry.attributes.position.count / 3;
      }
      return { visible, drawCalls, triangles, byKind };
    },
    dispose() {
      for (const { mesh, placements } of batches) {
        mesh?.geometry.dispose();
        mesh?.dispose();
        placements.clear();
      }
      group.removeFromParent();
    },
  };
}
