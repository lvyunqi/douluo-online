import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "../../../demo/node_modules/playwright-core/index.mjs";

const base = process.env.DOULUO_URL || "http://127.0.0.1:5179/";
const output = process.env.DOULUO_ENVIRONMENT_SCREENSHOTS;
if (output) await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  channel: "chrome", args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"],
});

async function open(browserOptions, asset, flight = false) {
  const page = await browser.newPage(browserOptions);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const url = new URL(base);
  url.search = new URLSearchParams({ view: "assets", asset, quality: "low", ...(flight && { flight: "1" }) });
  await page.goto(url.href, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.assetLab?.snapshot().ready, undefined, { timeout: 120_000 });
  await page.evaluate(() => assetLab.setPlaying(false));
  return { page, errors };
}

async function checkVisible(page, name) {
  const frames = await page.evaluate((save) => {
    const visible = assetLab.capture();
    const hidden = assetLab.capture({ airborneFlora: false });
    return { changed: visible !== hidden, visible: save ? visible.split(",")[1] : null };
  }, Boolean(output));
  assert.ok(frames.changed, `${name} must affect the rendered pixels`);
  if (output) await writeFile(join(output, `${name}.png`), Buffer.from(frames.visible, "base64"));
}

try {
  const desktop = await open({ viewport: { width: 800, height: 450 } }, "forest");
  const getLeaves = level => desktop.page.evaluate((quality) => {
    assetLab.setQuality(quality);
    const state = assetLab.step(0);
    return { falling: state.flightEffects.meadow.fallingLeaves, errors: state.errors };
  }, level);
  const high = await getLeaves(0);
  assert.ok(high.falling > 0 && high.falling <= 21, JSON.stringify(high));
  assert.deepEqual(high.errors, []);
  await checkVisible(desktop.page, "forest-high");
  assert.equal((await getLeaves(1)).falling, 0);
  assert.equal((await getLeaves(3)).falling, 0);
  assert.deepEqual(await getLeaves(0), high, "changing quality at a paused frame restores the same fall phase");
  assert.deepEqual(desktop.errors, []);
  await desktop.page.close();

  const mobile = await open({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true }, "meadow", true);
  const low = await mobile.page.evaluate(() => {
    const yaw = 14000;
    assetLab.flight({ flags: 1, yaw }, 2);
    const state = assetLab.flight({ yaw, throttle: 127, rise: -127 }, 32);
    return { clearance: state.flight.clearance, mode: state.flight.mode, speed: state.flight.speed,
      ...state.flightEffects.meadow, errors: state.errors };
  });
  assert.equal(low.mode, 1);
  assert.ok(low.clearance < 1.5 && low.speed > 9, JSON.stringify(low));
  assert.ok(low.petals > 0 && low.leaves > 0, JSON.stringify(low));
  assert.ok(low.airborne > 0 && low.airborne <= 140, JSON.stringify(low));
  assert.equal(low.fallingLeaves, 0);
  assert.deepEqual(low.errors, []);
  assert.deepEqual(mobile.errors, []);
  await checkVisible(mobile.page, "meadow-mobile-skimming");
  console.log(JSON.stringify({ forestHigh: high.falling, mobileLow: low }));
} finally {
  await browser.close();
}
