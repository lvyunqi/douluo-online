import { fbm, lerp, noise2, smoothstep } from "../../reference/majo-world/core/util.js";
import { continentalHeight } from "./continent.js";
import { places, tileAddress, toSphere } from "./coordinates.js";

export const ORIGIN_X = 2224;
export const ORIGIN_Z = 62;
const GATE_EAST = 14100;
const GATE_NORTH = 2250;
export const AUTHORED_CORE = 2370;
// Route indices are part of the guest protocol. Append new destinations.
const routes = ["shrek", "forest", "tiandou", "lingdou", "xingluo", "mingdu", "meadow",
  "dragon", "haotian", "white-tiger", "oak", "dongyang"];

export function chartPosition(east, north) {
  return [ORIGIN_X + east - GATE_EAST, ORIGIN_Z + GATE_NORTH - north];
}

export function chartLocation(x, z) {
  const east = GATE_EAST + x - ORIGIN_X;
  const north = GATE_NORTH + ORIGIN_Z - z;
  return { east, north, tile: tileAddress(toSphere(east, north)) };
}

export const destinations = new Map(
  routes.map((id, route) => {
    if (id === "meadow") {
      const x = 1910, z = -175;
      return [id, { id, name: "猎魂草场", detail: "地形实验场", x, z, route, ...chartLocation(x, z) }];
    }
    const place = places.find((entry) => entry.id === id);
    const east = route === 0 ? GATE_EAST : place.east;
    const north = route === 0 ? GATE_NORTH : place.north;
    const [x, z] = chartPosition(east, north);
    return [id, { ...place, east, north, x, z, route }];
  }),
);

// Pull the outer terrain into the chart using the same coastline and relief as
// the atlas. A short causeway continues east from the hand-authored map.
export function outerGround(x, z) {
  const east = GATE_EAST + x - ORIGIN_X;
  const north = GATE_NORTH + ORIGIN_Z - z;
  const base = continentalHeight(east, north);
  if (base < 0) return base * (1 - 0.56 * smoothstep(-24, -150, base));
  const coast = smoothstep(-30, 35, base);
  let h = base + coast * (27 * fbm(x / 540, z / 540, 4) + 2 * noise2(x / 28, z / 28));
  for (const place of destinations.values()) {
    if (!place.route) continue;
    const dx = x - place.x, dz = z - place.z;
    if (Math.abs(dx) > 240 || Math.abs(dz) > 240) continue;
    const flat = smoothstep(240, 60, Math.hypot(dx, dz));
    const plateau = continentalHeight(place.east, place.north);
    h = lerp(h, Math.max(6, plateau), flat * (place.id === "forest" ? 0.72 : 1));
  }
  return h;
}

export function extensionWeight(x, z) {
  return smoothstep(AUTHORED_CORE, 3510, Math.max(Math.abs(x), Math.abs(z)));
}

export function causeway(x, z) {
  if (x <= 2280 || x >= 3560) return 0;
  const shoulder = smoothstep(2280, 2380, x) * smoothstep(3560, 3300, x);
  return shoulder * smoothstep(38, 9, Math.abs(z - ORIGIN_Z));
}
