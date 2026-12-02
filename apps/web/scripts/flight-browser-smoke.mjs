import assert from "node:assert/strict";
import { chromium } from "../../../demo/node_modules/playwright-core/index.mjs";

const site = new URL(process.env.DOULUO_URL || "http://127.0.0.1:5188/");
site.search = "view=assets&flight=1&asset=meadow&quality=low";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"],
});
const waitOptions = { timeout: 45_000 };
const read = (page) => page.evaluate(() => window.eastGate.snapshot().flight);

async function launch(options) {
  const page = await browser.newPage(options);
  page.on("pageerror", (error) => console.error(error));
  await page.goto(site.href, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.assetLab?.snapshot().ready &&
    document.getElementById("loading").hidden && !document.getElementById("game").inert, undefined, { timeout: 120_000 });
  return page;
}

async function desktop() {
  const page = await launch({ viewport: { width: 1200, height: 720 }, hasTouch: false });
  await page.waitForFunction(() => window.eastGate.snapshot().movement?.gait?.clip === "Idle_Loop", undefined, waitOptions);
  await page.keyboard.press("KeyF");
  await page.waitForFunction(() => {
    const { flight, movement } = window.eastGate.snapshot();
    return flight.mode === 1 && movement?.gait?.clip === "Idle";
  }, undefined, waitOptions);
  await page.keyboard.down("Space");
  await page.keyboard.down("KeyW");
  await page.keyboard.down("Shift");
  await page.waitForFunction(() => {
    const s = window.eastGate.snapshot();
    return s.flight.speed > 15 && s.flight.fov > 61 && s.flightEffects.goldTrail > 0;
  }, undefined, waitOptions);
  await page.mouse.move(660, 335);
  await page.mouse.down();
  await page.mouse.move(810, 270);
  await page.mouse.up();
  await page.waitForFunction(() => window.eastGate.snapshot().flight.view === "free", undefined, waitOptions);
  await page.keyboard.press("KeyR");
  assert.equal((await read(page)).view, "follow");
  await page.keyboard.up("Space");
  await page.keyboard.up("Shift");
  await page.keyboard.up("KeyW");
  await page.keyboard.press("KeyF");
  assert.equal((await read(page)).mode, 1, "high-altitude F cannot land");
  await page.keyboard.down("KeyC");
  await page.keyboard.down("KeyS");
  await page.waitForFunction(() => window.eastGate.snapshot().flight.landable, undefined, waitOptions);
  await page.keyboard.up("KeyC");
  await page.keyboard.up("KeyS");
  await page.keyboard.press("KeyF");
  await page.waitForFunction(() => {
    const { flight, movement } = window.eastGate.snapshot();
    return flight.mode === 0 && movement?.gait?.clip === "Idle_Loop";
  }, undefined, waitOptions);
  assert.equal(await page.locator("#flight-gauge").isVisible(), false);
  await page.close();
}

