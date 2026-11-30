import { readFile, writeFile } from "node:fs/promises";
import { destinations, ORIGIN_X, ORIGIN_Z } from "../src/world/planet/ground-chart.js";
import { districtWalls } from "../src/world/planet/district-layout.js";

const root = new URL("../../../crates/east-gate/map/", import.meta.url);
const walls = districtWalls();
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
const arrivals = Buffer.alloc(destinations.size * 8);
for (const { route, x, z } of destinations.values()) {
  arrivals.writeInt32LE(Math.round((z - ORIGIN_Z) * 100), route * 8);
  arrivals.writeInt32LE(Math.round((ORIGIN_X - x) * 100), route * 8 + 4);
}
for (const [file, bytes] of [["district-walls.bin", footprints], ["arrivals.bin", arrivals]]) {
  const target = new URL(file, root);
  if (process.argv.includes("--check")) {
    if (!(await readFile(target)).equals(bytes)) throw Error(`Stale map data: ${file}`);
  } else {
    await writeFile(target, bytes);
  }
}
