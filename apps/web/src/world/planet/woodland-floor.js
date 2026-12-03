import { Color, Object3D } from "three";
import { hash2, noise2, smoothstep } from "../../reference/majo-world/core/util.js";
import { Batch, buildModelParts } from "../../reference/majo-world/world/flora/batches.js";
import { SPECIES } from "../../reference/majo-world/world/flora/species.js";
import { ATLAS_HALF } from "../../reference/majo-world/data/atlas.js";
import { alpineWeight, desertWeight, forestWeight } from "./biome.js";
import { chartNorth } from "./coordinates.js";
import { destinations } from "./ground-chart.js";
import { explorationFarmMask, explorationSiteAt } from "./exploration-paths.js";
import { starDouWaterDistance } from "./star-dou-hydrology.js";
import { starDouForestDistance, starDouUnderstoryRadius, starDouWaterVista } from "./star-dou-vegetation.js";

const pitch = 8;
const understoryPitch = 4.5;
const margin = pitch * 2;
const towns = [...destinations.values()].filter(({ route, id, atlasId }) =>
  route > 0 && !atlasId && !["forest", "meadow", "far-north"].includes(id));
const families = {
  forest: [
    ["fern1", 0x658856, 3.05], ["fern2", 0x88a764, 3.35], ["bushBerry", 0x609555, 2.70],
    ["bush3", 0x628a53, 3.08], ["fern2", 0x789956, 2.85], ["mushSmall1", 0xd5ad6a, 1.60],
  ],
  "forest-shore": [
    ["reed1", 0x799653, 1.75], ["fern1", 0x70954e, 2.25], ["fern2", 0x91ab67, 2.45],
  ],
  woodland: [
    ["fern1", 0x839954, 1.75], ["fern2", 0x819759, 2.25], ["bushBerry", 0x677f54, 1.7],
    ["bush3", 0x687d4d, 1.94], ["mushSmall1", 0xc29a6c, 1.2],
  ],
  meadow: [
    ["flower4", 0xceac65, 1.08], ["flower4", 0xb298cc, 1.08], ["gorse", 0x9ca75a, 0.86],
  ],
  shore: [
    ["reed1", 0x98a46b, 1.25], ["reed2", 0xb1ac6e, 1.31], ["gorse", 0x9ca75a, 0.72],
  ],
  alpine: [
    ["heather", 0xa685a5, 0.87], ["gorse", 0xb3aa6b, 0.66], ["heather", 0xbea692, 0.72],
  ],
  snow: [
    ["bushSnow", 0x8a9992, 0.85], ["snowRock2", 0x9ba6ac, 0.53], ["heather", 0x9d8b80, 0.81],
    ["snowRock2", 0xa6b1b7, 0.68], ["heather", 0xa99683, 0.93],
  ],
};
const neutral = [1, 1, 1];
const maxGrade = 0.62;

// One small patch per sampled cell at most. The fixed seed keeps the same patches
// on all quality settings and when the camera leaves and returns to a site.
export function sampleWoodlandFloor(world, i, j, understory = false) {
  const seed = hash2(i + 344, j - 121);
  const spacing = understory ? understoryPitch : pitch;
  const padding = understory ? 0.12 : 0.2;
  const jitter = 1 - 2 * padding;
  const x = (i + padding + jitter * seed) * spacing;
  const z = (j + padding + jitter * hash2(j + 179, i)) * spacing;
  if (understory !== (starDouForestDistance(x, z) < starDouUnderstoryRadius)) return null;
  if (Math.max(Math.abs(x), Math.abs(z)) <= ATLAS_HALF + margin ||
      towns.some((town) => Math.abs(town.x - x) < 79 && Math.abs(town.z - z) < 79) ||
      explorationSiteAt(x, z) || explorationFarmMask(x, z)) return null;
  const road = world.roadDist(x, z, 24);
  if (road < 2.8) return null;
  const arid = desertWeight(x, z);
  if (arid > 0.60) return null;
  const woodland = forestWeight(x, z);
  const patch = smoothstep(-0.38, 0.5, noise2(x / 37 + 13, z / 37 - 71));
  const wayside = smoothstep(24, 6, road);
  const density = understory ? 0.43 + 0.44 * patch + 0.11 * wayside :
    (0.14 + 0.37 * patch + 0.19 * wayside + 0.20 * woodland) * (1 - arid);
  if (seed > density) return null;
  const forestWater = understory ? starDouWaterDistance(x, z, 8) : 8;
  if (forestWater < 0.85) return null;
  const vista = understory && starDouWaterVista(x, z);
  const y = world.baseHeightAt(x, z);
  if (y <= world.seaLevel + 0.56 ||
      Math.hypot(world.baseHeightAt(x + 1, z) - y, world.baseHeightAt(x, z + 1) - y) > maxGrade) return null;
  const river = world.riverDist(x, z, 15);
  if (river < 4) return null;

  const north = chartNorth(z);
  const alpine = alpineWeight(y, north);
  const roll = hash2(i - 217, j + 408);
  const kind = understory ? (forestWater < 6 ? "forest-shore" : "forest")
    : north > 29_500 && roll < 0.64 + 0.36 * alpine ? "snow"
    : y < world.seaLevel + 17 || river < 12 ? "shore"
    : roll < alpine * 0.9 ? "alpine" : woodland > 0.55 ? "woodland" : "meadow";
  const pick = hash2(i + 87, j - 72);
  const family = families[kind];
  const [key, tint, scale] = family[Math.floor(pick * family.length)];
  return { x, y, z, kind, key, tint, seed, scale: scale * (0.74 + 0.43 * seed) * (vista ? 0.53 : 1), yaw: roll * Math.PI * 2 };
}

