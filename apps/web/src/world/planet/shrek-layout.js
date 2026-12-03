import { lerp, mulberry32, smoothstep } from "../../reference/majo-world/core/util.js";
import { landmarkAt } from "../../reference/majo-world/data/landmarks.js";
import { createPolylineField } from "../polyline-field.js";
import { ORIGIN_X, ORIGIN_Z } from "./coordinates.js";
import { pavilionContains, pavilionTerrace, pavilionWalls, seaGodPavilion } from "./shrek-pavilion-layout.js";
import { shrekBoulevard, shrekMonuments, shrekPedestalHeight, shrekPlaza, shrekProcessionEdge } from "./shrek-plaza-layout.js";
import { shrekTrainingEdge, shrekTrainingGround, shrekTrainingWalls } from "./shrek-training-layout.js";

export const seaGodLake = { x: 1550, z: 486, rx: 370, rz: 254 };
export const seaGodIsland = { x: 1550, z: 486, rx: 116, rz: 90 };
export const shrekBounds = { west: 620, east: 2140, north: 194, south: 962 };

const { west, east, north, south } = shrekBounds;
const nw = west + north + 96, ne = east - north - 64;
const se = east + south - 66, sw = south - west - 96;
const { x: lx, z: lz, rx, rz } = seaGodLake;
const processionNorth = shrekBoulevard.north;
const processionSouth = shrekPlaza.z + shrekPlaza.halfLength;
const southFoothillEnd = south + 350;
const eastFoothillEnd = 2640;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const random = mulberry32(41230);
const avenues = [], lanes = [], buildings = [], wallSegments = [];
const road = (list, ...pts) => list.push({ pts });

function edgeDistance(x, z, cx, cz, sx, sz, amplitude, phase) {
  const u = (x - cx) / sx, v = (z - cz) / sz;
  const a = Math.atan2(v, u);
  const edge = 1 + amplitude * (0.58 * Math.sin(3 * a + phase) + 0.27 * Math.cos(5 * a - phase)
    + 0.15 * Math.sin(8 * a + 2.1));
  return Math.hypot(u, v) / edge;
}

export function shrekLakeDistance(x, z) {
  return edgeDistance(x, z, lx, lz, rx, rz, 0.13, 0.4);
}

export function shrekIslandDistance(x, z) {
  return edgeDistance(x, z, seaGodIsland.x, seaGodIsland.z, seaGodIsland.rx, seaGodIsland.rz, 0.14, 1.8);
}

export function shrekWaterAt(x, z) {
  return Math.abs(x - lx) < rx * 1.30 && Math.abs(z - lz) < rz * 1.30 && shrekLakeDistance(x, z) < 1.15;
}

export function shrekContains(x, z) {
  return x >= west && x <= east && z >= north && z <= south &&
    x + z >= nw && x - z <= ne && x + z <= se && z - x <= sw;
}

