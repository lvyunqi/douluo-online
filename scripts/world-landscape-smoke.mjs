import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright-core";

const base = process.env.DEMO_URL ?? "http://127.0.0.1:8080";
const output = process.env.DEMO_ARTIFACTS ?? "artifacts";
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: ["--disable-dev-shm-usage", "--enable-webgl", "--enable-unsafe-swiftshader"],
});
try {
  const errors = [];
  const enter = async (url, options = {}) => {
    const page = await browser.newPage(options);
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (/Shader Error|VALIDATE_STATUS false/.test(message.text()))
        errors.push(message.text());
    });
    await page.goto(url);
    await page.waitForFunction(() => window.soulDemo?.snapshot().firstReadyMs > 0);
    return page;
  };
  const desktop = await enter(base + "/?mode=training", {
    viewport: { width: 1100, height: 620 },
  });
  const read = () => desktop.evaluate(() => soulDemo.snapshot());
  const save = (page, name) =>
    page.screenshot({ path: output + "/world-" + name + ".png" });
  assert.match((await read()).renderer, /WebGL2/);
  assert.equal((await read()).mountainTriangles, 4608);
  await save(desktop, "mountains");
  await desktop.evaluate(() => soulDemo.setEffect("mountains", 0));
  await desktop.waitForFunction(() => soulDemo.snapshot().mountainTriangles === 0);
  await desktop.evaluate(() => soulDemo.setEffect("mountains", 1));

  await desktop.evaluate(() => {
    soulDemo.setHour(9);
    soulDemo.setTrial({ map: 1 });
  });
  await desktop.waitForFunction(() => soulDemo.snapshot().map === "雾鹿林地");
  const waterfall = await desktop.evaluate(() => soulDemo.vegetation().spring);
  assert.equal(waterfall.height, 39);
  assert.equal(waterfall.spray, true);
  await desktop.evaluate(() => soulDemo.setEffect("inflow", 0));
  assert.equal((await read()).effects.inflow, 0);
  await desktop.evaluate(() => {
    soulDemo.setEffect("inflow", 1);
    soulDemo.setHour(9);
  });
  await desktop.getByRole("button", { name: "镜头朝北" }).click();
  await desktop.waitForFunction(() => Math.abs(soulDemo.snapshot().heading) < 0.005);
  await desktop.keyboard.down("KeyD");
  await desktop.waitForFunction(() => soulDemo.snapshot().x >= 455);
  await desktop.keyboard.up("KeyD");
  await desktop.keyboard.down("KeyW");
  await desktop.waitForFunction(() => soulDemo.snapshot().y <= 137);
  await desktop.waitForTimeout(700);
  await desktop.keyboard.up("KeyW");
  const frontCliff = (await read()).y;
  assert.ok(
    frontCliff >= 133 && frontCliff <= 137,
    "cliff collision did not stop at its rock face: " + frontCliff,
  );
  await save(desktop, "waterfall");
  await desktop.keyboard.press("KeyJ");
  await desktop.waitForFunction(
    () => soulDemo.actors().some((actor) => actor.jumpPhase < 0.9),
  );
  await desktop.waitForFunction(() =>
    soulDemo.actors().every((actor) => actor.jumpPhase === 1),
  );
  for (const map of [0, 1]) {
    await desktop.evaluate((map) => soulDemo.setTrial({ map }), map);
    await desktop.waitForTimeout(120);
    assert.equal((await read()).mountainTriangles, 4608);
  }
  const phone = await enter(base + "/?mode=training", {
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  await phone.waitForFunction(() => {
    const { resolution } = soulDemo.snapshot();
    return resolution[0] > resolution[1];
  });
  await save(phone, "phone");
  assert.deepEqual(errors, []);
  console.log("World landscape", {
    waterfall,
    cliffCollisionAt: frontCliff,
    phoneResolution: await phone.evaluate(() => soulDemo.snapshot().resolution),
    screenshots: output,
  });
} finally {
  await browser.close();
}
