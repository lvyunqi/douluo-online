import { createPolylineField } from "../polyline-field.js";
import { EXPLORATION_SITES } from "./exploration-sites.js";
import { farmMaskMargin, villagePlots } from "./exploration-farm-layout.js";

const cellSize = 192;
const cell = (n) => Math.floor(n / cellSize);
const key = (i, j) => i * 8192 + j;
const cells = new Map();
const farmCells = new Map();
export const explorationFarmBounds = [];
const paths = [];
export const isSettlement = ({ kind }) => kind === "town" || kind === "village" || kind === "harbor";

export function explorationYaw(site) {
  return site.yaw ?? (site.roadX === undefined ? 0 : Math.atan2(site.roadX - site.x, site.roadZ - site.z));
}

export function sitePoint(site, x, z, yaw = explorationYaw(site)) {
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  return [site.x + x * cos + z * sin, site.z - x * sin + z * cos];
}

for (const site of EXPLORATION_SITES) {
  const { x, z, radius, kind, roadX, roadZ } = site;
  for (let i = cell(x - radius); i <= cell(x + radius); i++) {
    for (let j = cell(z - radius); j <= cell(z + radius); j++) {
      const id = key(i, j);
      if (cells.has(id)) cells.get(id).push(site);
      else cells.set(id, [site]);
    }
  }
  const yaw = explorationYaw(site);
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  for (const [px, pz, width, depth] of villagePlots(site)) {
    const [x, z] = sitePoint(site, px, pz, yaw);
    const hw = width / 2 + farmMaskMargin, hd = depth / 2 + farmMaskMargin;
    const rx = Math.abs(hw * cos) + Math.abs(hd * sin);
    const rz = Math.abs(hw * sin) + Math.abs(hd * cos);
    const plot = { x, z, cos, sin, hw, hd };
    explorationFarmBounds.push([x - rx, z - rz, x + rx, z + rz]);
    for (let i = cell(x - rx); i <= cell(x + rx); i++) {
      for (let j = cell(z - rz); j <= cell(z + rz); j++) {
        const id = key(i, j);
        const plots = farmCells.get(id);
        if (plots) plots.push(plot);
        else farmCells.set(id, [plot]);
      }
    }
  }
  if (!isSettlement(site)) continue;
  const street = [[x, z], sitePoint(site, 0, kind === "town" ? 40 : 32)];
  if (roadX !== undefined) street.push([roadX, roadZ]);
  paths.push({ pts: street });
  const side = kind === "town" ? 44 : 25;
  paths.push({ pts: [sitePoint(site, -side, 0), [x, z], sitePoint(site, side, 0)] });
}

export const explorationPathDistance = createPolylineField(paths, 28);

export function explorationSiteAt(x, z) {
  const nearby = cells.get(key(cell(x), cell(z)));
  return nearby?.find((site) => (site.x - x) ** 2 + (site.z - z) ** 2 < site.radius ** 2);
}

// Positive only on/near actual crop beds. Does not affect route texture or terrain height.
export function explorationFarmMask(x, z) {
  let strength = 0;
  const plots = farmCells.get(key(cell(x), cell(z)));
  if (!plots) return strength;
  for (const plot of plots) {
    const dx = x - plot.x, dz = z - plot.z;
    const margin = Math.min(plot.hw - Math.abs(dx * plot.cos - dz * plot.sin),
      plot.hd - Math.abs(dx * plot.sin + dz * plot.cos));
    strength = Math.max(strength, Math.min(1, margin / farmMaskMargin));
  }
  return strength;
}
