import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium } from "../../../demo/node_modules/playwright-core/index.mjs";
import { FACES, RADIUS, surfacePoint, tileAddress, toContinent, toSphere } from "../src/world/planet/coordinates.js";
import { continentalHeight } from "../src/world/planet/continent.js";

const dot = (a, b) => a.reduce((sum, value, i) => sum + value * b[i], 0);
for (let face = 0; face < 6; face++) {
  const [normal, right, up] = FACES[face];
  for (const t of [0, 0.25, 0.5, 0.75, 1]) {
    const point = surfacePoint([], face, 1, t);
    const next = FACES.findIndex(([n], i) => i !== face && dot(n, right) > 0.9);
    const [, r, u] = FACES[next];
    const axis = dot(point, right);
    const adjacent = surfacePoint([], next, 0.5 + 2 * Math.atan2(dot(point, r), axis) / Math.PI,
      0.5 + 2 * Math.atan2(dot(point, u), axis) / Math.PI);
    assert.ok(point.every((coordinate, i) => Math.abs(coordinate - adjacent[i]) < 1e-12));
    assert.ok(Math.abs(dot(point, normal) - dot(point, right)) < 1e-12);
    assert.ok(Number.isFinite(dot(point, up)));
  }
}
const shrek = toSphere(13500, 2250);
assert.ok(Math.abs(Math.hypot(...shrek) - 1) < 1e-12);
assert.ok(Math.hypot(...toContinent(...shrek).map((v, i) => v - [13500, 2250][i])) < 1e-8);
assert.equal(tileAddress(shrek).level, 9);
assert.ok(continentalHeight(13500, 2250) > 0);
assert.ok(continentalHeight(RADIUS * Math.PI, 0) < 0);

const url = new URL("planet.html", process.env.DOULUO_URL || "http://127.0.0.1:5179/");
const out = resolve(import.meta.dirname, "../../../artifacts/map-qa");
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", args: [
  "--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--disk-cache-size=1", "--disable-gpu-shader-disk-cache",
] });
try {
  const page = await browser.newPage({ viewport: { width: 1120, height: 630 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("response", (r) => { if (r.status() >= 400) errors.push(r.url()); });
  await page.goto(url.href);
  await page.waitForFunction(() => window.planetLab?.snapshot().ready);
  await page.evaluate(() => window.planetLab.setPlaying(false));
  for (const id of ["continent", "globe", "shrek"]) {
    const report = await page.evaluate((id) => {
      window.planetLab.select(id);
      return window.planetLab.step(55);
    }, id);
    assert.equal(report.selected, id);
    assert.ok(report.tiles.visible > 0 && report.tiles.level <= 9);
    if (process.env.DOULUO_VERIFY_ROADS) assert.equal(report.roads, 11);
    await page.screenshot({ path: `${out}/planet-${id}.jpg`, type: "jpeg", quality: 86 });
    console.log(id, report.tiles);
  }
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForFunction(() => document.getElementById("planet").width === 844);
  await page.evaluate(() => { window.planetLab.select("continent"); window.planetLab.step(55); });
  await page.screenshot({ path: `${out}/planet-phone.jpg`, type: "jpeg", quality: 86 });
  if (process.env.DOULUO_VERIFY_TRAVEL) {
    await page.evaluate(() => window.planetLab.select("xingluo"));
    assert.match(await page.locator("#enter-region").getAttribute("href"), /\?region=xingluo$/);
    await page.evaluate(() => window.planetLab.select("far-north"));
    assert.match(await page.locator("#enter-region").getAttribute("href"), /\?region=far-north$/);
  }
  if (process.env.DOULUO_VERIFY_HARBOR) {
    await page.evaluate(() => window.planetLab.select("dongyang"));
    assert.equal(await page.locator("#enter-harbor").getAttribute("href"), "./?region=dongyang-harbor");
    assert.ok(await page.locator("#enter-harbor").isVisible());
    await page.evaluate(() => window.planetLab.select("continent"));
    assert.ok(await page.locator("#enter-harbor").isHidden());
  }
  if (process.env.DOULUO_VERIFY_CASCADE) {
    await page.evaluate(() => window.planetLab.select("haotian"));
    assert.equal(await page.locator("#enter-falls").getAttribute("href"), "./?region=haotian-falls");
    assert.ok(await page.locator("#enter-falls").isVisible());
    await page.evaluate(() => window.planetLab.select("continent"));
    assert.ok(await page.locator("#enter-falls").isHidden());
  }
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
