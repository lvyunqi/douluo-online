import { landmarkAt } from "../../reference/majo-world/data/landmarks.js";
import { mulberry32 } from "../../reference/majo-world/core/util.js";
import { shrekContains, shrekGround, shrekLakeDistance, shrekLayout, shrekRoadDistance } from "./shrek-layout.js";
import { shrekBoulevard, shrekMonuments, shrekPlaza, shrekProcessionEdge } from "./shrek-plaza-layout.js";
import { shrekTrainingEdge } from "./shrek-training-layout.js";

const footprints = {
  lamp: [0.8, 0.8],
  bench: [2.8, 1.1],
  planter: [3.2, 1.4],
  green: [5.2, 2.8],
  tree: [2.8, 2.8],
};
const streetFronts = new Set(["house", "shop", "rowhouse", "stonehouse"]);
const streets = [
  { from: [649, 456], to: [1196, 456], theme: "market", curb: 6.8, interval: 27 },
  ...[316, 525, 663].map(z => ({ from: [691, z], to: [904, z], theme: "outer", curb: 4.6, interval: 31 })),
  ...[316, 594, 732].map(z => ({ from: [931, z], to: [1185, z], theme: "old", curb: 4.6, interval: 27 })),
  { from: [915, 268], to: [915, 726], theme: "old", curb: 7.1, interval: 31 },
  { from: [840, 810], to: [1687, 810], theme: "outer", curb: 6.8, interval: 32 },
  { from: [840, 869], to: [1687, 869], theme: "outer", curb: 6.8, interval: 29 },
  { from: [987, 932], to: [1687, 932], theme: "outer", curb: 7.1, interval: 43 },
  { from: [1041, 748], to: [1678, 748], theme: "lakeside", curb: 7.4, interval: 33 },
  { from: [1340, 225], to: [1950, 219], theme: "market", curb: 7.1, interval: 40 },
  { from: [1990, 222], to: [1990, 383], theme: "academy", curb: 7.4, interval: 27 },
  { from: [2073, 263], to: [2073, 733], theme: "academy", curb: 5.3, interval: 29 },
  { from: [2120, 397], to: [2120, 757], theme: "outer", curb: 4.8, interval: 24 },
  { from: [1990, 787], to: [1990, 863], theme: "outer", curb: 7.4, interval: 25 },
];

function outsideDoor(x, z, radius, building) {
  const { x: bx, z: bz, d, yaw } = building;
  const dx = x - bx;
  const dz = z - bz;
  const reach = d / 2 + 8 + radius;
  if (Math.abs(dx) > reach || Math.abs(dz) > reach) return true;
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const front = dx * sin + dz * cos - d / 2;
  const halfWidth = streetFronts.has(building.style) ? 2.5 : 4.5;
  return front < -radius || front > 8 + radius ||
    Math.abs(dx * cos - dz * sin) > halfWidth + radius;
}

