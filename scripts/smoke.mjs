// Uses the same buttons, keys, WebSocket endpoint and CI-built WASM as a player.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
const base = process.env.DEMO_URL ?? "http://127.0.0.1:8080";
const mode = process.env.DEMO_MODE ?? "online";
const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: ["--disable-dev-shm-usage"],
});
try {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
  });
  const errors = [];
  const enter = async () => {
    const page = await context.newPage();
    page.on("pageerror", (err) => errors.push(err.message));
    await page.goto(base + "/?dev=1&mode=" + mode);
    await page.waitForFunction(
      (m) => window.soulDemo?.snapshot().mode === m,
      mode,
    );
    return page;
  };
  const p = await enter(),
    read = () => p.evaluate(() => window.soulDemo.snapshot());
  let second;
  if (mode === "online") {
    second = await enter();
    await p.waitForFunction(() => window.soulDemo.snapshot().visible === 2);
  }
  await p.bringToFront();
  if (process.env.DEMO_SCREENSHOT)
    await p.screenshot({ path: process.env.DEMO_SCREENSHOT });
  await p.locator("#interact").click();
  await p.getByRole("button", { name: "接取试炼" }).click();
  await p.waitForFunction(() => window.soulDemo.snapshot().phase === 1);
  async function walk(key, axis, limit, sign) {
    await p.keyboard.down(key);
    try {
      await p.waitForFunction(
        ({ axis, limit, sign }) =>
          sign * (window.soulDemo.snapshot()[axis] - limit) >= 0,
        { axis, limit, sign },
        { timeout: 5500, polling: 20 },
      );
    } finally {
      await p.keyboard.up(key);
    }
  }
  await walk("KeyD", "x", 424, 1);
  await p.getByRole("button", { name: /进入雾鹿林地/ }).click();
  await p.waitForFunction(() => window.soulDemo.snapshot().map === "雾鹿林地");
  if (second) {
    await second.waitForFunction(
      () => window.soulDemo.snapshot().visible === 1,
    );
    assert.equal((await read()).visible, 1);
  }
  await walk("KeyD", "x", 331, 1);
  await p.keyboard.down("Space");
  try {
    await p.waitForFunction(
      () => window.soulDemo.snapshot().phase === 2,
      null,
      { timeout: 6000 },
    );
  } finally {
    await p.keyboard.up("Space");
  }
  await p.getByRole("button", { name: /吸收百年魂环/ }).click();
  await p.waitForFunction(() => window.soulDemo.snapshot().phase === 3);
  await p.getByRole("button", { name: "观测台" }).click();
  assert.equal(await p.locator("dialog canvas").count(), 1);
  await p.getByRole("button", { name: "返回林地" }).click();
  assert.deepEqual(errors, []);
  console.log(mode, JSON.stringify(await read()));
} finally {
  await browser.close();
}
