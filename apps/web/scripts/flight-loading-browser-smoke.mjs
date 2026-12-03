import assert from "node:assert/strict";
import { chromium } from "../../../demo/node_modules/playwright-core/index.mjs";

const site = process.env.DOULUO_URL || "http://127.0.0.1:5188/";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage();
  let requests = 0;
  await page.route("**/flight.bin", (route) => {
    requests++;
    return requests === 1 ? route.abort() : route.continue();
  });
  await page.goto(site, { waitUntil: "domcontentloaded" });
  const result = await page.evaluate(async () => {
    const { loadFlightSpace, readFlightSpace } = await import("/src/world/flight-space.js");
    let failed = false;
    try { await loadFlightSpace(); } catch { failed = true; }
    const started = performance.now();
    const first = loadFlightSpace();
    const concurrent = loadFlightSpace();
    const workerSpace = await first;
    const workerMs = performance.now() - started;
    const directSpace = await readFlightSpace();
    const points = [[0, 0], [10000, 5000], [-50000, 80000], [100000, -100000]];
    return {
      shared: first === concurrent && workerSpace === await loadFlightSpace(),
      failed,
      workerMs,
      same: points.every(([x, z]) => workerSpace.terrain(x, z) === directSpace.terrain(x, z) &&
        workerSpace.clear(x, z, 1000) === directSpace.clear(x, z, 1000)),
      cells: workerSpace.cells.size,
    };
  });
  assert.ok(result.shared, "concurrent requests share one prepared map");
  assert.ok(result.failed && requests >= 2, "failed preparation can be retried");
  assert.ok(result.same && result.cells > 0, "worker preserves terrain and collision data");
  console.log(`Flight map worker ready in ${Math.round(result.workerMs)} ms, ${result.cells} cells.`);
} finally {
  await browser.close();
}
