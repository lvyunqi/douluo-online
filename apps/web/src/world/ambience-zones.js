import { smoothstep } from "../reference/majo-world/core/util.js";
import { CITY } from "../reference/majo-world/data/journey-map.js";
import { riverDist } from "../reference/majo-world/world/ground.js";
import { TRIAL_LAKE, trialShoreDistance } from "../reference/majo-world/world/trial-lake.js";
import { haotianCascade } from "./planet/cascade-layout.js";
import { districts } from "./planet/district-layout.js";
import { destinations } from "./planet/ground-chart.js";
import {
  seaGodIsland, seaGodLake, shrekBounds, shrekIslandDistance, shrekLakeDistance,
} from "./planet/shrek-layout.js";
import { shrekProcessionEdge } from "./planet/shrek-plaza-layout.js";
import { starDouWaterDistance } from "./planet/star-dou-hydrology.js";
import { starDouForestWeight } from "./planet/star-dou-vegetation.js";
import { desertWeight, forestWeight } from "./planet/biome.js";

const eastGateWoods = { x: 2077, z: -20 };
const meadow = destinations.get("meadow");
const farNorth = destinations.get("far-north");
const harbor = destinations.get("dongyang-harbor");
const outlyingTowns = [...districts, destinations.get("dongyang")];
const { west, east, north, south } = shrekBounds;

function acrossBlock(x, z, x0, x1, z0, z1, feather) {
  return smoothstep(feather, 0, Math.max(x0 - x, x - x1, z0 - z, z - z1));
}

function around(x, z, center, near, far) {
  const dx = x - center.x, dz = z - center.z;
  return smoothstep(far * far, near * near, dx * dx + dz * dz);
}

function seaGodShore(x, z) {
  const dx = Math.abs(x - seaGodLake.x), dz = Math.abs(z - seaGodLake.z);
  if (dx >= seaGodLake.rx * 1.5 || dz >= seaGodLake.rz * 1.5) return 0;
  const island = dx < seaGodIsland.rx * 1.4 && dz < seaGodIsland.rz * 1.4
    ? smoothstep(0.50, 1.04, shrekIslandDistance(x, z)) : 1;
  return smoothstep(1.31, 1.02, shrekLakeDistance(x, z)) * island;
}

function westWindShore(x, z) {
  // The game uses the flooded version of the basin for West Wind Lake.
  const dx = Math.abs(x - TRIAL_LAKE.x), dz = Math.abs(z - TRIAL_LAKE.z);
  if (dx >= TRIAL_LAKE.rx * 1.6 || dz >= TRIAL_LAKE.rz * 1.6) return 0;
  return 0.85 * smoothstep(1.34, 0.98, trialShoreDistance(x, z));
}

// height is clearance above the local surface, so mountaintop paths still have ground ambience.
export function ambienceMix(x, z, height, night, out) {
  const audible = smoothstep(82, 12, height);
  if (!audible) {
    out.forest = out.shore = out.market = out.night = 0;
    out.wind = 0.95;
    return;
  }

  const shrek = acrossBlock(x, z, west + 15, east - 15, north + 15, south - 15, 60);
  let town = around(x, z, CITY, 105, 220);
  for (const place of outlyingTowns) town = Math.max(town, around(x, z, place, 36, 108));
  const market = Math.max(
    acrossBlock(x, z, 919, 1207, 386, 501, 38),
    acrossBlock(x, z, 1230, 1410, 233, 292, 27),
    acrossBlock(x, z, 1725, 1905, 233, 292, 27),
  );
  const procession = smoothstep(34, 0, shrekProcessionEdge(x, z));
  const lake = seaGodShore(x, z);
  const island = (1 - lake) * around(x, z, seaGodIsland, 65, 111);
  const shore = Math.max(lake, westWindShore(x, z),
    0.75 * (1 - shrek) * smoothstep(31, 7, riverDist(x, z, 31)),
    0.70 * smoothstep(52, 5, starDouWaterDistance(x, z, 52)),
    around(x, z, haotianCascade, 24, 65),
    0.83 * around(x, z, harbor, 32, 108));

  const built = Math.max(shrek * (1 - island), town) * (1 - lake);
  const woods = Math.max(0.87 * forestWeight(x, z), starDouForestWeight(x, z), around(x, z, meadow, 108, 245),
    around(x, z, eastGateWoods, 80, 275), island);
  const day = 1 - smoothstep(0.14, 0.84, night);
  const snow = around(x, z, farNorth, 1400, 6000);
  const arid = desertWeight(x, z);
  const wilder = (1 - 0.77 * built) * (1 - 0.44 * shore) * (1 - 0.90 * snow) * (1 - 0.88 * arid);
  const shelter = Math.max(built, 0.85 * woods, 0.56 * shore);
  const groundWind = Math.max(0.25 + 0.40 * (1 - shelter), 0.79 * snow, 0.78 * arid);

  out.wind = audible * groundWind + (1 - audible) * 0.95;
  out.forest = audible * day * wilder * (0.18 + 0.82 * woods);
  out.night = audible * (1 - day) * wilder * (0.40 + 0.60 * woods);
  out.shore = audible * shore * (0.82 + 0.18 * day);
  out.market = audible * (0.08 + 0.92 * day) * (1 - lake) * (1 - island) *
    Math.max(0.20 * shrek, 0.53 * town, 0.38 * procession, market);
}
