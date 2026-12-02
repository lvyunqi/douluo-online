import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "../../../demo/node_modules/playwright-core/index.mjs";
import { destinations, ORIGIN_X, ORIGIN_Z } from "../src/world/planet/ground-chart.js";
import { settlements } from "../src/world/planet/district-layout.js";
import { harbor } from "../src/world/planet/harbor-layout.js";
import { testGuestPacket } from "./east-gate-probe.mjs";

const site = new URL(process.env.DOULUO_URL || "https://douluo.mryunqi.com/");
site.searchParams.set("account", "1");
const verifyAtlasTravel = process.env.DOULUO_VERIFY_ATLAS_TRAVEL === "1";
const verifyAtlas = process.env.DOULUO_VERIFY_ATLAS ?? (verifyAtlasTravel ? "portrait" : undefined);
const travel = process.env.DOULUO_VERIFY_TRAVEL === "1" ? "xingluo" : process.env.DOULUO_VERIFY_TRAVEL;
const destination = travel && destinations.get(travel);
if (travel) {
  assert.ok(destination, `Unknown destination: ${travel}`);
  site.searchParams.set("region", travel);
}
const endpoint = process.env.DOULUO_WSS || "wss://dapi.mryunqi.com/alpha/play";
const peerAdmission = testGuestPacket(randomBytes(32), destination?.route, 16);
const browserCredential = randomBytes(32);
const output = resolve(import.meta.dirname, "../../../artifacts/map-qa");
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--disk-cache-size=1", "--disable-gpu-shader-disk-cache"],
});
const peer = new WebSocket(endpoint);
peer.binaryType = "arraybuffer";
const keepPeerAlive = setInterval(() => {
  if (peer.readyState === WebSocket.OPEN) peer.send(Uint8Array.of(3, 0, 0));
}, 5000);
let peerId, peerFrames;
peer.addEventListener("open", () => {
  peer.send(peerAdmission);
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

async function enterGame(page) {
  const orientation = page.locator("#startup-orientation");
  if (await orientation.isVisible()) await orientation.tap();
  await page.waitForFunction(() => document.getElementById("loading").hidden ||
    document.getElementById("startup-journey")?.dataset.state === "ready", undefined, { timeout: 180_000 });
  const enter = page.getByRole("button", { name: "进入游戏", exact: true });
  if (await enter.isVisible()) await enter.click();
  await page.waitForFunction(() => window.eastGate?.snapshot().online && document.getElementById("loading").hidden,
    undefined, { timeout: 180_000 });
}

async function openAtlas(page) {
  await page.locator("#planet-link").tap();
  await page.waitForFunction(() => document.querySelector("#game-atlas iframe")?.contentWindow?.planetLab?.snapshot().ready,
    undefined, { timeout: 60_000 });
  return page.frameLocator("#game-atlas iframe");
}

async function teleport(page, id, destination, action) {
  const atlas = await openAtlas(page);
  await atlas.locator("#planet").evaluate((canvas, place) => canvas.ownerDocument.defaultView.planetLab.select(place),
    destination.atlasId ?? destination.id);
  await atlas.locator(action).tap();
  await page.locator("#game-atlas iframe").waitFor({ state: "detached", timeout: 20_000 });
  const expected = [(destination.z - ORIGIN_Z) * 100, (ORIGIN_X - destination.x) * 100];
  const deadline = performance.now() + 10_000;
  while (performance.now() < deadline && !peerFrames.get(id)?.every((axis, i) => axis === expected[i]))
    await delay(100);
  assert.deepEqual(peerFrames.get(id), expected, `Peer position after travel to ${destination.id}`);
  const state = await page.evaluate(() => window.eastGate.snapshot());
  assert.deepEqual([state.position[0], state.position[2]], [destination.x, destination.z]);
  assert.equal(state.id, id);
  assert.equal(state.online, true);
}

async function moveWithStick(page, id) {
  const [start, end] = await page.locator("#world").evaluate((canvas) => {
    const bounds = canvas.getBoundingClientRect();
    const rotated = canvas.parentElement.classList.contains("landscape-fallback");
    return [0.29, 0.12].map((fraction) => {
      const x = canvas.clientWidth * fraction;
      const y = canvas.clientHeight * 0.48;
      return rotated ? { x: bounds.right - y, y: bounds.top + x } : { x: bounds.left + x, y: bounds.top + y };
    });
  });
  const [x, z] = peerFrames.get(id);
  const input = await page.context().newCDPSession(page);
  try {
    await input.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [start] });
    await page.locator("#stick.active").waitFor({ timeout: 5000 });
    await input.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [end] });
    await page.waitForFunction(({ id, x, z }) => window.eastGate.snapshot().players.some((p) =>
      p.id === id && Math.hypot(p.x * 100 - x, p.z * 100 - z) > 25), { id, x, z }, { timeout: 10_000 });
  } finally {
    await input.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await input.detach();
  }
  await page.locator("#stick.active").waitFor({ state: "detached", timeout: 5000 });
}

