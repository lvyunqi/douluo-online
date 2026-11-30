import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright-core";
import { Scene } from "three";
import { ResourceScope, WakeTrail } from "@game-engine/web";
import { createFlightWorld, FlightSurfaceParticles, floor } from "../apps/asset-lab/src/flight-world.ts";

// Check the actual instance attributes surviving a 4x-distance LOD cutoff.
const scope = new ResourceScope();
try {
  const landscape = createFlightWorld(scope, new Scene(), true, 816);
  const { aRoot, aVariation } = landscape.plants.geometry.attributes;
  const sectors = new Uint32Array(8);
  for (let i = 0; i < aRoot.count; i++) {
    if (aRoot.getW(i) < 1 / 8)
      sectors[Math.min(7, Math.floor(aVariation.getY(i) * 8))]++;
  }
  assert.ok(sectors.every((n) => n >= 12), JSON.stringify([...sectors]));
  const pool = new FlightSurfaceParticles(scope, landscape.stock, 64);
  const emptyWake = new WakeTrail();
  for (let i = 0; i < 6; i++) pool.step(1/60, 12, 1, 0, 18, emptyWake);
  const life = pool.points.geometry.getAttribute("aLife").array;
  assert.ok(life.some((v) => v < 0) && life.every((v) => v <= 0));
  const i = landscape.stock.remaining.findIndex((v) => v > 0);
  const stock = landscape.stock;
  const x = stock.x0 + (i % stock.size + .5) * stock.cellWidth;
  const z = stock.z0 + (Math.floor(i / stock.size) + .5) * stock.cellWidth;
  pool.reset();
  for (let t = 0; t < 18; t++) pool.step(1/60, x, floor(x,z)+1, z, 18, emptyWake);
  assert.ok(life.some((v) => v > 0) && stock.remaining[i] < 255);
} finally {
  scope.dispose();
}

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
  const audit = await page.evaluate(async () => {
    assetLab.setPlaying(false);
    assetLab.setFlight({ effects: false, blur: false, motion: false, autoScale: false });
    assetLab.resetFlight(-25, 8, 36, 0);
    const boosted = assetLab.flightStep(8, { boost: true });
    const entered = assetLab.flightAction();
    const held = assetLab.flightStep(1, { boost: true }).pose;
    const rejected = [[200, 6, 0], [0, 0, 0], [-37, 4, -39]].every(([x,y,z]) => {
      try { assetLab.resetFlight(x,y,z,0); return false; }
      catch (error) { return error instanceof RangeError; }
    });
    const after = assetLab.flightStep(1, {}).pose;
    const canceled = assetLab.flightStep(1, { boost: true }).pose;
    assetLab.resetFlight(-25, 8, 36, 0);
    assetLab.flightStep(8, { boost: true });
    assetLab.flightAction();
    const landed = assetLab.flightStep(780, {}).pose;
    assetLab.flightAction();
    const launched = assetLab.flightStep(1, { boost: true }).pose;

    assetLab.resetFlight();
    const pose = assetLab.flightStep(70, { turn: 1 });
    const a = assetLab.capture(), b = assetLab.capture();
    const afterCapture = assetLab.snapshot().flight;
    assetLab.resetFlight(-35, 6, -18, 0);
    const direct = assetLab.capture();
    assetLab.setFlight({ blur: true });
    const composite = assetLab.capture();
    const decode = async (png) => {
      const img = new Image();
      img.src = png;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = img.width; canvas.height = img.height;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0);
      return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    };
    const [first, second] = await Promise.all([decode(direct), decode(composite)]);
    let changed = 0, totalError = 0;
    for (let i = 0; i < first.length; i += 4) {
      const error = Math.max(...[0,1,2].map((channel) => Math.abs(first[i+channel] - second[i+channel])));
      if (error > 3) changed++;
      totalError += error;
    }
    return { entered, held: held.mode, rejected, after: after.mode, canceled: canceled.mode, landed: landed.mode,
      energy: [boosted.pose.energy, landed.energy, launched.energy],
      sameCamera: JSON.stringify(pose.camera) === JSON.stringify(afterCapture.camera),
      sameImage: a === b, changedFraction: 4 * changed / first.length, meanError: 4 * totalError / first.length };
  });
  assert.ok(audit.entered && audit.rejected && audit.held === "approach" && audit.after === "approach");
  assert.equal(audit.canceled, "flight");
  assert.equal(audit.landed, "parked");
  assert.equal(audit.energy[0], audit.energy[1]);
  assert.ok(audit.energy[2] <= audit.energy[1] && audit.energy[2] > audit.energy[1] - .01);
  assert.ok(audit.sameCamera && audit.sameImage);
  assert.ok(audit.changedFraction < .002 && audit.meanError < 1.1, JSON.stringify(audit));

  // Reproduce the fast fly-by beside the east wall using actual pointer input.
  await page.evaluate(() => {
    assetLab.setFlight({ assist: false, motion: true, blur: false });
    assetLab.resetFlight(-32.3, 4.6, 20, 0);
    let s = assetLab.flightStep(120, {boost:true});
    while (s.pose.z > -38.7 && s.ticks < 220) s = assetLab.flightStep(1, {boost:true});
  });
  const rect = await page.locator("#flight canvas").boundingBox();
  const px = rect.x + rect.width * .75, py = rect.y + rect.height / 2;
  await page.mouse.move(px, py);
  await page.mouse.down();
  await page.mouse.move(px - 262, py, { steps: 8 });
  await page.mouse.up();
  await page.waitForFunction(() => {
    const p = assetLab.snapshot().flight.camera.position;
    return p[0] < -32.46 && p[0] > -32.53 && Math.abs(p[2] + 38.76) < .2;
  }, null, { timeout: 6000 });
  console.log("Flight review:", JSON.stringify(audit));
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