async function mobile(rotated) {
  const page = await launch({ viewport: rotated ? { width: 360, height: 760 } : { width: 760, height: 360 },
    hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  const cdp = await page.context().newCDPSession(page);
  const action = page.locator("#player-action");
  const box = await action.boundingBox();
  const world = await page.locator("#world").boundingBox();
  assert.ok(box && box.width >= 44 && box.height >= 44);
  assert.equal(await page.locator("#game").evaluate((element) => element.classList.contains("landscape-fallback")), rotated);
  function point(id, x, y) {
    return { id, x: rotated ? world.x + world.width - y : world.x + x,
      y: rotated ? world.y + x : world.y + y };
  }
  const buttonX = rotated ? box.y + box.height / 2 - world.y : box.x + box.width / 2 - world.x;
  const buttonY = rotated ? world.x + world.width - box.x - box.width / 2 : box.y + box.height / 2 - world.y;
  const finger = (x = 0, y = 0) => point(1, buttonX + x, buttonY + y);
  const move = (id, x, y) => point(id, x, y);
  const touch = (type, ...touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });

  await touch("touchStart", finger());
  await touch("touchMove", finger(0, 36));
  await touch("touchEnd");
  await page.waitForFunction(() => document.getElementById("action-wheel").dataset.action === "flight");
  await action.tap();
  await page.waitForFunction(() => window.eastGate.snapshot().flight.mode === 1, undefined, waitOptions);
  assert.equal(await page.locator("#flight-gauge").isVisible(), true);
  const [x, y] = [120, 235], before = await read(page);
  await touch("touchStart", move(2, x, y));
  await touch("touchMove", move(2, x + 45, y));
  await page.waitForFunction((heading) => Math.abs(window.eastGate.snapshot().flight.heading - heading) > .15,
    before.heading, waitOptions);
  assert.equal(await page.locator("#stick").evaluate((element) => element.classList.contains("flight-boost")), false);
  await touch("touchMove", move(2, x, y - 55));
  await page.waitForFunction(() => document.getElementById("stick").classList.contains("flight-boost"), undefined, waitOptions);
  await touch("touchStart", move(2, x, y - 55), finger());
  await touch("touchMove", move(2, x, y - 55), finger(0, -45));
  await page.waitForFunction(() => window.eastGate.snapshot().flight.vy > 3 &&
    document.getElementById("action-wheel").dataset.flightVertical === "up", undefined, waitOptions);
  await touch("touchCancel");
  await page.waitForFunction(() => !document.getElementById("action-wheel").dataset.flightVertical &&
    !document.getElementById("stick").classList.contains("active"), undefined, waitOptions);
  await page.evaluate(() => assetLab.setPlaying(false));
  const start = await page.evaluate(() => assetLab.step(60).flight);
  await touch("touchStart", move(3, 520, 170));
  await touch("touchMove", move(3, 650, 110));
  await touch("touchEnd");
  const held = await page.evaluate(() => assetLab.step(30).flight);
  assert.equal(held.view, "free");
  assert.ok(Math.abs(held.viewYaw - start.viewYaw + .78) < .012, "the full swipe survives release between frames");
  assert.ok(held.viewPitch < start.viewPitch - .2);
  assert.equal(held.heading, start.heading);
  const turned = await page.evaluate(() => assetLab.flight({ turn: 127 }, 18).flight);
  assert.ok(Math.abs(turned.heading - held.heading) > .18, "left steering still works during free look");
  assert.ok(Math.abs(turned.viewYaw - held.viewYaw) < .005 && Math.abs(turned.viewPitch - held.viewPitch) < .005,
    "the camera keeps its world direction through a turn");
  await touch("touchStart", move(4, 480, 145), move(5, 620, 145));
  await touch("touchMove", move(4, 455, 145), move(5, 645, 145));
  await touch("touchEnd");
  assert.equal((await read(page)).view, "free", "pinching does not request a chase view");
  for (let tap = 0; tap < 2; tap++) {
    await touch("touchStart", move(7, 555, 160));
    await touch("touchEnd");
  }
  const follow = await page.evaluate(() => assetLab.step(60).flight);
  assert.equal(follow.view, "follow");
  const delta = follow.viewYaw - follow.heading - Math.PI / 2;
  assert.ok(Math.abs(Math.atan2(Math.sin(delta), Math.cos(delta))) < .04);
  if (!rotated) {
    const poses = await page.evaluate(() => {
      assetLab.select("meadow");
      assetLab.flight({ flags: 1, yaw: 14000 });
      function pose(input, ticks) {
        const { flight, movement } = assetLab.flight(input, ticks);
        const { feet, arms, torsoLean } = movement.gait.footPlacement;
        return { flight, feet, arms, torsoLean };
      }
      const hover = pose({}, 24);
      const boost = pose({ throttle: 127, rise: 127, flags: 4 }, 45);
      const right = pose({ throttle: 127, turn: 127 }, 30);
      const left = pose({ throttle: 127, turn: -127 }, 48);
      const brake = pose({ throttle: -127, rise: -127 }, 12);
      return { hover, boost, right, left, brake };
    });
    const spread = (pose) => pose.arms[1].abduction - pose.arms[0].abduction;
    assert.ok(poses.boost.torsoLean > poses.hover.torsoLean + 5, "lean into acceleration");
    assert.ok(poses.boost.feet.every((foot) => !foot.planted && Number.isFinite(foot.kneeBend)));
    assert.ok(spread(poses.right) > 10 && spread(poses.left) < -10, "the outside arm opens on both banks");
    assert.ok(poses.brake.feet[0].ahead > poses.boost.feet[0].ahead + .08, "bring the feet forward to brake");
  }
  if (process.env.DOULUO_FLIGHT_SCREENSHOTS)
    await page.screenshot({ path: `${process.env.DOULUO_FLIGHT_SCREENSHOTS}/flight-${rotated ? "rotated" : "mobile"}.png` });
  await page.close();
}

try {
  await desktop();
  await mobile(false);
  await mobile(true);
  console.log("Desktop, touch landscape and rotated fallback flight controls passed.");
} finally {
  await browser.close();
}
