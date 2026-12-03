import { chartEast, chartNorth } from "./coordinates.js";
import { desertDunes } from "./biome.js";

const regions = [
  ["sunsea-dunes", "赤砂海", "日月西部 · 风蚀沙丘", desertDunes.x, desertDunes.z, 0.09, 38, 0.32],
  ["tianhun-woodlands", "天魂松岚林", "天魂北部 · 山地针阔混交林", -48140, -31020, 0.70, 12, 0.25],
  ["lingdou-woodlands", "灵斗苍岭", "斗灵南部 · 连片阔叶林", 74210, -26400, 1.72, 12, 0.23],
  ["xingluo-woodlands", "星罗南林", "星罗南部 · 丘陵阔叶林", 26450, 28350, -0.75, 14, 0.26],
];

export const biomePlaces = regions.map(([id, name, detail, x, z, yaw, distance, pitch]) => ({
  id, name, detail, x, z, east: chartEast(x), north: chartNorth(z), yaw, distance, pitch,
  kind: "biome", region: "森林与沙海",
}));
