import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium } from "../../../demo/node_modules/playwright-core/index.mjs";
import { createCraterEvents } from "../src/world/crater-events.js";

const site = process.env.DOULUO_URL || "https://douluo.mryunqi.com/";
const endpoint = process.env.DOULUO_WSS || "wss://dapi.mryunqi.com/alpha/play";
const output = resolve(import.meta.dirname, "../../../artifacts/map-qa");
const x = 1910, z = -187;
await mkdir(output, { recursive: true });

function connect() {
  const socket = new WebSocket(endpoint);
  socket.binaryType = "arraybuffer";
  let resolveJoin, resolveCrater;
  const joined = new Promise((resolve) => { resolveJoin = resolve; });
  const crater = new Promise((resolve) => { resolveCrater = resolve; });
  socket.addEventListener("open", () => {
    const hello = crypto.getRandomValues(new Uint8Array(34));
    hello[0] = 1;
    hello[33] = 6;
    socket.send(hello);
  }, { once: true });
  socket.addEventListener("message", ({ data }) => {
    const packet = new DataView(data);
    if (packet.getUint8(0) === 1) resolveJoin(packet.getUint32(1, true));
    if (packet.getUint8(0) === 6) resolveCrater({
      id: packet.getUint32(1, true), x: packet.getInt32(5, true), z: packet.getInt32(9, true),
      ttl: packet.getUint16(13, true),
    });
  });
  return { socket, joined, crater };
}

async function within(promise) {
  let timeout;
  try {
    return await Promise.race([promise, new Promise((_, reject) => {
      timeout = setTimeout(() => reject(Error("Map event timed out")), 10_000);
    })]);
  } finally { clearTimeout(timeout); }
}

const browser = await chromium.launch({ channel: "chrome", args: [
  "--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--disk-cache-size=1", "--disable-gpu-shader-disk-cache",
] });
let peer, late;
try {
  const page = await browser.newPage({ viewport: { width: 800, height: 420 }, hasTouch: true, isMobile: true });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(new URL("?region=meadow&tools=terrain", site).href, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.getElementById("loading").hidden ||
    document.getElementById("startup-journey")?.dataset.state === "ready", undefined, { timeout: 180_000 });
  const enter = page.getByRole("button", { name: "进入游戏", exact: true });
  if (await enter.isVisible()) await enter.click();
  await page.waitForFunction(() => window.eastGate?.snapshot().online && document.getElementById("loading").hidden,
    undefined, { timeout: 180_000 });
  await page.waitForFunction(() => window.eastGate.terrain.events().length === 0, undefined, { timeout: 15000 });
  const height = await page.evaluate(([x, z]) => window.eastGate.terrain.sample(x, z), [x, z]);
  peer = connect();
  assert.ok(await within(peer.joined));
  await page.locator("#terrain-tool").click();
  const event = await within(peer.crater);
  assert.deepEqual([event.x, event.z], [-24900, 31400]);
  late = connect();
  const replay = await within(late.crater);
  assert.deepEqual([replay.id, replay.x, replay.z], [event.id, event.x, event.z]);
  assert.ok(replay.ttl > 0 && replay.ttl <= event.ttl);
  const model = createCraterEvents({ WORLD: { half: 2450 }, carveGuard: () => 0, restoreSpellScars() {} });
  const seed = model.add({ id: event.id, x, z, at: 0 });
  const pit = await page.waitForFunction(({ id, x, z }) => {
    const terrain = window.eastGate.terrain;
    return terrain.events()[0]?.id === id && {
      seed: terrain.events()[0].seed, height: terrain.sample(x, z),
    };
  }, { id: event.id, x, z }, { timeout: 12000 }).then((handle) => handle.jsonValue());
  assert.equal(pit.seed, seed);
  assert.ok(pit.height < height - 1);
  await page.screenshot({ path: `${output}/live-crater.jpg`, type: "jpeg", quality: 84, timeout: 45000 });
  await page.waitForFunction(({ x, z, height }) =>
    window.eastGate.terrain.events().length === 0 && window.eastGate.terrain.sample(x, z) === height,
  { x, z, height }, { timeout: 16000 });
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ id: event.id, seed, from: height, crater: pit.height, restored: height, replayTtl: replay.ttl }));
} finally {
  late?.socket.close();
  peer?.socket.close();
  await browser.close();
}
