import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "../../../demo/node_modules/playwright-core/index.mjs";

// Keep the world, outfits, camera, rendering resolution and echo delay fixed.
// Only the game socket is simulated. This never admits guests to a live realm.
const url = new URL(process.env.DOULUO_URL ?? "http://127.0.0.1:4173/");
url.searchParams.set("quality", "low");
const self = 10000000;
let count = 0, distant = false, ticker, seq = 0, tick = 0;
const browser = await chromium.launch({ channel: "chrome", args: ["--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: 800, height: 450 }, deviceScaleFactor: 1 });
  await page.routeWebSocket(url => url.pathname === "/alpha/play", socket => {
    const sendFrame = () => {
      const frame = Buffer.alloc(7 + (1 + count) * 12);
      frame[0] = 8;
      frame.writeUInt32LE(tick += 3, 1);
      frame.writeUInt16LE(seq, 5);
      frame.writeUInt32LE(self, 7);
      for (let i = 0; i < count; i++) {
        const at = 19 + i * 12;
        frame.writeUInt32LE(self + i + 1, at);
        frame.writeInt32LE((i - 2) * 110 + Math.round(45 * Math.sin(tick / 12 + i)), at + 4);
        frame.writeInt32LE((distant ? 18000 : 180) + (i % 2) * 100, at + 8);
      }
      socket.send(frame);
    };
    socket.onMessage(data => {
      const packet = Buffer.from(data);
      if (packet[0] === 7) {
        const hello = Buffer.of(1, 0, 0, 0, 0);
        hello.writeUInt32LE(self, 1);
        socket.send(hello);
        socket.send(Buffer.of(11, 1));
        sendFrame();
        ticker = setInterval(sendFrame, 100);
      } else if (packet[0] === 8) seq = packet.readUInt16LE(1);
      else if (packet[0] === 3) setTimeout(() => socket.send(packet), 40);
    });
    socket.onClose(() => clearInterval(ticker));
  });
  await page.goto(url.href, { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "进入游戏", exact: true }).click({ timeout: 180000 });
  await page.waitForFunction(() => window.eastGate?.snapshot().online);
  for (const population of [1, 6, 1]) {
    count = population - 1;
    await page.waitForFunction(n => eastGate.snapshot().players.length === n, population);
    await delay(3200);
    const result = await page.evaluate(async () => {
      const intervals = [], echoes = [];
      // Time each matching echo on the same socket as movement.
      const sent = WebSocket.prototype.send;
      let socket;
      const probes = new Map();
      const onReply = event => {
        const data = event.data;
        if (!(data instanceof ArrayBuffer) || data.byteLength !== 3 || new Uint8Array(data)[0] !== 3) return;
        const id = new DataView(data).getUint16(1, true);
        if (probes.has(id)) echoes.push(performance.now() - probes.get(id));
        probes.delete(id);
      };
      WebSocket.prototype.send = function (packet) {
        if (packet[0] === 3) {
          if (!socket) { socket = this; socket.addEventListener("message", onReply); }
          probes.set(packet[1] + packet[2] * 256, performance.now());
        }
        return sent.call(this, packet);
      };
      const before = eastGate.snapshot();
      let start, previous;
      try {
        await new Promise(resolve => requestAnimationFrame(function sample(t) {
          start ??= t;
          if (previous !== undefined) intervals.push(t - previous);
          previous = t;
          if (t - start < 18000) requestAnimationFrame(sample);
          else resolve();
        }));
      } finally {
        WebSocket.prototype.send = sent;
        socket?.removeEventListener("message", onReply);
      }
      const after = eastGate.snapshot();
      function quantiles(samples) {
        samples.sort((a, b) => a - b);
        const at = q => Math.round(samples[Math.ceil(samples.length * q) - 1]);
        return { count: samples.length, median: at(.5), p95: at(.95) };
      }
      return { players: after.players.length, frameMs: quantiles(intervals), rttMs: quantiles(echoes),
        gpu: after.gpu.renderer, size: after.renderSize, before: before.peerAnimation, after: after.peerAnimation,
        allUpdated: after.players.filter(p => p.id !== after.id).every(p => p.visible && p.lastPoseAt > start) };
    });
    assert.equal(result.players, population);
    assert.ok(result.rttMs.count >= 4);
    console.log(JSON.stringify(result));
    if (population === 6 && result.after) {
      assert.equal(result.allUpdated, true, "All five visible rigs should receive poses");
      assert.equal(result.after.mounts, 5);
      distant = true;
      await page.waitForFunction(() => eastGate.snapshot().peerAnimation.visible === 0);
      const stopped = await page.evaluate(() => eastGate.snapshot().peerAnimation.poses);
      await delay(650);
      assert.equal(await page.evaluate(() => eastGate.snapshot().peerAnimation.poses), stopped);
      distant = false;
      await page.waitForFunction(() => eastGate.snapshot().peerAnimation.visible === 5);
      assert.equal(await page.evaluate(() => eastGate.snapshot().peerAnimation.mounts), 5);
    }
  }
} finally {
  clearInterval(ticker);
  await browser.close();
}