try {
  const page = await browser.newPage({
    viewport: verifyAtlas === "portrait" ? { width: 390, height: 844 } : { width: 844, height: 390 },
    isMobile: true, hasTouch: true, deviceScaleFactor: verifyAtlas ? 3 : 1,
  });
  const errors = [];
  // The browser follows the same account transport as production. Keep the test token in Node.
  await page.route("**/api/v1/characters/play-ticket", (route) =>
    route.fulfill({ json: { secret: browserCredential.toString("hex") } }));
  await page.routeWebSocket("**/alpha/play", (socket) => {
    const server = socket.connectToServer();
    let first = true;
    socket.onMessage((message) => {
      if (first) {
        first = false;
        const packet = Buffer.from(message);
        assert.equal(packet[0], 14);
        server.send(Buffer.from(testGuestPacket(browserCredential, packet[33])));
      } else server.send(message);
    });
  });
  let topNavigations = 0, gameSockets = 0;
  page.on("framenavigated", (frame) => { if (frame === page.mainFrame()) topNavigations++; });
  page.on("websocket", (socket) => { if (new URL(socket.url()).pathname === "/alpha/play") gameSockets++; });
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("response", (response) => { if (response.status() >= 400) errors.push(response.url()); });
  await page.goto(site.href, { waitUntil: "domcontentloaded" });
  assert.equal(await page.locator("#load-progress").count(), 1);
  await enterGame(page);
  assert.ok(peerId);
  await page.waitForFunction((id) => window.eastGate.snapshot().players.some((player) => player.id === id), peerId);
  const player = await page.evaluate(() => window.eastGate.snapshot());
  assert.notEqual(player.id, peerId);
  assert.ok(peerFrames.has(player.id));
  if (verifyAtlas) {
    const url = page.url();
    const fullscreen = () => page.evaluate(() => Boolean(document.fullscreenElement));
    assert.equal(await fullscreen(), true);
    const atlas = await openAtlas(page);
    assert.equal(await atlas.locator("h1").textContent(), "斗罗星");
    await atlas.locator("#atlas-player").waitFor({ state: "visible" });
    const marker = await atlas.locator("#atlas-player").evaluate((node) =>
      node.ownerDocument.defaultView.planetLab.snapshot().player);
    assert.deepEqual([marker.x, marker.z], [player.position[0], player.position[2]]);
    const canvasState = await atlas.locator("#planet").evaluate((canvas) => {
      const pixels = canvas.getContext("2d");
      return {
        layout: [canvas.clientWidth, canvas.clientHeight],
        buffer: [canvas.width, canvas.height],
        centerAlpha: pixels?.getImageData(canvas.width >> 1, canvas.height >> 1, 1, 1).data[3],
      };
    });
    assert.deepEqual(canvasState.layout, [844, 390]);
    assert.deepEqual(canvasState.buffer, [1266, 585]);
    assert.ok(canvasState.centerAlpha > 240, "the mobile atlas must present the planet in the center of its canvas");
    await atlas.locator("#globe").tap();
    assert.equal(await atlas.locator("#city-name").textContent(), "斗罗星");
    assert.equal(page.url(), url);
    assert.equal(await fullscreen(), true);
    await page.locator("#close-atlas").tap();
    assert.equal(await page.locator("#game-atlas iframe").count(), 0);
    assert.equal(await fullscreen(), true);
    assert.equal(await page.evaluate(() => window.eastGate.snapshot().id), player.id);
  }
  const start = peerFrames.get(peerId);
  if (destination) {
    assert.deepEqual(start, [(destination.z - ORIGIN_Z) * 100, (ORIGIN_X - destination.x) * 100]);
    assert.deepEqual([player.geography.east, player.geography.north], [destination.east, destination.north]);
    assert.equal(new URL(page.url()).searchParams.has("region"), false);
    const atlasId = destination.atlasId ?? travel;
    assert.equal(player.district?.id, settlements.find(({ id }) => id === atlasId)?.id);
    assert.equal(await page.locator("#planet-link").getAttribute("href"), `/planet.html?place=${atlasId}`);
  }
  if (travel !== "dongyang-harbor") {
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
  }
  if (travel === "xingluo") {
    const wallStart = start[0] + 700;
    const wallEnd = start[0] + 900;
    const towardHouse = setInterval(() => peer.send(Uint8Array.of(2, 127, 0)), 120);
    try {
      await page.waitForFunction(({ id, wallStart }) => window.eastGate.snapshot().players.some(
        (p) => p.id === id && Math.round(p.x * 100) >= wallStart), { id: peerId, wallStart }, { timeout: 20_000 });
      await page.waitForTimeout(1800);
      const stop = peerFrames.get(peerId);
      assert.ok(stop[0] >= wallStart && stop[0] < wallEnd, `wall crossing: ${stop}`);
    } finally {
      clearInterval(towardHouse);
      peer.send(Uint8Array.of(2, 0, 0));
    }
  }
  if (travel === "dongyang-harbor") {
    assert.equal(player.position[1], harbor.quay.top);
    const limit = start[1] - (harbor.pier.end - harbor.arrival) * 100;
    const towardSea = setInterval(() => peer.send(Uint8Array.of(2, 0, 129)), 120);
    try {
      await page.waitForFunction(({ id, limit }) => window.eastGate.snapshot().players.some(
        (p) => p.id === id && p.z * 100 < limit + 135,
      ), { id: peerId, limit }, { timeout: 20_000 });
      await page.waitForTimeout(900);
      const stop = peerFrames.get(peerId);
      assert.equal(stop[0], start[0]);
      assert.ok(stop[1] >= limit + 65 && stop[1] < limit + 100, `Pier rail crossing: ${stop}`);
    } finally {
      clearInterval(towardSea);
      peer.send(Uint8Array.of(2, 0, 0));
    }
  }
  if (travel === "haotian-falls") {
    assert.equal(player.cascade.meshes, 5);
    assert.equal(player.terrain.footingSize, 80);
    assert.deepEqual([player.initialTerrainFocus[0], player.initialTerrainFocus[2]], [destination.x, destination.z]);
    assert.equal(await page.locator("#navigation-hud .hud-tracker .tt").textContent(), "昊天飞瀑");
  }
  if (verifyAtlasTravel) {
    const url = page.url();
    const navigationCount = topNavigations, socketCount = gameSockets;
    assert.ok(socketCount > 0);
    const first = destinations.get("xingluo");
    const last = destinations.get("haotian-falls");
    for (const [target, action] of [[first, "#enter-region"], [last, "#enter-falls"]]) {
      await teleport(page, player.id, target, action);
      assert.equal(page.url(), url);
      assert.equal(topNavigations, navigationCount);
      assert.equal(gameSockets, socketCount);
      assert.equal(await page.evaluate(() => Boolean(document.fullscreenElement) && document.getElementById("loading").hidden), true);
      if (target === first) await moveWithStick(page, player.id);
    }
    await page.waitForFunction(() => window.eastGate.snapshot().cascade.meshes === 5, undefined, { timeout: 15_000 });
    assert.equal(await page.locator("#navigation-hud .hud-tracker .tt").textContent(), last.name);
    await page.reload({ waitUntil: "domcontentloaded" });
    await enterGame(page);
    const returned = await page.evaluate(() => window.eastGate.snapshot());
    assert.equal(returned.id, player.id);
    assert.deepEqual([returned.position[0], returned.position[2]], [last.x, last.z]);
  }
  await page.waitForFunction(() => window.eastGate.snapshot().rtt > 0, undefined, { timeout: 45_000 });
  await page.screenshot({ path: `${output}/${travel ? `live-${travel}-phone` : "live-phone"}.jpg`, type: "jpeg", quality: 88, timeout: 45000 });
  assert.deepEqual(errors, []);
  assert.deepEqual(player.errors, []);
  if (travel) {
    await page.reload({ waitUntil: "domcontentloaded" });
    await enterGame(page);
    const returned = await page.evaluate(() => window.eastGate.snapshot());
    assert.equal(returned.id, player.id);
    assert.deepEqual(returned.geography, player.geography);
    assert.deepEqual([returned.initialTerrainFocus[0], returned.initialTerrainFocus[2]], [destination.x, destination.z]);
    assert.equal(returned.terrain.footingSize, 80);
  }
  console.log(JSON.stringify({ client: player.id, peer: peerId, mobile: true, grass: player.flora.grassTriangles }));
} finally {
  clearInterval(keepPeerAlive);
  peer.close();
  await browser.close();
}
