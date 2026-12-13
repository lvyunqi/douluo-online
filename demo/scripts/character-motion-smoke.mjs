import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const url = new URL(process.env.DOULUO_LAB_URL || "http://127.0.0.1:48237/");
url.search = "asset=mblab-traveler&movement=motionRoom&view=full";
const browser = await chromium.launch({ channel: "chrome", args: ["--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 680 } });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => {
    if (message.text().includes("THREE.PropertyBinding")) errors.push(message.text());
  });
  await page.goto(url.href, { waitUntil: "domcontentloaded" });
  const id = "mblab-traveler";
  await page.waitForFunction(id => window.assetLab?.inspect(id).metrics.status === "就绪", id, { timeout: 90_000 });
  const result = await page.evaluate(id => {
    assetLab.setPlaying(false);
    assetLab.configure(id, { heading: 0, shoes: "none" });
    assetLab.seek(0);
    const seen = {};
    for (let frame = 0; frame < 510; frame += 3) {
      assetLab.step(3);
      const { clip, gaitHeading, clipTime, outfit, skirtBones, shoes } = assetLab.inspect(id).metrics;
      seen[clip] ??= { gaitHeading, clipTime, outfit, skirtBones, shoes };
    }
    return seen;
  }, id);
  for (const clip of ["idle", "walkStart", "walk", "walkArcLeft", "walkArcRight", "walkStop", "walkRestart", "turnRight", "turnLeft", "run", "runStop"]) {
    const sample = result[clip];
    assert.ok(sample, `Missing ${clip} in ${JSON.stringify(result)}`);
    assert.ok(Number.isFinite(sample.clipTime));
    assert.equal(sample.outfit, "o7218");
    assert.equal(sample.skirtBones, 96);
    assert.equal(sample.shoes, "none");
  }
  assert.ok(result.walkArcLeft.gaitHeading > 0 && result.walkArcLeft.gaitHeading < 54);
  assert.ok(result.walkArcRight.gaitHeading > 27 && result.walkArcRight.gaitHeading < 54);
  assert.ok(result.turnRight.gaitHeading < 27 && result.turnRight.gaitHeading > -63);
  assert.ok(result.turnLeft.gaitHeading > -63 && result.turnLeft.gaitHeading < 27);
  assert.deepEqual(errors, []);
  console.log("Motion Room game rig:", Object.keys(result).join(", "));
} finally {
  await browser.close();
}
