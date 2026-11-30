import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium } from "../../../demo/node_modules/playwright-core/index.mjs";

const site = process.env.DOULUO_URL || "https://douluo.mryunqi.com/";
const endpoint = process.env.DOULUO_WSS || "wss://dapi.mryunqi.com/alpha/play";
const output = resolve(import.meta.dirname, "../../../artifacts/map-qa");
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--disk-cache-size=1", "--disable-gpu-shader-disk-cache"],
});
const peer = new WebSocket(endpoint);
peer.binaryType = "arraybuffer";
let peerId, peerFrames;
peer.addEventListener("open", () => {
  const key = crypto.getRandomValues(new Uint8Array(33));
  key[0] = 1;
  peer.send(key);
}, { once: true });
peer.addEventListener("message", ({ data }) => {
  const view = new DataView(data);
  if (view.getUint8(0) === 1) peerId = view.getUint32(1, true);
  if (view.getUint8(0) === 2) {
    peerFrames = new Map();
    for (let at = 1; at < view.byteLength; at += 12)
      peerFrames.set(view.getUint32(at, true), [view.getInt32(at + 4, true), view.getInt32(at + 8, true)]);
  }
});

try {
  const page = await browser.newPage({
    viewport: { width: 844, height: 390 },
    isMobile: true, hasTouch: true, deviceScaleFactor: 1,
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("response", (response) => { if (response.status() >= 400) errors.push(response.url()); });
  await page.goto(site, { waitUntil: "domcontentloaded" });
  assert.equal(await page.locator("#load-progress").count(), 1);
  await page.waitForFunction(() => window.eastGate?.snapshot().online && document.getElementById("loading").hidden,
    undefined, { timeout: 180_000 });
  assert.ok(peerId);
  await page.waitForFunction((id) => window.eastGate.snapshot().players.some((player) => player.id === id), peerId);
  const player = await page.evaluate(() => window.eastGate.snapshot());
  assert.notEqual(player.id, peerId);
  assert.ok(peerFrames.has(player.id));
  const start = peerFrames.get(peerId);
  const bearing = start[0] <= 0 ? 255 : start[0] === 130 ? 300 : 285;
  const angle = bearing * Math.PI / 180;
  const move = process.env.DOULUO_EXTENDED_MAP
    ? Uint8Array.of(2, Math.round(Math.cos(angle) * 127), Math.round(Math.sin(angle) * 127))
    : Uint8Array.of(2, 127, 0);
  const advance = setInterval(() => peer.send(move), 120);
  try {
    const expanded = Boolean(process.env.DOULUO_EXTENDED_MAP);
    await page.waitForFunction(({ id, x, expanded }) => window.eastGate.snapshot().players.some(
      (p) => p.id === id && (expanded ? p.z < -22.5 : p.x > x),
    ), { id: peerId, x: start[0] / 100 + 0.3, expanded }, { timeout: 45_000 });
  } finally {
    clearInterval(advance);
    peer.send(Uint8Array.of(2, 0, 0));
  }
  await page.waitForFunction(() => window.eastGate.snapshot().rtt > 0, undefined, { timeout: 45_000 });
  await page.screenshot({ path: `${output}/live-phone.jpg`, type: "jpeg", quality: 88, timeout: 45000 });
  assert.deepEqual(errors, []);
  assert.deepEqual(player.errors, []);
  console.log(JSON.stringify({ client: player.id, peer: peerId, mobile: true, grass: player.flora.grassTriangles }));
} finally {
  peer.close();
  await browser.close();
}
