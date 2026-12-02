import { Color, Object3D } from "three";
import { fbm, hash2, smoothstep } from "../../reference/majo-world/core/util.js";
import { Batch, buildModelParts } from "../../reference/majo-world/world/flora/batches.js";
import { SPECIES } from "../../reference/majo-world/world/flora/species.js";
import { ATLAS_HALF } from "../../reference/majo-world/data/atlas.js";
import { destinations } from "./ground-chart.js";
import { chartNorth } from "./coordinates.js";
import { alpineWeight, snowLine } from "./biome.js";

const PITCH = 13;
const WOODLAND_EDGE = ATLAS_HALF + 14;
const MAX_TRUNK_OR_ROCK_RADIUS = 2;
const MAX_GRADE = Math.tan(0.53);
const forest = destinations.get("forest");
const towns = [...destinations.values()].filter((place) => place.route && !place.atlasId && !["forest", "meadow", "far-north"].includes(place.id));
const grove = [
  ["broad2", 0x87aa54], ["broad4", 0x6f9b55], ["birch", 0xa6b96a],
  ["pine2", 0x659372], ["willow2", 0x80a657], ["fern1", 0x779d54],
  ["pineSnow", 0x748f85], ["snowRock2", 0x9ba6ac],
];
const one = [1, 1, 1];

export function createWoodland(G) {
  const mobile = G.quality.mobile;
  let cx = Infinity, cz = Infinity, active = false;
  let trees = 0, plants = 0, rocks = 0;
  const models = Array(grove.length).fill(undefined);
  const batches = Array(grove.length).fill(undefined);
  const pose = new Object3D();
  const points = [];
  const reach = mobile ? 126 : 190;
  const capacity = mobile ? 384 : 720;
  const dim = Math.ceil(reach / PITCH);
  const cells = new Map();

  const { baseHeightAt } = G.world;
  function sample(i, j) {
    const key = i * 65536 + j;
    if (cells.has(key)) return cells.get(key);
    const seed = hash2(i, j);
    const x = (i + 0.15 + 0.7 * seed) * PITCH;
    const z = (j + 0.15 + 0.7 * hash2(j + 44, i)) * PITCH;
    let point = null;
    const extra = 1 - smoothstep(180, 660, Math.hypot(x - forest.x, z - forest.z));
    const density = 0.07 + 0.48 * smoothstep(-0.27, 0.48, fbm(x / 160, z / 160, 3)) + 0.44 * extra;
    const inTown = towns.some((place) => Math.abs(x - place.x) < 72 && Math.abs(z - place.z) < 72);
    if (Math.max(Math.abs(x), Math.abs(z)) > WOODLAND_EDGE && seed < density &&
        !inTown && G.world.roadDist(x, z) > 5 && G.world.riverDist(x, z, 12) > 8) {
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
        const species = frozenRock ? 7 : roll < alpine * 0.84 ? (polar > 0.5 ? 6 : 3) : roll > 0.85 ? 5 :
          roll < 0.27 ? 0 : roll < 0.49 ? 1 : roll < 0.72 ? 2 : 4;
        const size = frozenRock ? 0.42 + 0.5 * seed : species === 5 ? 1.3 + seed :
          (0.84 + 0.82 * roll + 0.62 * extra) * (1 - 0.32 * alpine);
        point = { x, z, y, size, seed, species, yaw: roll * Math.PI * 2 };
      }
    }
    if (cells.size >= 4096) cells.delete(cells.keys().next().value);
    cells.set(key, point);
    return point;
  }

  function modelAt(index) {
    if (models[index] === undefined) {
      const [key] = grove[index];
      models[index] = G.flora.species.find((entry) => entry.key === key)?.model ??
        buildModelParts(G, { ...SPECIES[key], key });
    }
    return models[index];
  }

  function batchAt(index) {
    if (batches[index] !== undefined) return batches[index];
    const [key, tint] = grove[index];
    const def = SPECIES[key];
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
    batch.setFade(reach - 33, reach, 1);
    batches[index] = batch;
    return batch;
  }

  return {
    update(camera) {
      const { x, z } = camera.position;
      const i = Math.floor(x / PITCH), j = Math.floor(z / PITCH);
      if (i === cx && j === cz) return;
      cx = i;
      cz = j;
      const nearby = Math.max(Math.abs(x), Math.abs(z)) > ATLAS_HALF - reach;
      if (!nearby && !active) return;
      for (const batch of batches) batch?.begin();
      points.length = 0;
      trees = plants = rocks = 0;
      if (nearby) {
        for (let a = i - dim; a <= i + dim; a++) for (let b = j - dim; b <= j + dim; b++) {
          const point = sample(a, b);
          if (!point) continue;
          point.distance = (point.x - x) ** 2 + (point.z - z) ** 2;
          if (point.distance <= (reach + PITCH * 2) ** 2) points.push(point);
        }
        points.sort((a, b) => a.distance - b.distance);
        for (const p of points) {
          const batch = batchAt(p.species);
          if (!batch || batch.count >= batch.cap) continue;
          pose.position.set(p.x, p.y - 0.05, p.z);
          pose.rotation.y = p.yaw;
          pose.scale.setScalar(p.size);
          pose.updateMatrix();
          batch.set(batch.count, pose.matrix, batch.tint, one, [0, 0, p.seed, 1]);
          const tree = batch.kind === "tree";
          batch.addRange(batch.count, 1, tree && p.distance < (mobile ? 44 : 70) ** 2);
          if (tree) trees++;
          else if (batch.kind === "rock") rocks++;
          else plants++;
        }
      }
      for (const batch of batches) batch?.end();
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
        const { kind, trunkR } = SPECIES[grove[point.species][0]];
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
    stats: () => ({ trees, plants, rocks, cachedCells: cells.size }),
  };
}
