import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const base = process.env.DEMO_URL ?? "http://127.0.0.1:48177";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--disable-dev-shm-usage", "--enable-webgl", "--enable-unsafe-swiftshader"],
});
const errors = [];
function observe(page) {
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (/Shader Error|VALIDATE_STATUS false/.test(message.text()))
      errors.push(message.text());
  });
}
async function showMap(page, map) {
  return page.evaluate(async (target) => {
    soulDemo.setTrial({ map: target });
    await new Promise((paint) => requestAnimationFrame(() => requestAnimationFrame(paint)));
    return soulDemo.snapshot();
  }, map);
}
try {
  const page = await browser.newPage({ viewport: { width: 864, height: 480 } });
  observe(page);
  let wasmRequests = 0;
  // Also exercise static hosts that advertise WASM as a generic binary.
  await page.route("**/*.wasm", async (route) => {
    wasmRequests++;
    await route.fulfill({ response: await route.fetch(), contentType: "application/octet-stream" });
  });
  await page.goto(base + "/?mode=training");
  await page.waitForFunction(() => soulDemo.snapshot().firstReadyMs > 0);
  assert.match(await page.evaluate(() => soulDemo.snapshot().renderer), /WebGL2/);
  await page.evaluate(() => soulDemo.setHour(11));
  const first = await showMap(page, 1);
  assert.ok(first.gpuResources.geometries && first.gpuResources.textures);
  assert.ok(first.splats > 0);
  const warm = await showMap(page, 0);
  let current = warm;
  for (let i = 0; i < 3; i++) {
    const forest = await showMap(page, 1);
    assert.equal(forest.map, first.map);
    current = await showMap(page, 0);
    assert.equal(current.map, warm.map);
    assert.equal(current.cachedChunks, 1);
  }
  for (const metric of ["geometries", "textures", "programs"])
    assert.equal(current.gpuResources[metric], warm.gpuResources[metric], metric);

  await page.evaluate(() => soulDemo.setTrial({ map: 1, hp: 1, phase: 2 }));
  await page.locator("#mode").click();
  await page.getByRole("button", { name: "单人试炼", exact: true }).click();
  await page.waitForFunction(() => {
    const state = soulDemo.snapshot();
    return state.hp === 5 && state.phase === 0 && state.map === "星斗林驿";
  });
  assert.equal(wasmRequests, 1);
  await page.close();

  const fallback = await browser.newPage({ viewport: { width: 864, height: 480 } });
  observe(fallback);
  await fallback.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
      return type === "webgl2" ? null : getContext.call(this, type, ...rest);
    };
  });
  await fallback.goto(base + "/?mode=training");
  await fallback.waitForFunction(() => soulDemo.snapshot().firstReadyMs > 0);
  for (const map of [1, 0, 1, 0]) {
    const state = await showMap(fallback, map);
    assert.equal(state.renderer, "Canvas 2D");
    assert.equal(state.map, map ? first.map : warm.map);
    assert.ok(state.cachedChunks > 0);
  }
  assert.deepEqual(errors, []);
  console.log("Douluo WebGL2 map lifecycle, stable GPU resources, WASM reuse and Canvas 2D fallback passed.", current.gpuResources);
} finally {
  await browser.close();
}
