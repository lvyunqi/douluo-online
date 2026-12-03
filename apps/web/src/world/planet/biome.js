import { smoothstep } from "../../reference/majo-world/core/util.js";
import { CONTINENT_SCALE, MAP_ORIGIN_NORTH, ORIGIN_Z } from "./coordinates.js";

const WARM = 8500, COLD = 24600;
const WARM_SNOW_LINE = 1170, NORTH_SNOW_DROP = 310;
const POLAR_EDGE = 25_800, POLAR_COAST = 34_100, POLAR_SNOW_DROP = 575;
const LOWER = 260, UPPER = 100;
export const desertBasin = { x: -150_000, z: 48_000, rx: 55_000, rz: 43_000 };
export const desertDunes = { x: -143_000, z: 55_000, rx: 30_000, rz: 22_000 };
const forestBelts = [
  [49_000, 5500, 35_000, 28_000],
  [69_000, -46_000, 31_000, 36_000],
  [25_000, 48_000, 33_000, 41_000],
  [-42_000, -43_000, 37_000, 61_000],
  [-201_000, -49_000, 43_000, 43_000],
];
const forestBounds = forestBelts.reduce(([west, east, north, south], [x, z, rx, rz]) =>
  [Math.min(west, x - rx), Math.max(east, x + rx), Math.min(north, z - rz), Math.max(south, z + rz)],
  [Infinity, -Infinity, Infinity, -Infinity]);

function influence(distanceSquared) {
  return 1 - smoothstep(0.24, 1, distanceSquared);
}

export function desertWeight(x, z) {
  const dx = (x - desertBasin.x) / desertBasin.rx, dz = (z - desertBasin.z) / desertBasin.rz;
  return influence(dx * dx + (dz + dx * 0.20) ** 2);
}

export function forestWeight(x, z) {
  if (Math.max(Math.abs(x), Math.abs(z)) <= 3800 ||
      x < forestBounds[0] || x > forestBounds[1] || z < forestBounds[2] || z > forestBounds[3]) return 0;
  let nearest = 1;
  for (const [cx, cz, rx, rz] of forestBelts) {
    const dx = (x - cx) / rx, dz = (z - cz) / rz;
    nearest = Math.min(nearest, dx * dx + dz * dz);
  }
  return influence(nearest);
}

export function desertRelief(x, z, height) {
  if (height < 45) return 0;
  // Keep the existing city elevations and stable trunk road alignments.
  const zone = influence(((x - desertDunes.x) / desertDunes.rx) ** 2 + ((z - desertDunes.z) / desertDunes.rz) ** 2);
  if (!zone) return 0;
  const winding = (x + z * 0.57) / 197 + 1.7 * Math.sin(z / 1800) + 0.56 * Math.sin((z - x * 0.3) / 640);
  const dune = (Math.sin(winding) + 1) * 0.5;
  return zone * smoothstep(45, 95, height) * (22 * dune ** 2.7 + Math.sin(winding * 1.67) * 2.5);
}

export function snowLine(north) {
  return WARM_SNOW_LINE - NORTH_SNOW_DROP * smoothstep(WARM, COLD, north)
    - POLAR_SNOW_DROP * smoothstep(POLAR_EDGE, POLAR_COAST, north);
}

export function alpineWeight(height, north) {
  const line = snowLine(north);
  return smoothstep(line - LOWER, line - UPPER, height);
}

export const BIOME_GLSL = /* glsl */`
float worldDesert(vec2 p) {
  vec2 d = (p - vec2(${desertBasin.x}.0, ${desertBasin.z}.0)) / vec2(${desertBasin.rx}.0, ${desertBasin.rz}.0);
  d.y += d.x * 0.20;
  return 1.0 - smoothstep(0.24, 1.0, dot(d, d));
}
float worldForest(vec2 p) {
  if (max(abs(p.x), abs(p.y)) <= 3800.0 || p.x < ${forestBounds[0]}.0 || p.x > ${forestBounds[1]}.0 ||
      p.y < ${forestBounds[2]}.0 || p.y > ${forestBounds[3]}.0) return 0.0;
  float nearest = 1.0;
  ${forestBelts.map(([x, z, rx, rz], i) => `
  vec2 b${i} = (p - vec2(${x}.0, ${z}.0)) / vec2(${rx}.0, ${rz}.0);
  nearest = min(nearest, dot(b${i}, b${i}));`).join("")}
  return 1.0 - smoothstep(0.24, 1.0, nearest);
}
float worldSnowLine(vec2 p) {
  float north = ${MAP_ORIGIN_NORTH.toFixed(1)} + (${ORIGIN_Z.toFixed(1)} - p.y) / ${CONTINENT_SCALE.toFixed(1)};
  return ${WARM_SNOW_LINE.toFixed(1)} - ${NORTH_SNOW_DROP.toFixed(1)} *
    smoothstep(${WARM.toFixed(1)}, ${COLD.toFixed(1)}, north) - ${POLAR_SNOW_DROP.toFixed(1)} *
    smoothstep(${POLAR_EDGE.toFixed(1)}, ${POLAR_COAST.toFixed(1)}, north);
}
float worldAlpine(float height, float line) {
  return smoothstep(line - ${LOWER.toFixed(1)}, line - ${UPPER.toFixed(1)}, height);
}
vec3 worldAlpineTint(vec3 color, float weight, float grain) {
  vec3 cool = mix(vec3(0.73, 0.87, 0.98), vec3(1.06, 1.03, 0.83), grain);
  return color * mix(vec3(1.0), cool, weight);
}
`;