export function shrekGround(x, z, natural) {
  if (x < west - 114 || x > eastFoothillEnd || z < ORIGIN_Z - 12 || z > southFoothillEnd) return natural;
  const outside = Math.max(west - x, x - east, north - z, z - south, nw - x - z,
    x - z - ne, x + z - se, z - x - sw);
  let weight = 1 - smoothstep(2, 65, outside);
  // The southern shore curves around low hills, and the eastern plain joins the inland terrain.
  if (outside > 2) {
    if (z > south - 100 && x < 2320) {
      const coast = south + 223 + 73 * Math.sin(x * 0.0061 + 0.25) + 48 * Math.sin(x * 0.0117 - 0.4);
      const southern = smoothstep(west - 114, west + 205, x) * smoothstep(south - 100, south - 30, z) *
        (1 - smoothstep(south + 9, coast, z)) * (1 - smoothstep(2050, 2320, x));
      weight = Math.max(weight, southern);
    }
    if (x > 2070 && z > 118) {
      const eastern = smoothstep(2070, 2180, x) * (1 - smoothstep(2410, eastFoothillEnd, x)) *
        smoothstep(118, 235, z) * (1 - smoothstep(815, 1205, z));
      weight = Math.max(weight, eastern);
    }
  }
  // Preserve the spawn lane and ease the new paved approach into it.
  const lead = z - ORIGIN_Z;
  const approachX = 2224 - 0.65 * clamp(lead, 0, 155);
  const approach = smoothstep(4, 38, lead) * (1 - smoothstep(7, 34, Math.abs(x - approachX))) *
    (1 - smoothstep(158, 204, lead));
  weight = Math.max(weight, approach);
  if (weight <= 0) return natural;

  const rolling = smoothstep(2, 85, outside) * (2.8 * Math.sin(x * 0.009 - z * 0.013) +
    1.7 * Math.cos(x * 0.021 + z * 0.017));
  const shelf = 17.2 + 9.5 * (1 - smoothstep(950, 1780, x)) + 8.2 * smoothstep(602, 805, z) + rolling +
    1.1 * Math.sin(x * 0.016 + z * 0.011) + 0.72 * Math.cos(z * 0.025 - x * 0.006);
  let grade = lerp(shelf, 17.5, approach);
  if (Math.abs(x - lx) < rx * 1.52 && Math.abs(z - lz) < rz * 1.52) {
    const lake = shrekLakeDistance(x, z);
    const bed = lerp(-23, 3.2, smoothstep(0.76, 1.018, lake));
    grade = lerp(bed, grade, smoothstep(0.987, 1.34, lake));
    if (Math.abs(x - lx) < seaGodIsland.rx * 1.42 && Math.abs(z - lz) < seaGodIsland.rz * 1.42) {
      const island = shrekIslandDistance(x, z);
      const bank = lerp(-23, 3.9, 1 - smoothstep(0.91, 1.25, island));
      const rise = 10.9 * (1 - smoothstep(0.19, 0.88, island));
      grade = Math.max(grade, pavilionTerrace(x - seaGodIsland.x, z - seaGodIsland.z, bank + rise));
    }
  }
  const lakeBank = 52, cityBank = 18;
  if (x > shrekPlaza.x - shrekPlaza.halfWidth - lakeBank && x < shrekPlaza.x + shrekPlaza.halfWidth + cityBank &&
      z > processionNorth - lakeBank && z < processionSouth + lakeBank) {
    const shoulder = lerp(lakeBank, cityBank, smoothstep(shrekPlaza.x - shrekPlaza.halfWidth, shrekPlaza.x, x));
    const terrace = 1 - smoothstep(0.5, shoulder, shrekProcessionEdge(x, z));
    grade = lerp(grade, 18.6 + 0.014 * (z - processionNorth), terrace);
  }
  if (Math.abs(x - shrekTrainingGround.x) < shrekTrainingGround.halfWidth + 18 &&
      Math.abs(z - shrekTrainingGround.z) < shrekTrainingGround.halfLength + 18) {
    const terrace = 1 - smoothstep(2, 18, shrekTrainingEdge(x, z));
    grade = lerp(grade, shrekTrainingGround.grade, terrace);
  }
  return lerp(natural, grade, weight);
}

function building(style, district, x, z, w, d, height, yaw = 0, base) {
  const radius = Math.hypot(w, d) / 2;
  if (shrekTrainingEdge(x, z) <= radius + 7 || landmarkAt(x, z, radius)) return;
  buildings.push({ style, district, x, z, w, d, height, yaw, base });
}

// The perimeter climbs in short spans and leaves a walkable opening in each gatehouse.
const perimeter = [[west, north + 96], [west + 96, north], [east - 64, north], [east, north + 64],
  [east, south - 66], [east - 66, south], [west + 96, south], [west, south - 96], [west, north + 96]];
