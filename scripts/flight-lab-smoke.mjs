import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright-core";

const base = process.env.ASSET_LAB_URL ?? "http://127.0.0.1:48179/";
const output = process.env.ASSET_LAB_SHOTS;
const errors = [];
const browser = await chromium.launch({ channel: "chrome", args: ["--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: 1190, height: 740 } });
  const observe = (page) => {
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error" || /GL_INVALID|WebGL: INVALID|Shader Error/.test(message.text()))
        errors.push(message.text());
    });
  };
  observe(page);
  await page.goto(base);
  await page.waitForFunction(() => window.assetLab);
  assert.equal(await page.evaluate(() => performance.getEntriesByType("resource")
    .some((entry) => /engine-flight\.wasm|flight-lab[.-]/.test(entry.name))), false);
  await page.getByRole("button", { name: "飞行实验" }).click();
  await page.waitForFunction(() => assetLab.snapshot().view === "flight");
  await page.waitForFunction(() => assetLab.snapshot().flight.metrics.cloudProgress === 1);
  const checks = await page.evaluate(() => {
    assetLab.setPlaying(false);
    const initial = assetLab.resetFlight(-24, 8, 40, 0);
    assetLab.setFlight({ effects: true, blur: true, motion: false, autoScale: false });
    const dive = assetLab.flightStep(120, { pitch: -.73 });
    const replay = () => {
      assetLab.resetFlight(-24, 8, 40, 0);
      return assetLab.flightStep(120, { pitch: -.73 }).pose;
    };
    const identical = JSON.stringify(dive.pose) === JSON.stringify(replay());
    assetLab.resetFlight(-25, 8, 36, 0);
    assetLab.setFlight({ effects: false, blur: false });
    const approach = assetLab.flightAction();
    const landing = assetLab.flightStep(780, {});
    const accepted = assetLab.flightAction();
    const launch = assetLab.flightStep(30, { pitch: .4 });
    assetLab.setFlight({ effects: true, blur: false, motion: true, autoScale: true });
    assetLab.resetFlight(-24, 5.4, 41, 0);
    assetLab.flightStep(100, { pitch: -.15 });
    return { initial, dive, identical, approach, landing, accepted, launch, screenshot: assetLab.capture().length };
  });
  assert.ok(checks.initial.metrics.tiles > 0 && checks.initial.metrics.heightBytes === 129 * 129 * 2);
  assert.ok(checks.dive.pose.clearance >= .47, JSON.stringify(checks.dive.pose));
  assert.ok(checks.dive.metrics.wakeStations > 0 && checks.identical);
  assert.ok(checks.screenshot > 15_000);
  assert.equal(checks.approach, true);
  assert.equal(checks.landing.pose.mode, "parked");
  assert.equal(checks.accepted, true);
  assert.equal(checks.launch.pose.mode, "flight");
  assert.ok(checks.launch.pose.y > checks.landing.pose.y);
  if (output) {
    await mkdir(output, { recursive: true });
    await page.screenshot({ path: `${output}/flight-desktop.png` });
  }
  await page.evaluate(() => assetLab.setView("gallery"));
  assert.equal(await page.locator("#flight canvas").count(), 0);
  await page.evaluate(() => assetLab.setView("flight"));
  assert.equal(await page.evaluate(() => assetLab.snapshot().flight.ticks), 0);

  const touch = await browser.newPage({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true,
  });
  observe(touch);
  await touch.goto(new URL("?view=flight", base).href);
  await touch.waitForFunction(() => window.assetLab?.snapshot().view === "flight");
  await touch.evaluate(() => assetLab.setPlaying(false));
  assert.equal(await touch.evaluate(() => document.documentElement.scrollWidth), 390);
  const first = await touch.evaluate(() => {
    const c = document.querySelector("#flight canvas"), b = c.getBoundingClientRect();
    return { x: b.left + 75, y: b.top + 170, yaw: assetLab.resetFlight().pose.yaw };
  });
  const cdp = await touch.context().newCDPSession(touch);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: first.x, y: first.y }] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: first.x + 27, y: first.y - 15 }] });
  const phone = await touch.evaluate(() => {
    const stick = document.querySelector(".flight-stick");
    return { anchored: !stick.hidden && stick.style.left === "75px",
      yaw: assetLab.flightStep(36).pose.yaw, bytes: assetLab.snapshot().flight.metrics.interactionBytes };
  });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] });
  assert.ok(phone.anchored && phone.yaw > first.yaw);
  assert.equal(await touch.locator(".flight-stick").isHidden(), true);
  assert.equal(phone.bytes, 128 * 128 * 12);
  if (output) await touch.screenshot({ path: `${output}/flight-mobile.png` });
  assert.deepEqual(errors, []);
  console.log("Flight lab: lazy WASM, fixed-tick replay, landing and launch, WebGL layers, touch and cleanup passed");
} finally {
  await browser.close();
}
