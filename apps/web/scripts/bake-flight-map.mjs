import { readFile, writeFile } from "node:fs/promises";
import { chromium } from "../../../demo/node_modules/playwright-core/index.mjs";
import { world } from "../src/reference/majo-world/world/ground.js";
import { changeTrialLake } from "../src/reference/majo-world/world/trial-lake.js";
import { destinations, ORIGIN_X, ORIGIN_Z } from "../src/world/planet/ground-chart.js";
import { WORLD_X, WORLD_Z } from "../src/world/guest-navigation.js";
import { shrekBounds } from "../src/world/planet/shrek-layout.js";
import { starDouWaterBounds, starDouWaterLevelAt } from "../src/world/planet/star-dou-hydrology.js";
import { explorationPlaces } from "../src/world/planet/exploration-map.js";
import { explorationWalls } from "../src/world/planet/exploration.js";
import { biomePlaces } from "../src/world/planet/biome-places.js";

const output = new URL("../../../crates/east-gate/map/flight.bin", import.meta.url);
const sea = Math.round(world.seaLevel * 100);
const layers = [];
function sample(x, z, cols, rows, step, unit, fade = 0) {
  const layer = Buffer.alloc(20 + cols * rows * 2);
  layer.writeInt32LE(x, 0);
  layer.writeInt32LE(z, 4);
  layer.writeUInt16LE(cols, 8);
  layer.writeUInt16LE(rows, 10);
  layer.writeUInt16LE(step, 12);
  layer.writeUInt16LE(unit, 14);
  layer.writeUInt16LE(fade, 16);
  // A two-dimensional height difference leaves long runs of nearly zero bytes.
  // Store its low and high byte planes separately for HTTP Brotli.
  const length = cols * rows;
  const row = new Int16Array(cols);
  for (let j = 0; j < rows; j++) {
    let left = 0, corner = 0;
    for (let i = 0; i < cols; i++) {
      const wx = ORIGIN_X - (z + j * step) / 100, wz = ORIGIN_Z + (x + i * step) / 100;
      const h = Math.max(world.heightAt(wx, wz), starDouWaterLevelAt(wx, wz));
      const height = Math.round(Math.max(sea - 2000, h * 100) / unit);
      if (height < -32768 || height > 32767) throw RangeError("Flight elevation exceeds the layer's encoding");
      const above = row[i], delta = (height - left - above + corner) & 65535, at = 20 + j * cols + i;
      layer[at] = delta & 255;
      layer[at + length] = delta >>> 8;
      row[i] = left = height;
      corner = above;
    }
  }
  layers.push(layer);
}

changeTrialLake(true);
const step = 25_600;
sample(WORLD_X[0], WORLD_Z[0], Math.ceil((WORLD_X[1] - WORLD_X[0]) / step) + 1,
  Math.ceil((WORLD_Z[1] - WORLD_Z[0]) / step) + 1, step, 25);
for (const { x, z } of explorationPlaces) {
  if (Math.max(Math.abs(x), Math.abs(z)) < 3700) continue;
  sample(Math.round((z - ORIGIN_Z - 136) * 100), Math.round((ORIGIN_X - x - 136) * 100), 18, 18, 1600, 10, 3200);
}
for (const { x, z } of biomePlaces) {
  sample((z - ORIGIN_Z - 640) * 100, (ORIGIN_X - x - 640) * 100, 81, 81, 1600, 10, 6400);
}
sample(-360_000, -145_600, 451, 451, 1600, 2, 12_800);
for (const { id, route, x, z } of destinations.values()) {
  if (!route || id === "meadow" || id === "dongyang-harbor") continue;
  sample(Math.round((z - ORIGIN_Z) * 100) - 32_000, Math.round((ORIGIN_X - x) * 100) - 32_000,
    161, 161, 400, 10, 4800);
}
sample(-48_000, -16_000, 361, 561, 200, 1, 2400);
const { north, south, west, east } = shrekBounds;
const cityPad = 104, cityStep = 4;
sample((north - cityPad - ORIGIN_Z) * 100, (ORIGIN_X - east - cityPad) * 100,
  Math.ceil((south - north + cityPad * 2) / cityStep) + 1, Math.ceil((east - west + cityPad * 2) / cityStep) + 1,
  cityStep * 100, 1, 2400);

