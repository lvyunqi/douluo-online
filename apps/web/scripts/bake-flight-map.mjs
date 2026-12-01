import { writeFile } from "node:fs/promises";
import { chromium } from "../../../demo/node_modules/playwright-core/index.mjs";

const grid = { minX: -48_000, minZ: -16_000, cols: 361, rows: 561, step: 200 };
const url = new URL("?view=assets", process.env.DOULUO_URL || "http://127.0.0.1:5188/");
const browser = await chromium.launch({ channel: "chrome",
  args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: 800, height: 400 } });
  page.on("pageerror", (error) => console.error(error));
  page.on("console", (entry) => { if (entry.type() === "error") console.error(entry.text()); });
  page.on("requestfailed", (request) => console.error(request.url(), request.failure()));
  await page.goto(url.href, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.assetLab?.flightGeometry ||
    document.querySelector("#startup-journey")?.dataset.state === "failed", null, { timeout: 180_000 });
  const { heights, solids, sea } = await page.evaluate((grid) => {
    if (!window.assetLab?.flightGeometry) throw Error(document.querySelector("#loading-message").textContent);
    window.assetLab.setPlaying(false);
    return window.assetLab.flightGeometry(grid);
  }, grid);
  const file = Buffer.alloc(24 + heights.length * 2 + solids.length * 28);
  file.write("DLF1");
  file.writeInt32LE(grid.minX, 4);
  file.writeInt32LE(grid.minZ, 8);
  file.writeUInt16LE(grid.cols, 12);
  file.writeUInt16LE(grid.rows, 14);
  file.writeUInt16LE(grid.step, 16);
  file.writeInt16LE(sea, 18);
  file.writeUInt32LE(solids.length, 20);
  let at = 24;
  for (const height of heights) {
    file.writeInt16LE(height, at);
    at += 2;
  }
  for (const [x, z, hx, hz, yaw, low, high, slab] of solids) {
    file.writeInt32LE(x, at);
    file.writeInt32LE(z, at + 4);
    file.writeUInt16LE(hx, at + 8);
    file.writeUInt16LE(hz, at + 10);
    file.writeFloatLE(yaw, at + 12);
    file.writeInt32LE(low, at + 16);
    file.writeInt32LE(high, at + 20);
    file[at + 24] = slab;
    at += 28;
  }
  await writeFile(new URL("../../../crates/east-gate/map/flight.bin", import.meta.url), file);
  console.log("Flight terrain", { samples: heights.length, solids: solids.length, bytes: file.length });
} finally {
  await browser.close();
}