const gates = new Map([[1, [1990, north]], [3, [east, 350]], [5, [1310, south]], [7, [west, 456]]]);
for (let i = 0; i < perimeter.length - 1; i++) {
  const [ax, az] = perimeter[i], [bx, bz] = perimeter[i + 1];
  const length = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / length, dz = (bz - az) / length;
  const yaw = Math.atan2(-dz, dx), gate = gates.get(i);
  const along = gate && Math.hypot(gate[0] - ax, gate[1] - az);
  const ranges = gate ? [[0, along - 13], [along + 13, length]] : [[0, length]];
  if (gate) building("gate", i === 1 || i === 3 ? "academy" : "outer", ...gate, 27, 14, 21, yaw);
  while (ranges.length) {
    const [start, end] = ranges.shift();
    const count = Math.ceil((end - start) / 22);
    for (let j = 0; j < count; j++) {
      const span = (end - start) / count, position = start + (j + 0.5) * span;
      wallSegments.push({ x: ax + dx * position, z: az + dz * position, w: span + 0.1,
        d: 3.8, height: 7.8, yaw });
    }
  }
  if (i % 2 === 0) building("tower", i === 2 ? "academy" : "outer", ax, az, 14, 14, 22, yaw);
}

road(avenues, [ORIGIN_X, ORIGIN_Z], [2209, 104], [2160, 148], [2090, 159], [1990, 162], [1990, 250]);
road(avenues, [906, 230], [1170, 230], [1360, 225], [1770, 219], [1990, 219], [2073, 245]);
road(avenues, [west - 25, 456], [1219, 456]);
road(avenues, [1946, 486], [1990, 486], [2073, 449], [2073, 350], [2184, 350]);
road(avenues, [1990, 219], [1990, 486], [1990, 717]);
road(avenues, [915, 258], [915, 748], [1310, 748], [1310, south + 30]);
road(avenues, [1310, 748], [1690, 747], [1898, 752], [1943, 776], [2032, 776], [2093, 741]);

// Rows face their closest street, with a gap and varying rooflines at the corners.
function block(district, x1, x2, z1, z2, lots) {
  const stride = (x2 - x1 - 12) / lots;
  for (let i = 0; i < lots; i++) for (const side of [-1, 1]) {
    const x = x1 + 6 + (i + 0.5) * stride + (random() - 0.5) * 2.6;
    const d = 10 + random() * 8, w = Math.min(stride - 2.5, 13 + random() * 7);
    const z = side < 0 ? z1 + 8 + d / 2 : z2 - 8 - d / 2;
    if (shrekLakeDistance(x, z) < 1.13 || !shrekContains(x, z)) continue;
    const lot = i + Number(side > 0);
    const type = district === "outer" ? (lot % 3 === 1 ? "rowhouse" : "stonehouse")
      : district === "market" && lot % 3 !== 1 ? "shop" : "house";
    const height = 7.5 + random() * 4.2 + (district === "old" || type === "shop" ? 2.4 : 0)
      + (district === "outer" ? 1.5 + (lot % 3) * 0.9 : 0);
    if (shrekProcessionEdge(x, z) > Math.hypot(w / 2, d / 2) + 3) {
      building(type, district, x, z, w, d, height, side < 0 ? Math.PI : 0);
    }
  }
}

const rows = [249, 316, 386, 456, 525, 594, 663, 732];
for (const x of [919, 991, 1063, 1135]) road(lanes, [x, 230], [x, 748]);
road(lanes, [1207, 230], [1207, 482]);
road(lanes, [1207, 612], [1207, 748]);
for (const z of rows) road(lanes, [915, z], [z === 525 ? 1188 : z === 594 ? 1195 : 1221, z]);
for (let i = 0; i < 4; i++) for (let j = 0; j < rows.length - 1; j++) {
  if ((i === 2 || i === 3) && j === 3) continue;
  block(j === 2 || j === 3 ? "market" : "old", 919 + i * 72, 991 + i * 72, rows[j], rows[j + 1], 3);
}
building("hall", "old", 1115, 501, 32, 21, 23, Math.PI);
building("tower", "old", 1177, 487, 16, 16, 29, Math.PI);