const forestPad = 44, forestStep = 4;
sample((starDouWaterBounds.north - forestPad - ORIGIN_Z) * 100,
  (ORIGIN_X - starDouWaterBounds.east - forestPad) * 100,
  Math.ceil((starDouWaterBounds.south - starDouWaterBounds.north + forestPad * 2) / forestStep) + 1,
  Math.ceil((starDouWaterBounds.east - starDouWaterBounds.west + forestPad * 2) / forestStep) + 1,
  forestStep * 100, 10, 4400);

// The browser uses the real structure builders, including bridges and roof slabs.
// Retain those shapes when refreshing heights alone.
let solids;
const solidBytes = 28;
const explorationTag = 1;
if (process.argv.includes("--heights-only")) {
  const old = await readFile(output);
  const count = old.readUInt32LE(old.toString("ascii", 0, 4) === "DLF1" ? 20 : 8);
  const start = old.length - count * solidBytes;
  let end = old.length;
  while (end > start && old[end - solidBytes + 25] === explorationTag) end -= solidBytes;
  solids = old.subarray(start, end);
} else {
  const url = new URL("?view=assets", process.env.DOULUO_URL || "http://127.0.0.1:5188/");
  const browser = await chromium.launch({ channel: "chrome",
    args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] });
  try {
    const page = await browser.newPage({ viewport: { width: 800, height: 400 } });
    page.on("pageerror", (error) => console.error(error));
    page.on("console", (entry) => { if (entry.type() === "error") console.error(entry.text()); });
    page.on("requestfailed", (request) => console.error(request.url(), request.failure()));
    await page.goto(url.href, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.assetLab?.flightGeometry ||
      document.querySelector("#startup-journey")?.dataset.state === "failed", null, { timeout: 180_000 });
    const shapes = await page.evaluate(() => {
      if (!window.assetLab?.flightGeometry) throw Error(document.querySelector("#loading-message").textContent);
      window.assetLab.setPlaying(false);
      return window.assetLab.flightGeometry();
    });
    solids = Buffer.alloc(shapes.length * solidBytes);
    for (const [i, [x, z, hx, hz, yaw, low, high, slab]] of shapes.entries()) {
      const at = i * solidBytes;
      solids.writeInt32LE(x, at);
      solids.writeInt32LE(z, at + 4);
      solids.writeUInt16LE(hx, at + 8);
      solids.writeUInt16LE(hz, at + 10);
      solids.writeFloatLE(yaw, at + 12);
      solids.writeInt32LE(low, at + 16);
      solids.writeInt32LE(high, at + 20);
      solids[at + 24] = slab;
    }
  } finally {
    await browser.close();
  }
}
const walls = explorationWalls(world.baseHeightAt);
const added = Buffer.alloc(walls.length * solidBytes);
for (const [i, wall] of walls.entries()) {
  const at = i * solidBytes;
  added.writeInt32LE(Math.round((wall.z - ORIGIN_Z) * 100), at);
  added.writeInt32LE(Math.round((ORIGIN_X - wall.x) * 100), at + 4);
  added.writeUInt16LE(Math.ceil(wall.halfX * 100), at + 8);
  added.writeUInt16LE(Math.ceil(wall.halfZ * 100), at + 10);
  added.writeFloatLE(wall.yaw + Math.PI / 2, at + 12);
  added.writeInt32LE(Math.floor(wall.y0 * 100), at + 16);
  added.writeInt32LE(Math.ceil(wall.y1 * 100), at + 20);
  // Byte 25 is reserved by the runtime and identifies the replaceable tail.
  added[at + 25] = explorationTag;
}
const header = Buffer.alloc(12);
header.write("DLF2");
header.writeUInt16LE(layers.length, 4);
header.writeInt16LE(sea, 6);
header.writeUInt32LE((solids.length + added.length) / solidBytes, 8);
const file = Buffer.concat([header, ...layers, solids, added]);
await writeFile(output, file);
console.log("Flight terrain", { layers: layers.length, solids: (solids.length + added.length) / solidBytes, bytes: file.length });
