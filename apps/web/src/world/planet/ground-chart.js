import { fbm, lerp, noise2, smoothstep } from "../../reference/majo-world/core/util.js";
import { continentalHeight } from "./continent.js";
import { chartEast, chartNorth, chartPosition, MAP_ORIGIN_EAST, MAP_ORIGIN_NORTH,
  ORIGIN_X, ORIGIN_Z, places, tileAddress, toSphere } from "./coordinates.js";
import { harbor, harborGround } from "./harbor-layout.js";
import { cascadeArrival, cascadeRelief } from "./cascade-layout.js";
import { shrekTrainingGround } from "./shrek-training-layout.js";

export { chartPosition, ORIGIN_X, ORIGIN_Z };
export const AUTHORED_CORE = 2370;
export const GATE_ROAD_START = 2280;
export const [GATE_ROAD_JOIN] = chartPosition(15_256, MAP_ORIGIN_NORTH);
const GATE_ROAD_END = GATE_ROAD_JOIN + 180;
// Route indices are part of the guest protocol. Append new destinations.
const routes = ["shrek", "forest", "tiandou", "lingdou", "xingluo", "mingdu", "meadow",
  "dragon", "haotian", "white-tiger", "oak", "dongyang", "dongyang-harbor", "haotian-falls", "far-north", "shrek-wolf-trial"];

export function chartLocation(x, z) {
  const east = chartEast(x), north = chartNorth(z);
  return { east, north, tile: tileAddress(toSphere(east, north)) };
}

export const destinations = new Map(
  routes.map((id, route) => {
    if (id === "meadow") {
      const x = 1910, z = -175;
      return [id, { id, name: "猎魂草场", detail: "地形实验场", x, z, route, ...chartLocation(x, z) }];
    }
    if (id === "shrek-wolf-trial") {
      const { x, z } = shrekTrainingGround;
      return [id, { id, atlasId: "shrek", name: "疾风狼演武", detail: "史莱克露天训练场 · 主擂台",
        x: x + 17, z, route, ...chartLocation(x + 17, z) }];
    }
    if (id === "haotian-falls") {
      const { x, z } = cascadeArrival;
      return [id, { id, atlasId: "haotian", name: "昊天飞瀑", detail: "昊天堡南麓", x, z, route, ...chartLocation(x, z) }];
    }
    const dock = id === "dongyang-harbor";
    const place = places.find((entry) => entry.id === (dock ? "dongyang" : id));
    if (dock) {
      const [centerX, centerZ] = chartPosition(place.east, place.north);
      const x = centerX + harbor.arrival, z = centerZ + harbor.z;
      return [id, { id, atlasId: "dongyang", name: "东阳港", detail: "东阳城 · 海港", x, z, route, ...chartLocation(x, z) }];
    }
    const east = route === 0 ? MAP_ORIGIN_EAST : place.east;
    const north = route === 0 ? MAP_ORIGIN_NORTH : place.north;
    const [x, z] = chartPosition(east, north);
    return [id, { ...place, east, north, x, z, route }];
  }),
);
const port = destinations.get("dongyang");
let portPlateau;

function groundRelief(base, x, z) {
  return base < 0 ? base * (1 - 0.56 * smoothstep(-24, -150, base))
    : base + smoothstep(-30, 35, base) * (27 * fbm(x / 540, z / 540, 4) + 2 * noise2(x / 28, z / 28));
}

// Pull the outer terrain into the chart using the same coastline and relief as
// the atlas. A short causeway continues east from the hand-authored map.
export function outerGround(x, z) {
  const east = chartEast(x), north = chartNorth(z);
  const base = continentalHeight(east, north);
  let h = groundRelief(base, x, z);
  if (base >= 0) for (const place of destinations.values()) {
    if (!place.route || place.atlasId) continue;
    const dx = x - place.x, dz = z - place.z;
    if (Math.abs(dx) > 240 || Math.abs(dz) > 240) continue;
    let flat = smoothstep(240, 60, Math.hypot(dx, dz));
    if (place === port) flat *= smoothstep(0, 24, base);
    const plateau = continentalHeight(place.east, place.north);
    h = lerp(h, Math.max(6, plateau), flat * (place.id === "forest" ? 0.72 : 1));
  }
  const dx = x - port.x, dz = z - port.z;
  if (dx > 36 && dx < harbor.channelEnd && Math.abs(dz - harbor.z) < 110) {
    portPlateau ??= Math.max(6, continentalHeight(port.east, port.north));
    h = harborGround(dx, dz, h, portPlateau);
  }
  return cascadeRelief(x, z, h, legacyRelief);
}

const legacyRelief = (east, north, x, z) => groundRelief(continentalHeight(east, north), x, z);

export function extensionWeight(x, z) {
  return smoothstep(AUTHORED_CORE, 3510, Math.max(Math.abs(x), Math.abs(z)));
}

export function causeway(x, z) {
  if (x <= GATE_ROAD_START || x >= GATE_ROAD_END) return 0;
  const shoulder = smoothstep(GATE_ROAD_START, 2380, x) * smoothstep(GATE_ROAD_END, GATE_ROAD_JOIN, x);
  const reach = lerp(38, 500, smoothstep(AUTHORED_CORE, 2900, x));
  return shoulder * smoothstep(reach, 9, Math.abs(z - ORIGIN_Z));
}

const joinHeight = outerGround(GATE_ROAD_JOIN, ORIGIN_Z);
export const causewayHeight = (x) => lerp(17, joinHeight, smoothstep(AUTHORED_CORE, GATE_ROAD_JOIN, x));

export function causewayDistance(x, z) {
  return x > GATE_ROAD_START && x < GATE_ROAD_END ? Math.abs(z - ORIGIN_Z) : Infinity;
}
