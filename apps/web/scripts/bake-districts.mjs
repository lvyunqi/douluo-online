import { readFile, writeFile } from "node:fs/promises";
import { ORIGIN_X, ORIGIN_Z } from "../src/world/planet/ground-chart.js";
import { districtWalls } from "../src/world/planet/district-layout.js";
import { explorationDestinations, explorationPlaces, isSettlement } from "../src/world/planet/exploration-map.js";
import { explorationWalls } from "../src/world/planet/exploration.js";
import { baseHeightAt } from "../src/reference/majo-world/world/ground.js";
import { GuestNavigation, WORLD_X, WORLD_Z } from "../src/world/guest-navigation.js";
import { biomePlaces } from "../src/world/planet/biome-places.js";

const root = new URL("../../../crates/east-gate/map/", import.meta.url);
const walls = districtWalls().concat(explorationWalls(baseHeightAt));
const footprints = Buffer.alloc(8 + walls.length * 16);
footprints.write("DLW1");
footprints.writeUInt32LE(walls.length, 4);
for (const [i, wall] of walls.entries()) {
  const at = 8 + i * 16;
  footprints.writeInt32LE(Math.round((wall.z - ORIGIN_Z) * 100), at);
  footprints.writeInt32LE(Math.round((ORIGIN_X - wall.x) * 100), at + 4);
  footprints.writeUInt16LE(Math.ceil(wall.halfX * 100), at + 8);
  footprints.writeUInt16LE(Math.ceil(wall.halfZ * 100), at + 10);
  footprints.writeFloatLE(wall.yaw + Math.PI / 2, at + 12);
}
const arrivals = Buffer.alloc(explorationDestinations.size * 8);
const navigation = new GuestNavigation([footprints.buffer]);
for (const { id, kind, route, x, z } of explorationDestinations.values()) {
  const nx = Math.round((z - ORIGIN_Z) * 100), nz = Math.round((ORIGIN_X - x) * 100);
  if (kind && isSettlement({ kind }) &&
      (!navigation.free(nx, nz) || nx < WORLD_X[0] || nx > WORLD_X[1] || nz < WORLD_Z[0] || nz > WORLD_Z[1]))
    throw new Error(`Blocked settlement arrival: ${id}`);
  arrivals.writeInt32LE(nx, route * 8);
  arrivals.writeInt32LE(nz, route * 8 + 4);
}
for (const site of explorationPlaces) {
  if (baseHeightAt(site.x, site.z) < 1) throw new Error(`Submerged exploration site: ${site.id}`);
}
for (const { id, x, z } of biomePlaces) {
  if (baseHeightAt(x, z) < 1 ||
      !navigation.free(Math.round((z - ORIGIN_Z) * 100), Math.round((ORIGIN_X - x) * 100)))
    throw new Error(`Blocked biome arrival: ${id}`);
}
for (const [file, bytes] of [["district-walls.bin", footprints], ["arrivals.bin", arrivals]]) {
  const target = new URL(file, root);
  if (process.argv.includes("--check")) {
    if (!(await readFile(target)).equals(bytes)) throw Error(`Stale map data: ${file}`);
  } else {
    await writeFile(target, bytes);
  }
}
