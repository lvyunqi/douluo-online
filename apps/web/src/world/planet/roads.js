import roads from "./roads.json" with { type: "json" };
import { clamp, smoothstep } from "../../reference/majo-world/core/util.js";

const CELL = 192;
const SHOULDER = 28;
const bins = new Map();
const key = (x, z) => Math.floor(x / CELL) * 4096 + Math.floor(z / CELL);

for (const { points } of roads) for (let i = 1; i < points.length; i++) {
  const [x, z, y] = points[i - 1], [bx, bz, by] = points[i];
  const dx = bx - x, dz = bz - z;
  const section = { x, z, dx, dz, y: y / 10, rise: (by - y) / 10, inv: 1 / (dx * dx + dz * dz) };
  const left = Math.floor((Math.min(x, bx) - SHOULDER) / CELL);
  const right = Math.floor((Math.max(x, bx) + SHOULDER) / CELL);
  const top = Math.floor((Math.min(z, bz) - SHOULDER) / CELL);
  const bottom = Math.floor((Math.max(z, bz) + SHOULDER) / CELL);
  for (let col = left; col <= right; col++) for (let row = top; row <= bottom; row++) {
    const id = col * 4096 + row;
    const list = bins.get(id);
    if (list) list.push(section);
    else bins.set(id, [section]);
  }
}

function project(x, z, section) {
  return clamp(((x - section.x) * section.dx + (z - section.z) * section.dz) * section.inv, 0, 1);
}

export function trunkRoadDistance(x, z) {
  const sections = bins.get(key(x, z));
  if (!sections) return Infinity;
  let nearest = Infinity;
  for (const section of sections) {
    const t = project(x, z, section);
    const d2 = (x - section.x - t * section.dx) ** 2 + (z - section.z - t * section.dz) ** 2;
    nearest = Math.min(nearest, d2);
  }
  return Math.sqrt(nearest) / 1.7;
}

export function shapeRoadBed(x, z, height) {
  const sections = bins.get(key(x, z));
  if (!sections || height < 0) return height;
  let weightedHeight = 0, weight = 0, coverage = 0;
  for (const section of sections) {
    const t = project(x, z, section);
    const d2 = (x - section.x - t * section.dx) ** 2 + (z - section.z - t * section.dz) ** 2;
    if (d2 >= SHOULDER ** 2) continue;
    const blend = smoothstep(SHOULDER, 4, Math.sqrt(d2));
    const contribution = blend ** 4;
    weightedHeight += (section.y + t * section.rise) * contribution;
    weight += contribution;
    coverage = Math.max(coverage, blend);
  }
  return weight ? height + (weightedHeight / weight - height) * coverage : height;
}

export { roads };
