import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium } from "../../../demo/node_modules/playwright-core/index.mjs";

const base = process.env.DOULUO_URL || "http://127.0.0.1:5179/";
const output = resolve(import.meta.dirname, "../../../artifacts/map-qa");
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--disk-cache-size=1", "--disable-gpu-shader-disk-cache"],
});
try {
  const page = await browser.newPage({ viewport: { width: 1120, height: 630 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (line) => { if (line.type() === "error") errors.push(line.text()); });
  page.on("response", (response) => { if (response.status() >= 400) errors.push(response.url()); });
  await page.goto(new URL("?view=assets", base).href, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.eastGate?.snapshot().ready, undefined, { timeout: 180_000 });
  await page.evaluate(() => window.assetLab.setPlaying(false));
  if (process.env.DOULUO_BAKE_NAVIGATION) {
    const walls = await page.evaluate(() => window.assetLab.navigationWalls());
    assert.ok(walls.length > 100);
    const file = Buffer.alloc(8 + walls.length * 16);
    file.write("DLW1");
    file.writeUInt32LE(walls.length, 4);
    walls.forEach(({ x, z, halfX, halfZ, yaw }, i) => {
      const at = 8 + i * 16;
      file.writeInt32LE(Math.round(x * 100), at);
      file.writeInt32LE(Math.round(z * 100), at + 4);
      file.writeUInt16LE(Math.ceil(halfX * 100), at + 8);
      file.writeUInt16LE(Math.ceil(halfZ * 100), at + 10);
      file.writeFloatLE(yaw, at + 12);
    });
    await writeFile(resolve(import.meta.dirname, "../../../crates/east-gate/map/majo-walls.bin"), file);
    console.log(`${walls.length} walls, ${file.length} bytes.`);
  }
  for (const id of ["gate", "city", "forest", "lake"]) {
    const report = await page.evaluate((survey) => {
      const lab = window.assetLab;
      lab.select(survey);
      return lab.step(60);
    }, id);
    await page.screenshot({ path: `${output}/${id}.jpg`, type: "jpeg", quality: 85, timeout: 45000 });
    assert.equal(report.survey, id);
    assert.ok(report.colliders > 100);
    assert.ok(report.terrain.drawn > 0);
    assert.ok(report.flora.grassTriangles > 0);
    assert.ok(report.position.every(Number.isFinite) && report.camera.every(Number.isFinite));
    console.log(id, JSON.stringify({
      bootMs: Math.round(report.readyAt), position: report.position,
      grassTriangles: report.flora.grassTriangles, terrainTriangles: report.terrain.triangles,
    }));
    assert.deepEqual(report.errors, []);
  }
  const wall = await page.evaluate(() => window.assetLab.probeMove(2224, 62, 0, -9));
  assert.ok(wall.to[2] > 55.5, `Spawn road should meet a wall away from the doorway, got ${wall.to}`);
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
