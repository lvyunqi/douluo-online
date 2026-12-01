import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "../../../demo/node_modules/playwright-core/index.mjs";

// Run against a built frontend served by Vite preview, or an explicit test URL.
const site = process.env.DOULUO_URL || "http://127.0.0.1:4173/";
const saved = new Map();
const defaultSettings = Buffer.alloc(14);
const key = "ab".repeat(32);
const testGuest = 10000001;
let pingDelay = 0;
let writes = 0;

function mockGuestSocket(socket) {
  let credential;
  let id;
  let tick = 0;
  let ack = 0;
  let pong;
  socket.onClose(() => clearTimeout(pong));
  function snapshot() {
    const frame = Buffer.alloc(19);
    frame[0] = 8;
    frame.writeUInt32LE(tick++, 1);
    frame.writeUInt16LE(ack, 5);
    frame.writeUInt32LE(id, 7);
    socket.send(frame);
  }
  socket.onMessage((message) => {
    const packet = Buffer.from(message);
    if (packet[0] === 7) {
      credential = packet.subarray(1, 33).toString("hex");
      id = credential === key ? testGuest : testGuest + 1;
      const welcome = Buffer.from([1, 0, 0, 0, 0]);
      welcome.writeUInt32LE(id, 1);
      socket.send(welcome);
      socket.send(Buffer.from([10, 1]));
      socket.send(Buffer.from([11, 1]));
      socket.send(Buffer.concat([Buffer.of(12), saved.get(credential) ?? defaultSettings]));
      snapshot();
    } else if (packet[0] === 12) {
      assert.equal(packet.length, 17);
      writes++;
      saved.set(credential, Buffer.from(packet.subarray(3)));
      socket.send(Buffer.of(12, packet[1], packet[2], 0));
    } else if (packet[0] === 3) {
      pong = setTimeout(() => socket.send(packet), pingDelay);
    } else if (packet[0] === 8) {
      ack = packet.readUInt16LE(1);
      snapshot();
    }
  });
}

async function enterGame(page) {
  await page.goto(site, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => ["ready", "failed"].includes(document.getElementById("startup-journey").dataset.state),
    undefined, { timeout: 180_000 });
  assert.equal(await page.locator("#startup-journey").getAttribute("data-state"), "ready",
    await page.locator("#loading-message").textContent());
  const enter = page.getByRole("button", { name: "进入游戏", exact: true });
  await enter.click();
  await page.waitForFunction(() => window.eastGate?.snapshot().online);
}

async function openVideo(page) {
  await page.locator("#game-menu-toggle").click();
  await page.locator("#open-settings").click();
  await page.locator("#settings-video").waitFor();
}

async function selected(page, field) {
  return page.locator(`input[name="video-${field}"]:checked + span`).textContent();
}

async function choose(page, field, option) {
  await page.locator(`label:has(input[name="video-${field}"])`, { hasText: option }).click();
}

async function waitForSaved(credential, expect) {
  const deadline = Date.now() + 10_000;
  while (!expect(saved.get(credential)) && Date.now() < deadline) await delay(25);
  assert.ok(expect(saved.get(credential)), "Expected settings did not reach the guest server");
}

async function assertManualRendering(page) {
  await page.waitForFunction(() => {
    const canvas = document.getElementById("world");
    const { quality, renderFeatures, videoEffects } = window.eastGate.snapshot();
    return !quality.auto && canvas.width === Math.floor(canvas.clientWidth / 2) &&
      videoEffects.antialiasing === "fxaa" && renderFeatures.bloom === false;
  });
}

const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"],
});
try {
  const context = await browser.newContext({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1 });
  context.setDefaultTimeout(30_000);
  await context.routeWebSocket((url) => url.pathname === "/alpha/play", mockGuestSocket);
  await context.addInitScript((credential) => {
    localStorage.setItem("douluo.east-gate.guest.v1", credential);
    const requestFrame = window.requestAnimationFrame.bind(window);
    let realTime, sampleTime;
    window.requestAnimationFrame = (callback) => requestFrame((now) => {
      if (now !== realTime) {
        sampleTime = window.videoSmokeFrameMs ? (sampleTime ?? now) + window.videoSmokeFrameMs : now;
        realTime = now;
      }
      callback(sampleTime);
    });
  }, key);

  const page = await context.newPage();
  page.on("pageerror", (error) => console.error(error));
  page.on("console", (message) => {
    if (message.type() === "error") console.error(message.text());
  });
  await enterGame(page);
  await openVideo(page);
  assert.equal(await selected(page, "preset"), "自动");
  await choose(page, "preset", "高清");
  await choose(page, "resolution", "50%");
  await choose(page, "antialiasing", "FXAA");
  await choose(page, "bloom", "关闭");
  await waitForSaved(key, (value) => value?.[0] === 3 && value[1] === 1 && value[2] === 2 && value[12] === 1);
  await page.getByText("画质设置已保存", { exact: true }).waitFor();
  await assertManualRendering(page);

  await page.evaluate(() => localStorage.clear());
  await enterGame(page);
  assert.equal(await page.evaluate(() => window.eastGate.snapshot().id), testGuest);
  await openVideo(page);
  assert.equal(await selected(page, "preset"), "高清");
  assert.equal(await selected(page, "resolution"), "50%");
  assert.equal(await selected(page, "antialiasing"), "FXAA");
  assert.equal(await selected(page, "bloom"), "关闭");
  await assertManualRendering(page);

  // Keep frame sampling deterministic while independently delaying ping replies.
  pingDelay = 420;
  await page.evaluate(() => { window.videoSmokeFrameMs = 1000 / 60; });
  await choose(page, "preset", "自动");
  await waitForSaved(key, (value) => value?.[0] === 0);
  await page.waitForFunction(() => window.eastGate.snapshot().rtt >= 400);
  assert.equal(await page.evaluate(() => window.eastGate.snapshot().quality.level), 0);
  const beforeSlowFrames = writes;
  await page.evaluate(() => { window.videoSmokeFrameMs = 120; });
  await page.waitForFunction(() => {
    const { auto, level } = window.eastGate.snapshot().quality;
    return auto && level === 4;
  });
  assert.equal(writes, beforeSlowFrames, "An automatic FPS adjustment must not overwrite the saved preference");
  assert.deepEqual(await page.evaluate(() => window.eastGate.snapshot().errors), []);
} finally {
  await browser.close();
}
console.log("Guest settings round trip, real drawing-buffer resizing, and FPS-only automatic quality passed.");
