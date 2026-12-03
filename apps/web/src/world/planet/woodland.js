import { Color, Object3D } from "three";
import { fbm, hash2, smoothstep } from "../../reference/majo-world/core/util.js";
import { Batch, buildFarParts, buildModelParts } from "../../reference/majo-world/world/flora/batches.js";
import { SPECIES } from "../../reference/majo-world/world/flora/species.js";
import { ATLAS_HALF } from "../../reference/majo-world/data/atlas.js";
import { destinations } from "./ground-chart.js";
import { explorationFarmMask, explorationSiteAt } from "./exploration-paths.js";
import { chartNorth } from "./coordinates.js";
import { alpineWeight, desertWeight, forestWeight, snowLine } from "./biome.js";
import { cascadeArrival } from "./cascade-layout.js";
import { createWoodlandFloor } from "./woodland-floor.js";
import { starDouWaterDistance } from "./star-dou-hydrology.js";
import { buildStarDouTree, starDouTrunkRadius } from "./star-dou-tree.js";
import { starDouForestWeight, starDouWaterVista } from "./star-dou-vegetation.js";

const PITCH = 13;
const WOODLAND_EDGE = ATLAS_HALF + 14;
const MAX_TRUNK_OR_ROCK_RADIUS = 2;
const MAX_GRADE = Math.tan(0.53);
const towns = [...destinations.values()].filter((place) => place.route && !place.atlasId && !["forest", "meadow", "far-north"].includes(place.id));
const tallTree = 8;
const grove = [
  ["broad2", 0x87aa54], ["broad4", 0x6f9b55], ["birch", 0xa6b96a],
  ["pine2", 0x659372], ["willow2", 0x80a657], ["fern1", 0x779d54],
  ["pineSnow", 0x748f85], ["snowRock2", 0x9ba6ac], ["star-dou-tree", 0xffffff],
];
const canopyTree = { kind: "tree", flex: 0.016, trunkR: starDouTrunkRadius };
const definition = (index) => index === tallTree ? canopyTree : SPECIES[grove[index][0]];
const one = [1, 1, 1];

