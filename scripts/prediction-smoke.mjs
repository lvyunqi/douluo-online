import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({ viewport: { width: 720, height: 430 } });
  let hold = false,
    received = 0;
  const queued = [],
    errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (e) => {
    if (e.type() === "error" && /shader|WebGLProgram/i.test(e.text()))
      errors.push(e.text());
  });
  await page.routeWebSocket(/\/play\?v=2/, (client) => {
    const server = client.connectToServer();
    server.onMessage((bytes) => {
      if (hold) queued.push(() => client.send(bytes));
      else client.send(bytes);
      received++;
    });
  });
  await page.goto(
    (process.env.DEMO_URL ?? "http://127.0.0.1:8080") + "/?mode=online&dev=1",
  );
  await page.waitForFunction(
    () => window.soulDemo?.snapshot().mode === "online",
  );
  const read = () => page.evaluate(() => window.soulDemo.snapshot());
  const initial = await read();
  assert.match(initial.renderer, /WebGL2/);
  await page.waitForFunction(
    () => window.soulDemo.snapshot().clothSplats > 100,
  );
  hold = true;
  await page.keyboard.down("KeyD");
  await page.waitForTimeout(300);
  await page.waitForFunction(
    (x) => {
      const s = window.soulDemo.snapshot();
      return (
        s.displayX > x + 5 &&
        s.pending >= 3 &&
        Math.abs(s.hairTip) > 0.01 &&
        Math.abs(s.skirtHem) > 0.005 &&
        s.bodyYaw > 0.05
      );
    },
    initial.x,
    { timeout: 5000 },
  );
  await page.keyboard.up("KeyD");
  const unconfirmed = await read();
  assert.equal(unconfirmed.x, initial.x);
  assert.ok(queued.length > 0, "expected real snapshots in delay buffer");
  hold = false;
  for (const release of queued.splice(0)) release();
  await page.waitForFunction(() => {
    const s = window.soulDemo.snapshot();
    return (
      s.pending === 0 &&
      s.ack > 0 &&
      Math.abs(s.x - s.displayX) <= 1 / 16 &&
      Math.abs(s.hairTip) < 0.004 &&
      Math.abs(s.skirtHem) < 0.004
    );
  });
  const stopped = await read();
  assert.ok(stopped.x >= unconfirmed.displayX - 1 / 16);
  await page.keyboard.press("KeyR");
  await page.waitForFunction(() => window.soulDemo.snapshot().heading > 0.24);
  assert.ok(
    Math.abs((await read()).bodyYaw - stopped.bodyYaw) < 0.01,
    "orbit changed character heading",
  );
  assert.deepEqual(errors, []);
  console.log(
    JSON.stringify({
      startX: initial.x,
      authorityWhileHeld: unconfirmed.x,
      displayWhileHeld: unconfirmed.displayX,
      pendingWhileHeld: unconfirmed.pending,
      settledX: stopped.x,
      settledDisplayX: stopped.displayX,
      ack: stopped.ack,
      received,
    }),
  );
} finally {
  await browser.close();
}
