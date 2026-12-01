export const CIRCUMFERENCE = 1_048_576;
export const RADIUS = CIRCUMFERENCE / (2 * Math.PI);
export const CONTINENT_SCALE = 4.5;
export const CONTINENT_QUERY_ANGLE = Math.hypot(51_000, 39_000) / RADIUS * CONTINENT_SCALE + 0.01;
export const MAP_ORIGIN_EAST = 14_100;
export const MAP_ORIGIN_NORTH = 2_250;
export const ORIGIN_X = 2224;
export const ORIGIN_Z = 62;
export const TILE_LEVEL = 9;
export const FACES = [
  [[1, 0, 0], [0, 0, -1], [0, 1, 0]],
  [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
  [[0, 1, 0], [0, 0, -1], [-1, 0, 0]],
  [[0, -1, 0], [0, 0, -1], [1, 0, 0]],
  [[0, 0, 1], [1, 0, 0], [0, 1, 0]],
  [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export function chartPosition(east, north) {
  return [ORIGIN_X + (east - MAP_ORIGIN_EAST) * CONTINENT_SCALE,
    ORIGIN_Z + (MAP_ORIGIN_NORTH - north) * CONTINENT_SCALE];
}

export const chartEast = (x) => MAP_ORIGIN_EAST + (x - ORIGIN_X) / CONTINENT_SCALE;
export const chartNorth = (z) => MAP_ORIGIN_NORTH + (ORIGIN_Z - z) / CONTINENT_SCALE;

// Y points north and -Z points east on the continent's tangent plane.
export function toSphere(east, north) {
  const range = Math.hypot(east, north);
  const arc = range * CONTINENT_SCALE / RADIUS;
  const s = range ? Math.sin(arc) / range : CONTINENT_SCALE / RADIUS;
  return [Math.cos(arc), north * s, -east * s];
}

export function toContinent(x, y, z) {
  const tangential = Math.hypot(y, z);
  if (!tangential) return [x < 0 ? CIRCUMFERENCE / (2 * CONTINENT_SCALE) : 0, 0];
  const scale = RADIUS * Math.atan2(tangential, x) / (tangential * CONTINENT_SCALE);
  return [-z * scale, y * scale];
}

export function surfacePoint(out, face, u, v) {
  const [normal, right, up] = FACES[face];
  const a = Math.tan((u * 2 - 1) * Math.PI / 4);
  const b = Math.tan((v * 2 - 1) * Math.PI / 4);
  const scale = 1 / Math.hypot(1, a, b);
  for (let i = 0; i < 3; i++) out[i] = (normal[i] + a * right[i] + b * up[i]) * scale;
  return out;
}

export function tileAddress(point, level = TILE_LEVEL) {
  let face = 0;
  for (let i = 1; i < FACES.length; i++)
    if (dot(point, FACES[i][0]) > dot(point, FACES[face][0])) face = i;
  const [normal, right, up] = FACES[face];
  const axis = dot(point, normal);
  const count = 2 ** level;
  const index = (d) => Math.min(count - 1, Math.max(0, Math.floor((0.5 + 2 * Math.atan2(d, axis) / Math.PI) * count)));
  return { face, level, x: index(dot(point, right)), y: index(dot(point, up)) };
}

export const places = [
  { id: "shrek", name: "史莱克城", detail: "史莱克学院 · 唐门", east: 13_500, north: 2250 },
  { id: "xingluo", name: "星罗城", detail: "星罗帝国", east: 18_000, north: -8000 },
  { id: "tiandou", name: "天斗城", detail: "天魂帝国 · 唐门旧址", east: 2000, north: 14_000 },
  { id: "lingdou", name: "灵斗城", detail: "斗灵帝国", east: 33_000, north: 13_000 },
  { id: "mingdu", name: "明都", detail: "日月帝国 · 日月皇家魂导师学院", east: -27_000, north: -5000 },
  { id: "forest", name: "星斗大森林", detail: "史莱克城东南", east: 24_000, north: 1000 },
  { id: "dragon", name: "龙城", detail: "地龙门 · 天龙门", east: 15_000, north: 22_800 },
  { id: "haotian", name: "昊天堡", detail: "昊天宗", east: 4500, north: 16_850 },
  { id: "white-tiger", name: "白虎公爵府", detail: "星罗城西北", east: 16_232, north: -6232 },
  { id: "oak", name: "奥克城", detail: "日月帝国北境", east: -32_000, north: 9500 },
  { id: "dongyang", name: "东阳城", detail: "奥克城以东 · 东阳港", east: -24_250, north: 11_575 },
  { id: "far-north", name: "极北之地", detail: "南缘 · 雪原驿道", east: 6250, north: 32_600 },
];