export function createWoodland(G) {
  const mobile = G.quality.mobile;
  const floor = createWoodlandFloor(G);
  let cx = Infinity, cy = Infinity, cz = Infinity, active = false;
  let trees = 0, plants = 0, rocks = 0;
  let rainforestTrees = 0, tallestTree = 0, horizon;
  const models = Array(grove.length).fill(undefined);
  const batches = Array(grove.length).fill(undefined);
  const pose = new Object3D();
  const points = [];
  const reach = mobile ? 126 : 190;
  const capacity = mobile ? 384 : 720;
  const nearLimit = mobile ? 248 : 448;
  const horizonLimit = mobile ? 190 : 265;
  const horizonTint = new Color(0x54804f).toArray();
  const cells = new Map();

  const { baseHeightAt } = G.world;
  function sample(i, j) {
    const key = i * 65536 + j;
    if (cells.has(key)) return cells.get(key);
    const seed = hash2(i, j);
    const x = (i + 0.15 + 0.7 * seed) * PITCH;
    const z = (j + 0.15 + 0.7 * hash2(j + 44, i)) * PITCH;
    let point = null;
    const extra = starDouForestWeight(x, z);
    const arid = desertWeight(x, z);
    const belt = forestWeight(x, z);
    const patch = smoothstep(-0.27, 0.48, fbm(x / 160, z / 160, 3));
    const density = (0.07 + 0.48 * patch + 0.71 * extra + belt * (0.22 + 0.33 * patch))
      * (1 - smoothstep(0.10, 0.70, arid));
    const inTown = towns.some((place) => Math.abs(x - place.x) < 72 && Math.abs(z - place.z) < 72);
    // Keep the waterfall lookout and its foreground camera clear of hanging crowns.
    const fallsLookout = (x - cascadeArrival.x) ** 2 + (z - cascadeArrival.z) ** 2 < 13 ** 2;
    if (Math.max(Math.abs(x), Math.abs(z)) > WOODLAND_EDGE && seed < density &&
        !inTown && !fallsLookout && !explorationSiteAt(x, z) && !explorationFarmMask(x, z) &&
        G.world.roadDist(x, z) > (extra > 0 ? 6 : 5) && G.world.riverDist(x, z, 12) > 8 &&
        (!extra || (!starDouWaterVista(x, z) && starDouWaterDistance(x, z, 8) >= 4))) {
      // Placement must match across clients even when local terrain has been deformed.
      const y = baseHeightAt(x, z);
      const north = chartNorth(z);
      const alpine = alpineWeight(y, north);
      const polar = smoothstep(26_000, 31_000, north);
      const treeLine = snowLine(north) - 45 - 65 * seed + 129 * polar;
      const roll = hash2(i + 123, j - 58);
      const frozenRock = polar * alpine > 0.45 && roll > 0.70;
      if (y > 4 && (frozenRock || y < treeLine) &&
          Math.hypot(baseHeightAt(x + 0.7, z) - baseHeightAt(x - 0.7, z),
            baseHeightAt(x, z + 0.7) - baseHeightAt(x, z - 0.7)) < 1.4 * MAX_GRADE) {
        const rainforest = extra > 0.2 && hash2(i + 19, j + 35) < extra;
        const conifer = belt * Math.max(smoothstep(580, 790, y) * 0.57,
          smoothstep(4900, 10_800, north) * smoothstep(25_000, 47_000, -x) * 0.43);
        const species = rainforest ? (roll < 0.43 ? tallTree : roll < 0.68 ? 0 : roll < 0.96 ? 1 : 4)
          : frozenRock ? 7 : roll < Math.max(alpine * 0.84, conifer) ? (polar > 0.5 && alpine > 0.25 ? 6 : 3) : roll > 0.85 ? 5 :
          roll < 0.27 ? 0 : roll < 0.49 ? 1 : roll < 0.72 ? 2 : 4;
        const size = species === tallTree ? 0.87 + 0.53 * seed : rainforest ? 1.38 + 0.61 * seed :
          frozenRock ? 0.42 + 0.5 * seed : species === 5 ? 1.3 + seed :
          (0.84 + 0.82 * roll + belt * 0.21) * (1 - 0.32 * alpine);
        point = { x, z, y, size, seed, species, rainforest, belt, yaw: (rainforest ? hash2(j + 78, i) : roll) * Math.PI * 2 };
      }
    }
    if (cells.size >= 4096) cells.delete(cells.keys().next().value);
    cells.set(key, point);
    return point;
  }

  function modelAt(index) {
    if (models[index] === undefined) {
      const [key] = grove[index];
      models[index] = index === tallTree ? buildStarDouTree(mobile) : G.flora.species.find((entry) => entry.key === key)?.model ??
        buildModelParts(G, { ...SPECIES[key], key });
    }
    return models[index];
  }

  function batchAt(index) {
    if (batches[index] !== undefined) return batches[index];
    const [key, tint] = grove[index];
    const def = definition(index);
    const model = modelAt(index);
    if (!model) {
      batches[index] = null;
      return null;
    }
    const batch = new Batch(G, model, capacity, capacity, {
      name: `woodland-${key}`, flex: def.flex, castShadow: def.kind === "tree",
    });
    batch.tint = new Color(tint).toArray();
    batch.kind = def.kind;
    batches[index] = batch;
    return batch;
  }

  function drawHorizonTree(p) {
    if (horizon?.count >= horizonLimit) return;
    const model = modelAt(p.species);
    if (!model) return;
    horizon ??= new Batch(G, buildFarParts("blob"), horizonLimit, horizonLimit, { name: "star-dou-far-canopy", flex: 0.016 });
    const height = model.height * p.size / 4.2;
    const width = Math.max(model.box.max.x - model.box.min.x, model.box.max.z - model.box.min.z) * 0.49;
    pose.position.set(p.x, p.y + height * 3.2, p.z);
    pose.rotation.y = p.yaw;
    pose.scale.set((model.crown?.rx ?? width) * p.size, height, (model.crown?.rz ?? width) * p.size);
    pose.updateMatrix();
    horizon.set(horizon.count, pose.matrix, horizonTint, one, [0, 0, p.seed, 1]);
    horizon.addRange(horizon.count, 1, false);
  }

  return {
    update(camera) {
      floor.update(camera);
      const { x, y, z } = camera.position;
      const i = Math.floor(x / PITCH), j = Math.floor(z / PITCH), level = Math.floor(y / 60);
      if (i === cx && j === cz && level === cy) return;
      cx = i;
      cy = level;
      cz = j;
      const nearby = Math.max(Math.abs(x), Math.abs(z)) > ATLAS_HALF - reach;
      if (!nearby && !active) return;
      for (const batch of batches) batch?.begin();
      horizon?.begin();
      points.length = 0;
      trees = plants = rocks = 0;
      rainforestTrees = tallestTree = 0;
      // Shorten the fade on dense sections. The nearest trees keep the same
      // placement on both quality profiles and in collision sampling.
      const cover = smoothstep(0.28, 0.86, starDouForestWeight(x, z));
      const belt = forestWeight(x, z);
      const drawReach = reach - (mobile ? 26 : 18) * Math.max(cover, belt * 0.59);
      const cutoff = drawReach + PITCH * (2 - cover);
      // Cheap crowns on the opposite shore keep the lake enclosed on mobile.
      const horizonReach = cover > 0.95 ? (mobile ? 211 : 264) : belt > 0.45 ? (mobile ? 225 : 315) : 0;
      const horizonStart = drawReach - 30;
      const scanReach = Math.max(cutoff, horizonReach);
      const dim = Math.ceil(scanReach / PITCH);
      if (nearby && Math.abs(y - baseHeightAt(x, z)) < scanReach + 90) {
        for (let a = i - dim; a <= i + dim; a++) for (let b = j - dim; b <= j + dim; b++) {
          const point = sample(a, b);
          if (!point) continue;
          point.distance = (point.x - x) ** 2 + (point.z - z) ** 2;
          if (point.distance <= scanReach ** 2) points.push(point);
        }
        points.sort((a, b) => a.distance - b.distance);
        for (const p of points) {
          if (horizonReach && (p.rainforest || p.belt > 0.42) && definition(p.species).kind === "tree" &&
              p.seed < 0.53 && p.distance >= horizonStart ** 2)
            drawHorizonTree(p);
          if (p.distance > cutoff ** 2 || trees + plants + rocks >= nearLimit) continue;
          const batch = batchAt(p.species);
          if (!batch || batch.count >= batch.cap) continue;
          pose.position.set(p.x, p.y - 0.05, p.z);
          pose.rotation.y = p.yaw;
          pose.scale.setScalar(p.size);
          pose.updateMatrix();
          batch.set(batch.count, pose.matrix, batch.tint, one, [0, 0, p.seed, 1]);
          const tree = batch.kind === "tree";
          batch.addRange(batch.count, 1, tree && p.distance < (mobile ? 44 : 70) ** 2);
          if (tree) {
            trees++;
            if (p.rainforest) {
              rainforestTrees++;
              tallestTree = Math.max(tallestTree, batch.model.height * p.size);
            }
          }
          else if (batch.kind === "rock") rocks++;
          else plants++;
        }
      }
      for (const batch of batches) if (batch) {
        batch.setFade(drawReach - 33, drawReach, 1);
        batch.end();
      }
      if (horizon) {
        // The far model's origin sits in the canopy, well above the trunk origin.
        horizon.setFade(horizonStart, drawReach, -2);
        horizon.end();
      }
      active = nearby;
    },
    fernsNear(x, z, radius) {
      const ferns = [];
      if (Math.max(Math.abs(x), Math.abs(z)) + radius <= WOODLAND_EDGE) return ferns;
      for (let i = Math.floor((x - radius) / PITCH); i <= Math.floor((x + radius) / PITCH); i++) {
        for (let j = Math.floor((z - radius) / PITCH); j <= Math.floor((z + radius) / PITCH); j++) {
          const point = sample(i, j);
          if (point?.species === 5 && (point.x - x) ** 2 + (point.z - z) ** 2 <= radius ** 2 && modelAt(5)) {
            ferns.push({ x: point.x, z: point.z, key: grove[5][0], flowering: false });
          }
        }
      }
      return ferns;
    },
    canopiesNear({ x, z }, radius) {
      const trees = [];
      if (Math.max(Math.abs(x), Math.abs(z)) + radius <= WOODLAND_EDGE) return trees;
      for (let i = Math.floor((x - radius) / PITCH); i <= Math.floor((x + radius) / PITCH); i++) {
        for (let j = Math.floor((z - radius) / PITCH); j <= Math.floor((z + radius) / PITCH); j++) {
          const point = sample(i, j);
          if (!point || point.species === 3 || point.species > 4 ||
              (point.x - x) ** 2 + (point.z - z) ** 2 > radius ** 2) continue;
          const crown = modelAt(point.species)?.crown;
          if (!crown) continue;
          trees.push({ key: grove[point.species][0], pos: point, crownY: crown.cy * point.size,
            crownRY: crown.ry * point.size, radius: Math.max(crown.rx, crown.rz) * point.size });
        }
      }
      return trees;
    },
    resolveCollisions(position, radius, height) {
      const reach = radius + MAX_TRUNK_OR_ROCK_RADIUS;
      if (Math.max(Math.abs(position.x), Math.abs(position.z)) + reach <= WOODLAND_EDGE) return false;
      const i0 = Math.floor((position.x - reach) / PITCH), i1 = Math.floor((position.x + reach) / PITCH);
      const j0 = Math.floor((position.z - reach) / PITCH), j1 = Math.floor((position.z + reach) / PITCH);
      let hit = false;
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const point = sample(i, j);
        if (!point || position.y + height <= point.y - 1) continue;
        const dx = position.x - point.x, dz = position.z - point.z;
        const distanceSquared = dx * dx + dz * dz;
        if (distanceSquared >= reach * reach) continue;
        const { kind, trunkR } = definition(point.species);
        if (kind !== "tree" && kind !== "rock") continue;
        const model = modelAt(point.species);
        if (!model || position.y >= point.y - 0.05 + model.height * point.size) continue;
        const footprint = kind === "tree" ? trunkR :
          Math.min(model.box.max.x - model.box.min.x, model.box.max.z - model.box.min.z) * 0.4;
        const clearance = radius + footprint * point.size;
        if (distanceSquared >= clearance * clearance) continue;
        const distance = Math.sqrt(distanceSquared);
        position.x = point.x + (distance > 1e-5 ? dx * clearance / distance : clearance);
        position.z = point.z + (distance > 1e-5 ? dz * clearance / distance : 0);
        hit = true;
      }
      return hit;
    },
    stats: () => ({
      trees, plants, rocks, rainforestTrees, distantTrees: horizon?.count ?? 0,
      tallestTree: Math.round(tallestTree * 10) / 10,
      cachedCells: cells.size, floor: floor.stats(),
    }),
  };
}