export function shrekStreetDecorations() {
  const random = mulberry32(650218);
  const decorations = [];
  const occupied = [];
  const buildings = shrekLayout.buildings;
  const structures = buildings.concat(shrekLayout.wallSegments).map(b => ({
    ...b, cos: Math.cos(b.yaw), sin: Math.sin(b.yaw), reach: Math.hypot(b.w, b.d) / 2,
  }));

  function add(kind, x, z, yaw, theme, scale = 1, onBoulevard = false) {
    const [width, depth] = footprints[kind];
    const halfWidth = width * scale / 2;
    const halfDepth = depth * scale / 2;
    const radius = Math.hypot(halfWidth, halfDepth);
    const structureClearance = kind === "tree" ? 3.9 * scale : radius + 0.35;
    if (!shrekContains(x, z) ||
        (onBoulevard ? shrekGround(x, z, 0) < 13 : shrekLakeDistance(x, z) < 1.16) ||
        shrekTrainingEdge(x, z) < radius + 7 || landmarkAt(x, z, radius + 1)) return;
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    for (const b of structures) {
      const dx = x - b.x;
      const dz = z - b.z;
      const reach = b.reach + structureClearance;
      if (Math.abs(dx) > reach || Math.abs(dz) > reach) continue;
      const side = Math.abs(dx * b.cos - dz * b.sin) - b.w / 2;
      const front = Math.abs(dx * b.sin + dz * b.cos) - b.d / 2;
      if (kind === "tree") {
        if (Math.hypot(Math.max(0, side), Math.max(0, front)) < structureClearance) return;
      } else {
        const aligned = Math.abs(cos * b.cos + sin * b.sin);
        const across = Math.abs(sin * b.cos - cos * b.sin);
        if (side < halfWidth * aligned + halfDepth * across + 0.35 &&
            front < halfWidth * across + halfDepth * aligned + 0.35) return;
      }
    }
    if (buildings.some(b => !outsideDoor(x, z, radius, b))) return;
    if (occupied.some(p => Math.hypot(x - p.x, z - p.z) < radius + p.radius + 0.55)) return;
    if (onBoulevard && shrekMonuments.some(m => Math.hypot(x - m.x, z - m.z) < m.radius + radius + 2)) return;
    if (!onBoulevard && shrekProcessionEdge(x, z) < radius + 5) return;
    if (shrekRoadDistance(x, z) < 2.35) return;
    for (const side of [-halfWidth, halfWidth]) for (const front of [-halfDepth, halfDepth]) {
      if (shrekRoadDistance(x + side * cos + front * sin, z - side * sin + front * cos) < 2.05) return;
    }
    occupied.push({ x, z, radius });
    decorations.push({ kind, x, z, yaw, scale, theme });
  }

  // The ceremonial lamps and gardens follow the outer verge and leave the statue procession open.
  for (const side of [-1, 1]) {
    const x = shrekPlaza.x + side * (shrekBoulevard.halfWidth + 0.8);
    const yaw = side < 0 ? Math.PI / 2 : -Math.PI / 2;
    for (const z of [418, 448, 507, 546, 583]) add("lamp", x, z, yaw, "plaza", 1.17, true);
    for (const z of [430, 458, 522, 560, 593]) {
      add("planter", x, z, yaw, "plaza", 1.25, true);
      add("bench", x, z + 5.8, yaw, "plaza", 1.12, true);
    }
    for (const z of [418, 456, 584]) add("green", x + side * 5.2, z, yaw, "academy", 1.15, true);
  }

  for (const [kind, x, z, yaw, scale] of [
    ["bench", 782.5, 450.2, 0, 1],
    ["bench", 813.5, 462.3, Math.PI, 1],
    ["green", 749, 445, 0, 0.93],
    ["green", 785.5, 468.1, Math.PI, 0.89],
    ["tree", 749, 438, 0, 0.95],
    ["tree", 786, 476, 0, 0.97],
    ["bench", 1253, 875.4, Math.PI, 1],
    ["green", 1262, 878.4, Math.PI, 0.93],
  ]) add(kind, x, z, yaw, "outer", scale);
  add("planter", 1109.1, 465.5, Math.PI, "market", 1.12);
  add("green", 1115.8, 466.5, Math.PI, "market", 1.02);
  add("planter", 1137.5, 463.8, Math.PI, "market", 1.04);

  for (const { from, to, theme, curb, interval } of streets) {
    const dx = to[0] - from[0];
    const dz = to[1] - from[1];
    const length = Math.hypot(dx, dz);
    const ux = dx / length;
    const uz = dz / length;
    const bearing = Math.atan2(-uz, ux);
    for (const side of [-1, 1]) {
      // A clear path runs along the frontage between furniture and the doors.
      const yaw = side > 0 ? bearing + Math.PI : bearing;
      function at(kind, offset, setback, scale) {
        const x = from[0] + ux * offset - uz * side * (curb + setback);
        const z = from[1] + uz * offset + ux * side * (curb + setback);
        add(kind, x, z, yaw, theme, scale);
      }
      let bay = 0;
      const start = 6 + (side > 0 ? interval * 0.42 : 0);
      for (let offset = start; offset < length - 4; offset += interval) {
        at("lamp", offset, 0, 0.9 + random() * 0.18);
        if (bay % 3 === 1) {
          at("bench", offset + 5.5, 1.2, 0.96 + random() * 0.13);
          at("planter", offset + 9.2, 1.2, 0.94 + random() * 0.14);
        }
        if (bay % 3 === 2) {
          at("tree", offset + 5.5, 2.3, 0.83 + random() * 0.22);
          at("green", offset + 12.5, 2.2, 0.88 + random() * 0.18);
        }
        bay++;
      }
    }
  }

  for (const building of buildings) {
    if (!streetFronts.has(building.style)) continue;
    const { x, z, w, d, district, yaw, style } = building;
    if (random() > (style === "shop" ? 0.8 : 0.58)) continue;
    const side = random() < 0.5 ? -1 : 1;
    const setback = style === "shop" ? 2.95 : 1.65;
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const plantAt = (sign, kind, scale) => {
      const u = sign * (w / 2 - 1.25);
      const v = d / 2 + setback;
      add(kind, x + u * cos + v * sin, z - u * sin + v * cos, yaw, district, scale);
    };
    plantAt(side, "planter", w < 15 ? 0.82 : 1.06);
    if (w >= 16 && random() < 0.28) plantAt(-side, style === "shop" ? "planter" : "green", 0.82);
  }

  return decorations;
}
