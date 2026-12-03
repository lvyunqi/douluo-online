import { smoothstep } from "../../reference/majo-world/core/util.js";
import { destinations } from "./ground-chart.js";
import { starDouCreekView, starDouLake, starDouLakeView } from "./star-dou-hydrology.js";

const forest = destinations.get("forest");
const forestX = (forest.x + starDouLake.x) / 2;
const forestZ = (forest.z + starDouLake.z) / 2;
export const starDouUnderstoryRadius = 1270;

export function starDouForestDistance(x, z) {
  return Math.hypot((x - forestX) * 0.9, z - forestZ);
}

export function starDouForestWeight(x, z) {
  return 1 - smoothstep(530, 1660, starDouForestDistance(x, z));
}

export function starDouWaterVista(x, z) {
  return x > starDouLakeView.x - 42 && x < starDouLakeView.x + 26 && Math.abs(z - starDouLakeView.z) < 19 ||
    x > starDouCreekView.x - 22 && x < starDouCreekView.x + 19 && Math.abs(z - starDouCreekView.z) < 9;
}