export function createWoodlandFloor(G) {
  const range = G.quality.mobile ? 49 : 76;
  const limit = G.quality.mobile ? 74 : 164;
  const cells = new Map();
  const batches = new Map();
  const colors = new Map();
  const pose = new Object3D();
  const effect = [0, 0, 0, 1];
  const points = [];
  let cx, cy, cz, lastGrid, visible = 0;
  let byKind = {};

  function pointAt(i, j, understory) {
    const key = (i * 65536 + j) * 2 + Number(understory);
    if (cells.has(key)) return cells.get(key);
    const point = sampleWoodlandFloor(G.world, i, j, understory);
    if (cells.size >= 3072) cells.delete(cells.keys().next().value);
    cells.set(key, point);
    return point;
  }

  function batchAt(key) {
    if (batches.has(key)) return batches.get(key);
    const def = SPECIES[key];
    const model = G.flora.species.find((entry) => entry.key === key)?.model ?? buildModelParts(G, { ...def, key });
    if (!model) {
      batches.set(key, null);
      return null;
    }
    const batch = new Batch(G, model, limit, limit, { name: `woodland-floor-${key}`, flex: def.flex, castShadow: false });
    batch.setFade(range - margin, range, 1);
    batches.set(key, batch);
    return batch;
  }

  function collect(x, y, z, spacing, understory) {
    const i = Math.floor(x / spacing), j = Math.floor(z / spacing);
    const radius = Math.ceil((range + margin) / spacing);
    for (let row = j - radius; row <= j + radius; row++) for (let col = i - radius; col <= i + radius; col++) {
      const point = pointAt(col, row, understory);
      if (!point) continue;
      point.distance = (point.x - x) ** 2 + (point.y - y) ** 2 + (point.z - z) ** 2;
      if (point.distance < (range + margin) ** 2) points.push(point);
    }
  }

  return {
    update(camera) {
      const { x, y, z } = camera.position;
      const forestDistance = starDouForestDistance(x, z);
      const forestNearby = forestDistance < starDouUnderstoryRadius + range + margin;
      const grid = forestNearby ? understoryPitch : pitch;
      const i = Math.floor(x / grid), j = Math.floor(z / grid), level = Math.floor(y / pitch);
      if (i === cx && j === cz && level === cy && grid === lastGrid) return;
      cx = i;
      cy = level;
      cz = j;
      lastGrid = grid;
      // The main atlas already fills this area. Far above the floor, skip its
      // fine detail altogether instead of building batches culled by the shader.
      const near = Math.max(Math.abs(x), Math.abs(z)) > ATLAS_HALF - range &&
        Math.abs(y - G.world.baseHeightAt(x, z)) < range + 37;
      if (!near && !visible) return;
      for (const batch of batches.values()) batch?.begin();
      visible = 0;
      byKind = {};
      points.length = 0;
      if (near) {
        if (forestDistance >= starDouUnderstoryRadius - range - margin) collect(x, y, z, pitch, false);
        if (forestNearby) collect(x, y, z, understoryPitch, true);
        points.sort((a, b) => a.distance - b.distance);
        for (const point of points) {
          if (visible === limit) break;
          const batch = batchAt(point.key);
          if (!batch) continue;
          if (!colors.has(point.tint)) colors.set(point.tint, new Color(point.tint).toArray());
          const tint = colors.get(point.tint);
          const rock = SPECIES[point.key].kind === "rock";
          pose.position.set(point.x, point.y - 0.05, point.z);
          pose.rotation.y = point.yaw;
          pose.scale.setScalar(point.scale);
          pose.updateMatrix();
          effect[2] = point.seed;
          batch.set(batch.count, pose.matrix, rock ? neutral : tint, rock ? tint : neutral, effect);
          batch.addRange(batch.count, 1, false);
          byKind[point.kind] = (byKind[point.kind] ?? 0) + 1;
          visible++;
        }
      }
      for (const batch of batches.values()) batch?.end();
    },
    stats() {
      let drawCalls = 0, triangles = 0;
      for (const batch of batches.values()) if (batch?.count) {
        drawCalls += batch.meshes.length;
        triangles += batch.count * batch.tris;
      }
      return { visible, byKind: { ...byKind }, drawCalls, triangles, cachedCells: cells.size };
    },
  };
}
