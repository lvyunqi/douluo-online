// Uses the same buttons, keys, WebSocket endpoint and CI-built WASM as a player.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { checkMist } from "./check-mist.mjs";
const base = process.env.DEMO_URL ?? "http://127.0.0.1:8080";
const startupOnly = process.argv.includes("--startup");
const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: [
    "--disable-dev-shm-usage",
    "--enable-webgl",
    "--enable-unsafe-swiftshader",
  ],
});
async function play(mode, screenshot) {
  const context = await browser.newContext({
    viewport:
      mode === "online"
        ? { width: 854, height: 480 }
        : { width: 1280, height: 720 },
  });
  const errors = [];
  const enter = async () => {
    const page = await context.newPage();
    page.on("pageerror", (err) => errors.push(err.message));
    page.on("console", (msg) => {
      if (/Shader Error|VALIDATE_STATUS false/.test(msg.text()))
        errors.push(msg.text());
    });
    await page.goto(base + "/?mode=" + mode);
    await page.waitForFunction(
      (m) => window.soulDemo?.snapshot().mode === m,
      mode,
    );
    return page;
  };
  const p = await enter(),
    read = () => p.evaluate(() => window.soulDemo.snapshot());
  let second;
  if (mode === "online" && !startupOnly) {
    second = await enter();
    await p.waitForFunction(() => window.soulDemo.snapshot().visible === 2);
  }
  if (second) {
    const a = (await read()).environment;
    const b = await second.evaluate(
      () => window.soulDemo.snapshot().environment,
    );
    assert.equal(b.source, "server");
    const gap = Math.abs(a.hour - b.hour);
    assert.ok(
      Math.min(gap, 24 - gap) < 0.08,
      "late joiner sees a different sky",
    );
  }
  await p.bringToFront();
  await p.waitForFunction(() =>
    /^\d+$/.test(document.querySelector("#fps").textContent),
  );
  assert.equal(await p.locator("#network").isVisible(), mode === "online");
  if (mode === "online")
    await p.waitForFunction(() =>
      /^\d+$/.test(document.querySelector("#rtt").textContent),
    );
  await p.waitForFunction(() => window.soulDemo.snapshot().firstReadyMs > 0);
  const visual = await read();
  assert.match(visual.renderer, /WebGL2/);
  assert.ok(visual.splats >= 20 && visual.resolution[0] > 470);
  if (!startupOnly) {
    await p.keyboard.press("KeyR");
    await p.waitForFunction(() => window.soulDemo.snapshot().heading > 0.2);
    await p.getByRole("button", { name: "镜头朝北" }).click();
    await p.waitForFunction(
      () => Math.abs(window.soulDemo.snapshot().heading) < 0.005,
    );
  }
  const image = await p.locator("#world").screenshot();
  const rendered = await p.evaluate(async (encoded) => {
    const frame = new Image();
    frame.src = "data:image/png;base64," + encoded;
    await frame.decode();
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 72;
    const g = c.getContext("2d");
    g.drawImage(frame, 0, 0, 128, 72);
    const pixels = g.getImageData(0, 0, 128, 72).data;
    let cyan = 0,
      visible = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i + 1] === 255 && pixels[i + 2] === 255) cyan++;
      if (pixels[i] + pixels[i + 1] + pixels[i + 2] > 20) visible++;
    }
    return visible > pixels.length * 0.2 && cyan / visible < 0.02;
  }, image.toString("base64"));
  assert.ok(rendered, "world missing or clipped to cyan");
  if (screenshot) await p.screenshot({ path: screenshot });
  if (startupOnly) {
    await context.close();
    assert.deepEqual(errors, []);
    console.log(mode, visual.renderer, `ready in ${visual.firstReadyMs} ms`, {
      rttMs: visual.rttMs,
    });
    return;
  }
  if (mode === "training") {
    const frozen = await p.evaluate(async () => {
      const { effects } = soulDemo.snapshot();
      const suppressed = ["wind", "flow", "flames"];
      for (const name of suppressed) soulDemo.setEffect(name, 0);
      soulDemo.setTime({ hour: 9, rate: 1 });
      const nextFrame = () => new Promise(requestAnimationFrame);
      await nextFrame();
      let previous = soulDemo.snapshot().forestLighting.direction[0];
      let frozen = 0;
      for (let frame = 0; frame < 8; frame++) {
        await nextFrame();
        const current = soulDemo.snapshot().forestLighting.direction[0];
        if (current === previous) frozen++;
        previous = current;
      }
      for (const name of suppressed) soulDemo.setEffect(name, effects[name]);
      soulDemo.setTime(null);
      return frozen;
    });
    assert.equal(frozen, 0, "idle renderer skipped advancing sunlight");
    for (const [hour, sign] of [
      [9, 1],
      [15, -1],
    ]) {
      await p.evaluate((hour) => soulDemo.setHour(hour), hour);
      await p.waitForFunction((sign) => {
        const light = soulDemo.snapshot().forestLighting;
        return (
          sign * light.direction[0] > 0.6 &&
          light.strength > 0.5 &&
          light.shaftGain > 0.5 &&
          light.captures > 0
        );
      }, sign);
    }
    await p.evaluate(() => soulDemo.setEffect("sunShafts", 0));
    await p.waitForFunction(
      () => soulDemo.snapshot().forestLighting.shaftGain === 0,
    );
    await p.evaluate(() => {
      soulDemo.setHour(0);
      soulDemo.setEffect("sunShafts", 1);
    });
    await p.waitForFunction(
      () => soulDemo.snapshot().forestLighting.strength < 0.4,
    );
    assert.equal((await read()).forestLighting.shaftGain, 0);
    await p.evaluate(() => soulDemo.setHour(null));
    const assets = await p.evaluate(() => soulDemo.vegetation());
    assert.equal(Object.keys(assets.trees).length, 7);
    assert.equal(Object.keys(assets.herbs).length, 5);
    assert.ok(
      assets.sites.every(
        ([, , floor, id, growth]) =>
          floor > 0 && assets.trees[id] && growth >= 100,
      ),
    );
    const pooled = await p.evaluate(() => {
      const { x, z } = soulDemo.vegetation().spring;
      for (let j = 0; j < 12; j++) soulDemo.waterImpact(x, z);
      return soulDemo.snapshot().waterRipples;
    });
    assert.equal(pooled, 8);
    assert.equal(await p.evaluate(() => soulDemo.waterImpact(308, 208)), false);
    await p.waitForFunction(() => soulDemo.snapshot().waterRipples === 0);
    await p.evaluate(() => soulDemo.setTime({ hour: 0, rate: 0 }));
    await p.waitForFunction(() => soulDemo.snapshot().fireflies === 36);
    await p.evaluate(() => soulDemo.previewFlame());
    await p.waitForFunction(() => soulDemo.snapshot().flameSprites === 2);
    await p.waitForFunction(() => soulDemo.snapshot().flameSprites === 1);
    await p.evaluate(() => soulDemo.setEffect("flames", 0));
    await p.waitForFunction(() => soulDemo.snapshot().flameSprites === 0);
    await p.evaluate(() => {
      soulDemo.setEffect("flames", 1);
      soulDemo.setTime(null);
    });
    await p.waitForFunction(() => soulDemo.snapshot().fireflies === 0);
    await checkMist(p, -3);
  }
  await p.locator("#interact").click();
  await p.getByRole("button", { name: "接取试炼" }).click();
  await p.waitForFunction(() => window.soulDemo.snapshot().phase === 1);
  async function approach(target) {
    await p.keyboard.down("ShiftLeft");
    try {
      // In a shared world the server keeps ticking while a software GPU is busy.
      // Approach in short bursts and use the next snapshot to correct overshoot.
      if (mode === "online") {
        for (let i = 0; i < 16; i++) {
          const gap = target - (await read()).x;
          if (Math.abs(gap) < 13) return;
          const key = gap > 0 ? "KeyD" : "KeyA";
          await p.keyboard.down(key);
          try {
            await p.waitForTimeout(Math.min(230, Math.abs(gap) * 9));
          } finally {
            await p.keyboard.up(key);
          }
          await p.waitForTimeout(230);
        }
        assert.fail(
          "Failed to approach " + target + ": " + JSON.stringify(await read()),
        );
      }
      const key = "KeyD";
      await p.keyboard.down(key);
      try {
        await p.waitForFunction(
          (target) => window.soulDemo.snapshot().x >= target - 12,
          target,
          { timeout: 15000, polling: 20 },
        );
      } finally {
        await p.keyboard.up(key);
      }
    } finally {
      await p.keyboard.up("ShiftLeft");
    }
  }
  await approach(434);
  await p.getByRole("button", { name: /进入雾鹿林地/ }).click();
  await p.waitForFunction(() => window.soulDemo.snapshot().map === "雾鹿林地");
  if (mode === "training") {
    await p.evaluate(() => window.soulDemo.setHour(0));
    await p.waitForFunction(() => window.soulDemo.snapshot().fireflies === 48);
    assert.equal((await read()).environment.night, 1);
    await checkMist(p, 8);
    await p.evaluate(() => window.soulDemo.setHour(12));
    await p.waitForFunction(() => window.soulDemo.snapshot().fireflies === 0);
    assert.equal((await read()).environment.daylight, 1);
    await checkMist(p, 8);
    await p.evaluate(() => window.soulDemo.setHour(null));
  }
  if (second) {
    await second.waitForFunction(
      () => window.soulDemo.snapshot().visible === 1,
    );
    assert.equal((await read()).visible, 1);
    await second.close();
    // Keep software rendering from starving input during the server-timed fight.
    // The training run checks the same lighting passes at full settings.
    await p.evaluate(() => {
      soulDemo.setEffect("sunShafts", 0);
      soulDemo.setEffect("treeShadows", 0);
    });
  }
  await approach(350);
  await p.waitForFunction(() => {
    const s = window.soulDemo.snapshot();
    return s.beastStrandPoints > 0 && s.windAmplitude > 0.3;
  });
  await p.keyboard.down("Space");
  try {
    await p.waitForFunction(
      () => window.soulDemo.snapshot().phase === 2,
      null,
      { timeout: 15000 },
    );
  } catch (error) {
    const { x, y, hp, beastHP, phase, down, pending, fps } = await read();
    throw new Error(
      `${mode} trial did not defeat the beast: ${JSON.stringify({ x, y, hp, beastHP, phase, down, pending, fps })}`,
      { cause: error },
    );
  } finally {
    await p.keyboard.up("Space");
  }
  await p.getByRole("button", { name: /吸收百年魂环/ }).click();
  await p.waitForFunction(() => window.soulDemo.snapshot().phase === 3);
  assert.equal((await read()).beastStrandPoints, 0);
  await p.getByRole("button", { name: "观测台" }).click();
  assert.equal(await p.locator("dialog canvas").count(), 1);
  if (mode === "training") {
    await p
      .locator(".demo-controls summary")
      .filter({ hasText: "单人试炼状态" })
      .click();
    await p.getByLabel("地图", { exact: true }).selectOption("0");
    await p.waitForFunction(() => soulDemo.snapshot().map === "星斗林驿");
    await p.getByLabel("地图", { exact: true }).selectOption("1");
    await p.getByLabel("任务阶段").selectOption("1");
    await p.getByLabel("角色生命").selectOption("5");
    await p.getByLabel("雾鹿生命").selectOption("3");
    const edited = await read();
    assert.deepEqual(
      [edited.map, edited.phase, edited.hp, edited.beastHP],
      ["雾鹿林地", 1, 5, 3],
    );
    await p.getByRole("button", { name: "星夜" }).click();
    await p.waitForFunction(() => soulDemo.snapshot().fireflies === 48);
    await p.evaluate(() => soulDemo.setEffect("fireflies", 0));
    await p.waitForFunction(() => soulDemo.snapshot().fireflies === 0);
    await p.getByRole("button", { name: "恢复世界时间" }).click();
    await p.evaluate(() => soulDemo.setEffect("fireflies", 1));
    const sheet = () =>
      p.locator("dialog canvas").evaluate((c) => c.toDataURL());
    const original = await sheet();
    const download = p.waitForEvent("download");
    await p.getByRole("button", { name: "下载皮肤模板" }).click();
    const template = await download;
    assert.equal(template.suggestedFilename(), "hero-template-v3.png");
    const file = await template.path();
    await p.locator("input[type=file]").setInputFiles({
      name: template.suggestedFilename(),
      mimeType: "image/png",
      buffer: await readFile(file),
    });
    await p.waitForFunction(
      () => window.soulDemo.snapshot().skin === "hero-template-v3.png",
    );
    assert.notEqual(await sheet(), original);
    await p.getByRole("button", { name: "换回潮蓝" }).click();
    await p.waitForFunction(() => window.soulDemo.snapshot().skin === "潮蓝");
    assert.equal(await sheet(), original);
    await p.getByRole("button", { name: "试穿枫衣" }).click();
    await p.waitForFunction(() => window.soulDemo.snapshot().skin === "枫衣");
    assert.notEqual(await sheet(), original);
    await p.getByRole("button", { name: "试穿霜翎" }).click();
    await p.waitForFunction(() => window.soulDemo.snapshot().skin === "霜翎");
    const frost = await sheet();
    assert.notEqual(frost, original);
    await p.getByRole("button", { name: "主角试用高斯泼溅" }).click();
    await p.waitForFunction(() => window.soulDemo.snapshot().heroSplats > 100);
    const pointPreview = await read();
    assert.equal(pointPreview.skinPointBytes, 26 * pointPreview.heroSplats);
    const importSkin = async (path, name) => {
      await p.locator("input[type=file]").setInputFiles(path);
      await p.waitForFunction(
        (n) => window.soulDemo.snapshot().skin === n,
        name,
      );
    };
    await importSkin(
      "apps/web/public/skins/hero-template-v1.png",
      "hero-template-v1.png",
    );
    assert.notEqual(await sheet(), frost);
    await importSkin(
      "apps/web/public/skins/hero-template-v2.png",
      "hero-template-v2.png",
    );
    assert.notEqual(await sheet(), frost);
    await importSkin(
      "apps/web/src/assets/frost-swordswoman.png",
      "frost-swordswoman.png",
    );
    assert.equal(await sheet(), frost);
    await p
      .locator("input[type=file]")
      .setInputFiles("apps/web/src/assets/tide-swordswoman.png");
    await p.waitForFunction(
      () => window.soulDemo.snapshot().skin === "tide-swordswoman.png",
    );
    assert.equal(await sheet(), original);
    await p.getByRole("button", { name: "主角改用像素贴图" }).click();
    await p.waitForFunction(() => window.soulDemo.snapshot().heroSplats === 0);
  }
  await p.getByRole("button", { name: "返回林地" }).click();
  assert.deepEqual(errors, []);
  console.log(mode, JSON.stringify(await read()));
}
try {
  if (startupOnly) {
    await play("training", process.env.DEMO_SCREENSHOT);
    await play("online");
  } else {
    await play(process.env.DEMO_MODE ?? "online", process.env.DEMO_SCREENSHOT);
  }
} finally {
  await browser.close();
}