for (const [x1, x2] of [[1230, 1320], [1320, 1410], [1725, 1815], [1815, 1905]]) {
  road(lanes, [x1, 225], [x1, x1 === 1725 ? 264 : 292]);
  block("market", x1, x2, 233, 292, 4);
}
for (const [x1, x2] of [[1210, 1290], [1331, 1411], [1411, 1491], [1491, 1571], [1571, 1651], [1651, 1731], [1731, 1811], [1811, 1891]]) {
  road(lanes, [x1, 749], [x1, 781]);
  for (let i = 0; i < 3; i++) building("house", "lakeside", x1 + (i + 0.5) * (x2 - x1) / 3,
    774 + 3 * random(), 15 + 4 * random(), 12 + 3 * random(), 8.5 + 4.5 * random(), Math.PI);
}

for (const z of [267, 335, 405, 605, 722]) road(lanes, [1950, z], [z === 405 ? 2073 : 2097, z]);
for (const x of [1950, 2073]) road(lanes, [x, 267], [x, 741]);
for (const [a, b] of [[267, 335], [335, 405]]) {
  block("academy", 1950, 1990, a, b, 2);
  block("academy", 1990, 2073, a, b, 3);
}
road(lanes, [2120, 390], [2120, 784]);
for (const [a, b] of [[390, 460], [460, 530], [530, 605], [605, 662], [662, 722]]) {
  road(lanes, [2073, a], [2120, a]);
  block("outer", 2073, 2120, a, b, 2);
}
building("hall", "academy", 2046, 570, 27, 26, 21, -Math.PI / 2);
building("hall", "academy", 1990, 742, 51, 25, 24, Math.PI);
building("pavilion", "academy", 1942, 453, 12, 12, 11, Math.PI / 2);
building("tower", "academy", 2050, 442, 14, 14, 25);
road(avenues, [1885, 744], [1946, 724], [2037, 724], [2093, 741]);
road(lanes, [1531, 454], [1517, 456], [1511, 480], [1511, 504], [1523, 518], [1531, 518]);
road(lanes, [1529, 454], [1552, 452], [1583, 457], [1619, 462], [1630, 480], [1630, 492], [1619, 509],
  [1582, 515], [1554, 520], [1529, 518]);
road(lanes, [1611, 486], [1630, 486], [1652, 495]);
road(lanes, [1583, 486], [1577, 486], [1571, 475], [1552, 452]);

// The stone boroughs extend the existing side streets beyond the old market.
const westernStreets = [670, 747, 824, 915];
const westernRows = [249, 316, 386, 456, 525, 594, 663, 732, 810, 869];
for (const x of westernStreets.slice(0, -1)) road(lanes, [x, 248 + Math.max(0, 716 - x)], [x, Math.min(932, south - 16 - Math.max(0, 716 - x))]);
for (const z of westernRows) road(lanes, [Math.max(658, nw - z + 17, z - sw + 17), z], [915, z]);
for (let i = 0; i < westernStreets.length - 1; i++) for (let j = 0; j < westernRows.length - 1; j++) {
  block("outer", westernStreets[i], westernStreets[i + 1], westernRows[j], westernRows[j + 1], 2);
}

const southernStreets = [824, 915, 1008, 1101, 1202, 1310, 1413, 1508, 1607, 1706, 1798, 1895, 1990, 2083];
const trainingWestStreet = 1706, trainingEastStreet = 1990;
for (const z of [810, 869, 932]) {
  const end = Math.min(2115, se - z - 12);
  if (z < 932) {
    road(avenues, [789, z], [trainingWestStreet, z]);
    road(avenues, [trainingEastStreet, z], [end, z]);
  } else road(avenues, [789, z], [end, z]);
}
for (const x of southernStreets) {
  if (x > trainingWestStreet && x < trainingEastStreet) continue;
  road(lanes, [x, 793], [x, Math.min(932, se - x - 12)]);
}
for (let i = 0; i < southernStreets.length - 1; i++) {
  const [a, b] = southernStreets.slice(i, i + 2);
  if (i !== 0) block("outer", a, b, 810, 869, 2);
  block("outer", a, b, 869, 932, 2);
}
road(avenues, [1990, 776], [1990, 869]);
const { x: tx, z: tz, halfWidth: tw, halfLength: tl } = shrekTrainingGround;
road(avenues, [trainingWestStreet, tz], [tx - tw, tz]);
road(avenues, [tx + tw, tz], [trainingEastStreet, tz]);
road(avenues, [tx, 750.6], [tx, tz - tl]);
road(avenues, [tx, tz + tl], [tx, 932]);
road(lanes, [trainingWestStreet, 747.4], [trainingWestStreet, 793]);
road(lanes, [tx + tw + 7, 724], [tx + tw + 7, tz]);

