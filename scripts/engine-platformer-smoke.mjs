import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";

const base = process.env.EXAMPLE_URL ?? "http://127.0.0.1:48178";
const { levels } = JSON.parse(await readFile(
  new URL("../examples/platformer/src/levels.json", import.meta.url),
));
const browser = await chromium.launch({ channel: "chrome" });
const errors = [];
const observe = (page) => page.on("pageerror", (error) => errors.push(error.message));
try {
  const page = await browser.newPage({ viewport: { width: 1024, height: 720 } });
  observe(page);
  const epoch = 1_700_000_000_000;
  await page.clock.install({ time: epoch });
  await page.clock.pauseAt(epoch + 1000);
  const advance = (ms) => page.clock.runFor(ms);
  let packs = 0;
  page.on("request", (request) => {
    if (/\/levels[-.].*\.json$/.test(new URL(request.url()).pathname)) packs++;
  });
  await page.goto(base + "/?inspect");
  await page.getByText(levels[0].name, { exact: true }).waitFor();
  const snapshot = () => page.evaluate(() => platformerDemo.snapshot());
  await advance(150);
  assert.equal((await snapshot()).grounded, true);
  assert.equal((await snapshot()).stageBuffers, 1);

  async function moveTo(target) {
    const start = await snapshot();
    const right = target >= start.x;
    const key = right ? "ArrowRight" : "ArrowLeft";
    await page.keyboard.down(key);
    try {
      for (let n = 0; n < 95; n++) {
        const state = await snapshot();
        if (state.index !== start.index || state.phase !== start.phase) return state;
        if (right ? state.x >= target : state.x <= target) return state;
        await advance(16);
      }
      assert.fail(`Could not reach ${target} from ${JSON.stringify(start)}: ${JSON.stringify(await snapshot())}`);
    } finally {
      await page.keyboard.up(key);
    }
  }
  await page.keyboard.down("ArrowRight");
  await advance(1750);
  await page.keyboard.up("ArrowRight");
  assert.ok((await snapshot()).deaths > 0, "falling should return the runner to spawn");
  await page.getByRole("button", { name: "重开" }).click();
  await page.locator("#view").click();
  await advance(150);
  assert.equal((await snapshot()).deaths, 0);
  for (const [index, level] of levels.entries()) {
    assert.equal((await snapshot()).index, index);
    for (let i = 1; i < level.ledges.length; i++) {
      const [left, , width] = level.ledges[i - 1];
      const [nextX, nextY, nextWidth] = level.ledges[i];
      await moveTo(left + width - 13);
      assert.equal((await snapshot()).grounded, true, `jump at level ${index}, ledge ${i}`);
      await page.keyboard.press("Space");
      await moveTo(nextX + Math.floor(nextWidth / 2) - 5);
      await advance(550);
      const landed = await snapshot();
      assert.equal(landed.y, nextY - 14, `landing at level ${index}, ledge ${i}`);
      assert.equal(landed.deaths, 0);
    }
    assert.equal((await snapshot()).lights, level.lights.length);
    // The last platform midpoint may also be in the exit trigger.
    if ((await snapshot()).phase === "playing" && (await snapshot()).index === index)
      await moveTo(level.exit[0] - 5);
    await advance(150);
    assert.equal((await snapshot()).stageBuffers, 1);
  }
  assert.equal((await snapshot()).phase, "finished");
  await page.getByRole("button", { name: "重开" }).click();
  await advance(100);
  assert.equal((await snapshot()).lights, 0);
  assert.equal((await snapshot()).index, 0);
  assert.equal(packs, 1);
  assert.match(await page.locator("#fps").textContent(), /^\d+ FPS$/);
  await page.close();

  const phone = await browser.newPage({
    viewport: { width: 390, height: 700 },
    hasTouch: true,
    isMobile: true,
  });
  observe(phone);
  await phone.goto(base + "/?inspect");
  await phone.getByText(levels[0].name, { exact: true }).waitFor();
  await phone.waitForFunction(() => platformerDemo.snapshot().grounded);
  await phone.getByRole("button", { name: "跳跃" }).tap();
  await phone.waitForFunction(() => platformerDemo.snapshot().y < 165);
  assert.ok(await phone.getByRole("button", { name: "向右" }).isVisible());
  assert.deepEqual(errors, []);
  console.log("Platformer keyboard, both levels, respawn, restart, single asset load and touch jump passed.");
} finally {
  await browser.close();
}
