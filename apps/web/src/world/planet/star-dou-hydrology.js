import { CatmullRomCurve3, Vector3 } from "three";
import { clamp, lerp, smoothstep } from "../../reference/majo-world/core/util.js";

export const starDouLake = { x: 46897, z: 6037, rx: 68, rz: 49, level: 626 };
export const starDouLakeView = { x: 46822, z: 6031 };
export const starDouCreekView = { x: 46857, z: 5927 };
export const starDouWaterBounds = { west: 46782, east: 47078, north: 5832, south: 6132 };
const lake = starDouLake;

export function starDouLakeEdge(x, z) {
  return 1 + 0.075 * x * (4 * x * x - 3) + 0.066 * z * (3 - 4 * z * z) + 0.045 * (x * x - z * z);
}

export function starDouLakeDistance(x, z) {
  const u = (x - lake.x) / lake.rx, v = (z - lake.z) / lake.rz;
  const r = Math.hypot(u, v);
  return (r ? r / starDouLakeEdge(u / r, v / r) - 1 : -1) * lake.rz;
}

function creekPoints(controls) {
  const curve = new CatmullRomCurve3(controls.map(([x, z]) => new Vector3(x, 0, z)));
  const divisions = 3;
  const segments = (controls.length - 1) * divisions;
  return Array.from({ length: segments + 1 }, (_, i) => {
    const { x, z } = curve.getPoint(i / segments);
    const part = Math.min(controls.length - 2, Math.floor(i / divisions));
    const t = i / divisions - part;
    return { x, z, level: lerp(controls[part][2], controls[part + 1][2], t),
      width: lerp(controls[part][3], controls[part + 1][3], t) };
  });
}

// Two upland springs reach the same basin. The last sections stay at lake level.
export const starDouCreeks = [
  creekPoints([[46865, 5855, 642.6, 0], [46853, 5875, 639.8, 2.5], [46850, 5901, 637.5, 3.6],
    [46867, 5928, 635.4, 4.2], [46857, 5954, 633.3, 3.5], [46860, 5973, 629.6, 4.1],
    [46876, 5989, 626, 4.5], [46889, 6005, 626, 4.9], [46892, 6021, 626, 5.2]]),
  creekPoints([[47054, 5884, 655.8, 0], [47029, 5915, 651.2, 1.7], [47017, 5937, 645, 2.5],
    [46996, 5951, 640, 2.9], [46976, 5964, 635.9, 3.3], [46968, 5988, 630.4, 3.0],
    [46945, 6003, 626, 3.2], [46929, 6020, 626, 3.7]]),
];

const sections = starDouCreeks.flatMap((points) => points.slice(1).map((b, i) => {
  const a = points[i], dx = b.x - a.x, dz = b.z - a.z;
  return { a, b, dx, dz, inverse: 1 / (dx * dx + dz * dz),
    west: Math.min(a.x, b.x), east: Math.max(a.x, b.x), north: Math.min(a.z, b.z), south: Math.max(a.z, b.z) };
}));

function inWaterRegion(x, z, margin) {
  const { west, east, north, south } = starDouWaterBounds;
  return x >= west - margin && x <= east + margin && z >= north - margin && z <= south + margin;
}

function creekProjection(x, z, section) {
  return clamp(((x - section.a.x) * section.dx + (z - section.a.z) * section.dz) * section.inverse, 0, 1);
}

function creekDistance(x, z, section, t) {
  const { a, b, dx, dz } = section;
  return Math.hypot(x - a.x - dx * t, z - a.z - dz * t) - lerp(a.width, b.width, t);
}

function nearSection(x, z, section, margin) {
  return x >= section.west - margin && x <= section.east + margin &&
    z >= section.north - margin && z <= section.south + margin;
}

export function starDouWaterDistance(x, z, cap = Infinity) {
  if (!inWaterRegion(x, z, cap)) return cap;
  let distance = starDouLakeDistance(x, z);
  for (const section of sections) {
    if (!nearSection(x, z, section, Math.min(distance, cap) + 7)) continue;
    distance = Math.min(distance, creekDistance(x, z, section, creekProjection(x, z, section)));
  }
  return Math.min(cap, Math.max(0, distance));
}

export function starDouWaterLevelAt(x, z) {
  if (!inWaterRegion(x, z, 0)) return -Infinity;
  // The flat lake hides stream ends where the two ribbons run into the basin.
  if (starDouLakeDistance(x, z) < 0) return lake.level;
  let closest = 0, level = -Infinity;
  for (const section of sections) {
    if (!nearSection(x, z, section, 6)) continue;
    const t = creekProjection(x, z, section);
    const distance = creekDistance(x, z, section, t);
    if (distance >= closest) continue;
    closest = distance;
    level = lerp(section.a.level, section.b.level, t);
  }
  return level;
}

export function starDouWaterGround(x, z, height) {
  if (!inWaterRegion(x, z, 0)) return height;
  const shore = starDouLakeDistance(x, z);
  if (shore < 31) {
    const bed = lake.level + clamp(shore * 0.40, -8.5, 5.5);
    height = lerp(height, bed, smoothstep(31, 7, shore));
  }
  if (shore <= -2) return height;

  let closest = 13, level = 0;
  for (const section of sections) {
    if (!nearSection(x, z, section, 19)) continue;
    const t = creekProjection(x, z, section);
    const distance = creekDistance(x, z, section, t);
    if (distance >= closest) continue;
    closest = distance;
    level = lerp(section.a.level, section.b.level, t);
  }
  if (closest === 13) return height;
  const bed = level + clamp(closest * 0.58, -1.45, 3.1);
  return lerp(height, bed, smoothstep(13, 2.4, closest) * smoothstep(-2, 1.5, shore));
}
