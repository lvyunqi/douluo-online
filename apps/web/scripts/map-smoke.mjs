import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium } from "../../../demo/node_modules/playwright-core/index.mjs";

const base = process.env.DOULUO_URL || "http://127.0.0.1:5179/";
const output = resolve(import.meta.dirname, "../../../artifacts/map-qa");
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: 1120, height: 630 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (line) => { if (line.type() === "error") errors.push(line.text()); });
  page.on("response", (response) => { if (response.status() >= 400) errors.push(response.url()); });
  await page.goto(new URL("?view=assets", base).href, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.eastGate?.snapshot().ready, undefined, { timeout: 180_000 });
  await page.evaluate(() => window.assetLab.setPlaying(false));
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
