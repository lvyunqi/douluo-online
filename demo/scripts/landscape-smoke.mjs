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
    window.fullscreenAttempts = 0;
    Element.prototype.requestFullscreen = async () => {
      window.fullscreenAttempts++;
      throw new Error("unavailable");
    };
    const raf = window.requestAnimationFrame.bind(window);
    window.resizedFrames = [];
    window.requestAnimationFrame = (callback) =>
      raf((t) => {
        const c = document.querySelector("#world");
        const width = c?.width,
          height = c?.height;
        callback(t);
        if (
          window.sampleResize &&
          c &&
          (width !== c.width || height !== c.height)
        ) {
          const gl = c.getContext("webgl2"),
            sky = new Uint8Array(4);
          gl.readPixels(
            c.width >> 1,
            c.height - 4,
            1,
            1,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            sky,
          );
          window.resizedFrames.push([...sky]);
        }
      });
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
  const dial = page.locator("#stick");
  const home = await dial.boundingBox();
  const x = 185,
    y = 232;
  assert.ok(y > home.y + home.height);
  await touch("touchStart", [{ x, y, id: 1 }]);
  const at = await dial.boundingBox();
  assert.ok(
    Math.abs(at.x + at.width / 2 - x) < 2 &&
      Math.abs(at.y + at.height / 2 - y) < 2,
  );
  await touch("touchMove", [{ x, y: y + 2, id: 1 }]);
  await page.waitForTimeout(120);
  assert.equal((await read()).x, initial.x, "dead zone drift");
  await touch("touchMove", [{ x, y: y + 78, id: 1 }]);
  await page.waitForFunction(
    (start) => window.soulDemo.snapshot().x > start + 8,
    initial.x,
  );
  const moved = await read();
  assert.ok(Math.abs(moved.y - initial.y) < 1);
  assert.equal(moved.heading, 0, "moving rotated the camera");
  assert.deepEqual(
    await dial.boundingBox(),
    at,
    "drag moved the joystick base",
  );
  const tip = await dial.locator("i").boundingBox();
  assert.ok(Math.abs(tip.y + tip.height / 2 - y - at.height * 0.32) < 2);
  await touch("touchMove", [{ x, y, id: 1 }]);
  await page.waitForTimeout(150);
  const centered = await read();
  await page.waitForTimeout(160);
  assert.equal(
    (await read()).x,
    centered.x,
    "return to initial touch did not stop",
  );
  await touch("touchMove", [{ x, y: y + 78, id: 1 }]);
  const left = { x, y: y + 78, id: 1 },
    right = { x: 180, y: 540, id: 2 };
  await touch("touchStart", [left, right]);
  await touch("touchMove", [left, { ...right, y: 600 }]);
  await page.waitForFunction(() => window.soulDemo.snapshot().heading < -0.25);
  assert.ok(await dial.evaluate((el) => el.classList.contains("held")));
  await touch("touchEnd", []);
  assert.equal(
    await page.evaluate(() => window.fullscreenAttempts),
    0,
    "fullscreen interrupted drag",
  );
  const stopped = await read();
  await page.waitForTimeout(300);
  assert.ok(Math.abs((await read()).x - stopped.x) < 4);
  assert.deepEqual(await dial.boundingBox(), home);
  await page.getByRole("button", { name: "镜头朝北" }).tap();
  await page.waitForFunction(
    () => Math.abs(window.soulDemo.snapshot().heading) < 0.005,
  );
  await touch("touchStart", [{ x, y, id: 1 }]);
  await page.evaluate(() => (window.sampleResize = true));
  await page.setViewportSize({ width: 812, height: 375 });
  await page.waitForFunction(
    () =>
      getComputedStyle(document.querySelector("#play-surface")).transform ===
      "none",
  );
  await page.waitForFunction(() => window.resizedFrames.length > 0);
  assert.ok(
    await page.evaluate(() =>
      window.resizedFrames.every(([r, g, b]) => r + g + b > 50),
    ),
    "blank resized frame",
  );
  assert.ok(!(await dial.evaluate((el) => el.classList.contains("held"))));
  await touch("touchEnd", []);
  const attackBox = await page.locator("#attack").boundingBox();
  const idle = await dial.boundingBox();
  assert.ok(idle.x > 36 && 375 - idle.y - idle.height > 28);
  assert.ok(
    812 - attackBox.x - attackBox.width > 36 &&
      375 - attackBox.y - attackBox.height > 28,
  );
  // Use the right-side viewport, clear of HUD buttons, to reach both poles.
  const swipe = async (from, to) => {
    await touch("touchStart", [{ x: 535, y: from, id: 2 }]);
    await touch("touchMove", [{ x: 535, y: to, id: 2 }]);
    await touch("touchEnd", []);
  };
  // Isolate touch zoom from the tree clearance at the joystick's stopping point.
  await page.evaluate(() => window.soulDemo.setEffect("treeClearance", 0));
  await page.waitForFunction(
    () => Math.abs(window.soulDemo.snapshot().cameraDistance - 149) < 0.01,
  );
  const normalDistance = (await read()).cameraDistance;
  await swipe(250, 216);
  await page.waitForFunction(
    (start) => window.soulDemo.snapshot().cameraDistance < start * 0.8,
    normalDistance,
  );
  await swipe(295, 65);
  await page.waitForFunction(
    () => window.soulDemo.snapshot().pitch === -Math.PI / 2,
  );
  await swipe(65, 295);
  await swipe(65, 295);
  await page.waitForFunction(
    () => window.soulDemo.snapshot().pitch === Math.PI / 2,
  );
  await page.getByRole("button", { name: "镜头朝北" }).tap();
  await page.waitForFunction(() => window.soulDemo.snapshot().pitch === 0.31);
  assert.ok(Math.abs((await read()).cameraDistance - normalDistance) < 0.01);
  await page.evaluate(() => window.soulDemo.setEffect("treeClearance", 1));
  await page.getByRole("button", { name: "观测台" }).tap();
  assert.ok(await page.locator("dialog canvas").isVisible());
  console.log("landscape", JSON.stringify(await read()));
} finally {
  await browser.close();
}
