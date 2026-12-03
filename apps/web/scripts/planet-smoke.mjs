import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium } from "../../../demo/node_modules/playwright-core/index.mjs";
import { CONTINENT_SCALE, FACES, RADIUS, places, surfacePoint, tileAddress, toContinent, toSphere } from "../src/world/planet/coordinates.js";
import { continentalHeight } from "../src/world/planet/continent.js";
import { chartLocation, chartPosition } from "../src/world/planet/ground-chart.js";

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
assert.equal(CONTINENT_SCALE, 4.5);
assert.ok(continentalHeight(...toContinent(-1, 0, 0)) < 0);
for (const place of places) {
  const [x, z] = chartPosition(place.east, place.north);
  const location = chartLocation(x, z);
  const unit = toSphere(place.east, place.north);
  const [east, north] = toContinent(...unit);
  const angle = Math.atan2(Math.hypot(unit[1], unit[2]), unit[0]);
  assert.ok(Math.abs(Math.hypot(...unit) - 1) < 1e-12);
  assert.ok(Math.hypot(east - place.east, north - place.north) < 1e-8);
  assert.ok(Math.abs(angle - Math.hypot(east, north) * CONTINENT_SCALE / RADIUS) < 1e-12);
  assert.ok(Math.abs(location.east - place.east) < 1e-9, `${place.id} east coordinate`);
  assert.ok(Math.abs(location.north - place.north) < 1e-9, `${place.id} north coordinate`);
  assert.deepEqual(location.tile, tileAddress(unit));
  assert.ok(continentalHeight(place.east, place.north) > 0, `${place.id} must remain on land`);
}

const url = new URL("planet.html", process.env.DOULUO_URL || "http://127.0.0.1:5179/");
const out = resolve(import.meta.dirname, "../../../artifacts/map-qa");
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", args: [
  "--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--disk-cache-size=1", "--disable-gpu-shader-disk-cache",
] });
try {
  const page = await browser.newPage({ viewport: { width: 1120, height: 630 }, reducedMotion: "reduce" });
  page.setDefaultTimeout(60_000);
  const weatherTime = 1_800_000_040;
  await page.route(`${url.origin}/api/v1/world/weather`, (route) => route.fulfill({
    contentType: "application/octet-stream",
    headers: { "x-weather-time": String(weatherTime) },
    body: Buffer.alloc(128 * 64, 90),
  }));
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("response", (r) => { if (r.status() >= 400) errors.push(r.url()); });
  await page.goto(url.href);
  await page.waitForFunction((stamp) => window.planetLab?.snapshot().cloudTime === stamp, weatherTime);
  await page.evaluate(() => window.planetLab.setPlaying(false));
  const settleTerrain = async () => {
    const settled = await page.waitForFunction(() => {
      const report = window.planetLab.step();
      return !report.refining && report;
    }, undefined, { polling: 70 });
    return settled.jsonValue();
  };
  for (const id of ["continent", "globe", "shrek"]) {
    await page.evaluate((id) => window.planetLab.select(id), id);
    const report = await settleTerrain();
    assert.equal(report.selected, id);
    assert.ok(report.tiles.visible > 0 && report.tiles.level <= 9);
    if (process.env.DOULUO_VERIFY_ROADS) assert.equal(report.roads, 11);
    if (id === "globe") {
      assert.ok(await page.locator(".atlas-marker:not([hidden])").count() >= 3,
        "the globe should show place names even before zooming in");
    }
    await page.screenshot({ path: `${out}/planet-${id}.jpg`, type: "jpeg", quality: 86 });
    console.log(id, report.tiles);
  }
  for (const id of ["lingdou", "oak", "far-north"]) {
    const place = places.find((place) => place.id === id);
    const point = toSphere(place.east, place.north);
    assert.notEqual(tileAddress(point).face, 0);
    await page.evaluate((id) => window.planetLab.select(id), id);
    const report = await settleTerrain();
    const landPixels = await page.evaluate(async () => {
      const source = new Image();
      source.src = window.planetLab.capture();
      await source.decode();
      const canvas = document.createElement("canvas");
      const size = canvas.width = canvas.height = 24;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(source, (source.width - size) / 2, (source.height - size) / 2, size, size, 0, 0, size, size);
      const pixels = ctx.getImageData(0, 0, size, size).data;
      let landPixels = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i + 1] > pixels[i + 2]) landPixels++;
      }
      return landPixels / (size * size);
    });
    assert.equal(report.selected, id);
    const distance = Math.hypot(...report.camera);
    assert.ok(report.camera.every((axis, index) => Math.abs(axis / distance - point[index]) < 1e-9));
    assert.ok(landPixels > 0.75, `${id} center should render land, got ${landPixels}`);
  }
  const wheel = (deltaY) => page.evaluate((deltaY) => document.getElementById("planet")
    .dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY })), deltaY);
  await page.evaluate(() => {
    const lab = window.planetLab;
    lab.select("far-north");
    lab.step();
  });
  await wheel(-1000);
  const detail = await settleTerrain();
  await wheel(200);
  const zoomedOut = await page.evaluate(() => window.planetLab.step());
  assert.ok(Math.hypot(...detail.camera) < 1.014 && detail.zoom > 1.3);
  assert.ok(detail.tiles.level >= 10 && !detail.refining, "near terrain should finish refining beyond the overview levels");
  assert.ok(Math.hypot(...zoomedOut.camera) > 1.12 && zoomedOut.zoom < detail.zoom,
    "zooming out should leave the close view in one wheel gesture");
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForFunction(() => document.getElementById("planet").width === 844);
  await page.evaluate(() => window.planetLab.select("continent"));
  await settleTerrain();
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
