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
  const heading = (await read(page)).heading;
  await touch("touchStart", move(3, 520, 170));
  await touch("touchMove", move(3, 650, 110));
  await touch("touchEnd");
  assert.ok(Math.abs((await read(page)).heading - heading) < .1, "right side changes the camera only");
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