const avenueDist = createPolylineField(avenues, 30);
const laneDist = createPolylineField(lanes, 18);
export function shrekRoadDistance(x, z, cap = Infinity) {
  if (x < west - 36 || x > ORIGIN_X + 24 || z < ORIGIN_Z - 13 || z > south + 50) return cap;
  // The terrain and flora both read the paved footprint, including the colonnades.
  if (pavilionContains(x - seaGodIsland.x, z - seaGodIsland.z, 4.6)) return 0;
  const training = shrekTrainingEdge(x, z);
  if (training < 8) cap = Math.min(cap, Math.max(0, training + 1));
  const primary = avenueDist(x, z, 18), local = laneDist(x, z, 11);
  const road = Math.min(cap, primary < 18 ? primary / 2.65 : Infinity, local < 11 ? local / 1.36 : Infinity);
  if (Math.abs(x - shrekPlaza.x) > shrekPlaza.halfWidth + 8 || z < processionNorth - 8 || z > processionSouth + 8) return road;
  return Math.min(road, Math.max(0, shrekProcessionEdge(x, z) + 3));
}

export const shrekTreeSupports = [
  { x: 0, z: 0, radius: 11.3, height: 64 },
  { x: 21, z: 6, radius: 1.9, height: 34 },
  { x: 4, z: 23, radius: 1.7, height: 39 },
  { x: -22, z: 11, radius: 2.0, height: 34 },
  { x: -15, z: -18, radius: 1.6, height: 38 },
  { x: 10, z: -23, radius: 1.8, height: 40 },
];
export const shrekLayout = { buildings, wallSegments };

function footprint({ x, z, w, d, height, yaw, base }, padding = 0.12) {
  return { x, z, halfX: w / 2 + padding, halfZ: d / 2 + padding, yaw, height, base };
}

export function shrekWalls() {
  const walls = wallSegments.map((span) => footprint(span, 0));
  for (const b of buildings) {
    if (b.style === "gate") {
      for (const sign of [-1, 1]) {
        const off = sign * b.w * 0.375;
        walls.push(footprint({ ...b, x: b.x + off * Math.cos(b.yaw), z: b.z - off * Math.sin(b.yaw), w: b.w * 0.25 }));
      }
    } else if (b.style === "pavilion") {
      for (const u of [-1, 1]) for (const v of [-1, 1]) {
        const a = u * b.w * 0.33, c = v * b.d * 0.33;
        walls.push(footprint({ ...b, x: b.x + Math.cos(b.yaw) * a + Math.sin(b.yaw) * c,
          z: b.z - Math.sin(b.yaw) * a + Math.cos(b.yaw) * c, w: 0.42, d: 0.42, height: b.height * 0.68 }));
      }
    } else walls.push(footprint(b));
  }
  for (const { x, z, radius, height } of shrekTreeSupports) {
    walls.push({ x: seaGodIsland.x + x, z: seaGodIsland.z + z, halfX: radius, halfZ: 0, height, yaw: 0 });
  }
  for (const { x, z, radius, height } of shrekMonuments) {
    walls.push({ x, z, halfX: radius, halfZ: 0, height: height + shrekPedestalHeight(radius), yaw: 0 });
  }
  return walls.concat(pavilionWalls(seaGodIsland), shrekTrainingWalls());
}

export function shrekPavilionFloors() {
  return seaGodPavilion.map(({ x, z, w, d, yaw, floor }) => ({
    x: lx + x, z: lz + z, box: true, hw: (w + 0.95) / 2, hd: (d + 0.95) / 2, rot: yaw,
    top: floor + 0.05, thick: 0.17, tag: "sea-god-pavilion",
  }));
}
