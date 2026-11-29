import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader", "--disable-dev-shm-usage"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  // Keep the emulated phone upright to exercise the CSS landscape path.
  await page.addInitScript(() => {
    Element.prototype.requestFullscreen = async () => {
      throw new Error("unavailable");
    };
  });
  await page.goto(
    (process.env.DEMO_URL ?? "http://127.0.0.1:8080") + "/?dev=1",
  );
  await page.waitForFunction(
    () => window.soulDemo?.snapshot().firstReadyMs > 0,
  );
  const read = () => page.evaluate(() => window.soulDemo.snapshot());
  const initial = await read();
  const [w, h] = initial.resolution;
  assert.ok(w > h && w > 470);
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, touchPoints) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
  const stick = await page.locator("#stick").boundingBox();
  const x = stick.x + stick.width / 2,
    y = stick.y + stick.height / 2;
  await touch("touchStart", [{ x, y }]);
  await touch("touchMove", [{ x, y: y + stick.height * 0.34 }]);
  await page.waitForFunction(
    (start) => window.soulDemo.snapshot().x > start + 8,
    initial.x,
  );
  await touch("touchEnd", []);
  const moved = await read();
  assert.ok(Math.abs(moved.y - initial.y) < 1);
  await page.waitForTimeout(300);
  assert.ok(Math.abs((await read()).x - moved.x) < 4);

  await touch("touchStart", [{ x: 180, y: 420 }]);
  await touch("touchMove", [{ x: 180, y: 480 }]);
  await touch("touchEnd", []);
  await page.waitForFunction(() => window.soulDemo.snapshot().heading < -0.25);
  await page.getByRole("button", { name: "镜头朝北" }).tap();
  await page.waitForFunction(
    () => Math.abs(window.soulDemo.snapshot().heading) < 0.005,
  );
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForFunction(
    () =>
      getComputedStyle(document.querySelector("#play-surface")).transform ===
      "none",
  );
  await page.getByRole("button", { name: "观测台" }).tap();
  assert.ok(await page.locator("dialog canvas").isVisible());
  console.log("landscape", JSON.stringify(await read()));
} finally {
  await browser.close();
}
