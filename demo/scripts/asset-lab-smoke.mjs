import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright-core";
import { GALE_WOLF_ACTIONS } from "../../apps/web/src/world/soul-beasts/gale-wolf-actions.js";

const url = process.env.ASSET_LAB_URL ?? "http://127.0.0.1:48179/";
const output = process.env.ASSET_LAB_SHOTS;
const errors = [];
const browser = await chromium.launch({
  channel: "chrome", args: ["--enable-unsafe-swiftshader", "--disk-cache-size=1", "--disable-gpu-shader-disk-cache"],
});

async function ready(options, path = url) {
  const page = await browser.newPage(options);
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error" || /GL_INVALID|WebGL: INVALID|Shader Error/.test(message.text()))
      errors.push(message.text());
  });
  await page.goto(String(path), { waitUntil: "domcontentloaded", timeout: 90_000 });
  await page.waitForFunction(() => window.assetLab, undefined, { timeout: 90_000 });
  await page.evaluate(() => assetLab.setPlaying(false));
  return page;
}

async function shot(page, name) {
  if (output) await page.screenshot({ path: `${output}/${name}.png` });
}

try {
  if (output) await mkdir(output, { recursive: true });
  const page = await ready({ viewport: { width: 1440, height: 900 } });
  const initial = await page.evaluate(() => ({
    webgl2: document.querySelector("#view").getContext("webgl2") instanceof WebGL2RenderingContext,
    catalog: assetLab.catalog(), state: assetLab.snapshot(),
  }));
  assert.equal(initial.webgl2, true);
  assert.equal(initial.state.version, 1);
  assert.equal(initial.state.view, "gallery");
  assert.equal(await page.evaluate(() => performance.getEntriesByType("resource").some((entry) => /\.glb$/.test(entry.name))), false);
  assert.equal(await page.evaluate(() => performance.getEntriesByType("resource").some((entry) => {
    const url = new URL(entry.name);
    return /\/avatar-(ginkgo|hanfu|academy)[^/]*\.png$/.test(url.pathname) && !url.searchParams.has("import");
  })), false);
  assert.ok(initial.state.gallery.triangles > 100);
  assert.equal(new Set(initial.catalog.map(({ id }) => id)).size, initial.catalog.length);
  for (const id of ["avatar-modular", "avatar-turnaround-gaussian", "hero-female", "hero-male", "hero-rig", "sprite-flame", "sprite-atlas", "tree-oak", "terrain-waterfall", "fx-gaussian", "physics-jump"])
    assert.ok(initial.catalog.some((item) => item.id === id), id);
  await shot(page, "asset-lab-gallery");
  await page.getByRole("searchbox").fill("骨骼");
  assert.equal(await page.locator("#assets button").count(), 5);
  await page.locator("#category").selectOption("精灵");
  assert.equal(await page.getByText("没有匹配的资产").count(), 1);
  await page.getByRole("searchbox").fill("");
  assert.equal(await page.locator("#assets button").count(), 3);
  await page.locator("#category").selectOption("");
  await page.locator('[data-id="hero-rig"]').click();
  assert.equal(await page.locator("#selection").textContent(), "主角骨骼");
  await page.getByLabel("动作", { exact: true }).selectOption("run");
  await page.getByLabel("角色表面").selectOption("hybrid");
  await page.getByLabel("挂点标记").selectOption("leftHand");
  await page.locator("#timeline").fill("0.8");
  await page.locator("#timeline").press("Tab");
  const rig = await page.evaluate(() => assetLab.inspect("hero-rig"));
  assert.equal(rig.values.bones, true);
  assert.equal(rig.values.socket, "leftHand");
  assert.equal(rig.metrics.action, "run");
  assert.ok(rig.metrics.bones >= 26 && rig.metrics.splats > 0 && rig.metrics.triangles > 0);
  const replay = await page.evaluate(() => {
    assetLab.seek(4.2);
    assetLab.seek(0.8);
    return assetLab.inspect("hero-rig");
  });
  assert.deepEqual(replay, rig);
  await shot(page, "asset-lab-rig");
  await page.evaluate(() => {
    assetLab.configure("hero-male", { action: "jump", surface: "splats" });
    assetLab.seek(0.31);
  });
  assert.ok(await page.evaluate(() => {
    const { metrics } = assetLab.inspect("hero-male");
    return metrics.action === "jump" && metrics.height > 5 && metrics.splats > 100 && metrics.triangles === 0;
  }));
  await page.locator('[data-id="avatar-modular"]').click();
  const avatar = await page.evaluate(() => assetLab.inspect("avatar-modular").metrics);
  assert.equal(avatar.appearance, "river/pony");
  assert.equal(avatar.bones, 39);
  assert.equal(avatar.segments, 38);
  assert.equal(avatar.skinning, "dual-quaternion");
  assert.equal(avatar.skinJoints, 39);
  assert.equal(avatar.opaqueDraws, 2);
  assert.equal(avatar.splats, 0);
  assert.ok(avatar.triangles > 0 && avatar.triangles < 9000);
  await shot(page, "asset-lab-avatar");
  const { posed, replayed, dressed } = await page.evaluate(() => {
    const id = "avatar-modular";
    assetLab.configure(id, { action: "run", jaw: -0.5, eyes: 0.35, expression: "joy", gaussian: true, bones: true });
    assetLab.seek(0.8);
    const posed = assetLab.inspect(id);
    assetLab.seek(4.2);
    assetLab.seek(0.8);
    const replayed = assetLab.inspect(id);
    const dressed = assetLab.configure(id, { outfit: "forest", hair: "short" });
    return { posed, replayed, dressed };
  });
  // Wall-clock timings vary between deterministic pose replays.
  posed.metrics.clothSimulation.solveMs = replayed.metrics.clothSimulation.solveMs;
  assert.deepEqual(posed, replayed);
  assert.equal(posed.metrics.assemblies, avatar.assemblies);
  assert.equal(posed.metrics.action, "run");
  assert.equal(posed.metrics.blink, 1);
  assert.equal(posed.metrics.smile, 1);
  assert.ok(posed.metrics.splats > 0);
  assert.equal(dressed.metrics.appearance, "forest/short");
  assert.equal(dressed.metrics.assemblies, avatar.assemblies + 1);
  assert.equal(dressed.values.jaw, -0.5);
  assert.equal(dressed.values.eyes, 0.35);
  assert.equal(dressed.values.expression, "joy");
  await page.evaluate(() => {
    assetLab.configure("avatar-modular", {
      outfit: "training", action: "idle", bones: false, gaussian: false, jaw: 0, eyes: 0, expression: "smile",
    });
    assetLab.seek(0);
  });
  await shot(page, "asset-lab-avatar-base");
  const clipChoices = (surface) => surface.getByLabel("原版动作").locator("option").evaluateAll(options =>
    options.map(option => [option.value, option.textContent]));
  let valleyChoices;
  for (const [id, bones, count, clip] of [
    ["painted-valley-rig", 65, 33, "Sprint"], ["raea-robot-rig", 43, 14, "Wave"],
  ]) {
    await page.locator(`[data-id="${id}"]`).click();
    await page.waitForFunction(id => assetLab.inspect(id).metrics.status === "就绪", id, { timeout: 25_000 });
    const choices = await clipChoices(page);
    assert.equal(choices.length, count);
    assert.ok(choices.every(([, label]) => /\p{Script=Han}/u.test(label)));
    assert.equal(new Set(choices.map(([, label]) => label)).size, count);
    if (id === "painted-valley-rig") valleyChoices = choices;
    const names = choices.map(([name]) => name);
    const result = await page.evaluate(({ id, names }) => {
      const bad = [];
      for (const name of names) {
        assetLab.configure(id, { clip: name });
        const state = assetLab.inspect(id).metrics;
        if (state.clip !== name || state.duration <= 0) bad.push(name);
      }
      return { bad, bones: assetLab.inspect(id).metrics.bones };
    }, { id, names });
    assert.deepEqual(result, { bad: [], bones });
    await page.getByLabel("原版动作").selectOption(clip);
    await page.getByLabel("显示骨骼").check();
    const frames = await page.evaluate(() => {
      assetLab.seek(0.08);
      const a = assetLab.capture();
      assetLab.seek(0.37);
      return a !== assetLab.capture();
    });
    assert.equal(frames, true);
    await shot(page, id);
  }
  await page.locator('[data-id="avatar-valley"]').click();
  await page.waitForFunction(() => {
    const { metrics } = assetLab.inspect("avatar-valley");
    return metrics.status === "就绪" && metrics.wardrobePaint === true;
  });
  assert.equal(await page.getByLabel("服装", { exact: true }).inputValue(), "hanfu");
  assert.equal(await page.getByLabel("发型", { exact: true }).inputValue(), "apricot");
  assert.equal(await page.getByLabel("脸型", { exact: true }).inputValue(), "cel");
  const faceSwap = await page.evaluate(() => {
    const id = "avatar-valley";
    assetLab.seek(.32);
    const before = assetLab.capture(), assemblies = assetLab.inspect(id).metrics.assemblies;
    assetLab.configure(id, {face:"classic"});
    const changed = before !== assetLab.capture();
    assetLab.configure(id, {face:"cel"});
    return changed && before === assetLab.capture() && assemblies === assetLab.inspect(id).metrics.assemblies;
  });
  assert.equal(faceSwap, true);
  const hanfu = await page.evaluate(() => assetLab.inspect("avatar-valley").metrics);
  assert.equal(hanfu.clothSolver, "engine-xpbd-surface");
  assert.equal(hanfu.skinning, "dual-quaternion");
  assert.equal(hanfu.skinJoints, 39);
  assert.equal(hanfu.opaqueDraws, 2);
  assert.ok(hanfu.triangles > 0 && hanfu.triangles < 18000);
  await shot(page, "asset-lab-avatar-hanfu-default");
  assert.deepEqual(await clipChoices(page), valleyChoices);
  const motionSet = page.getByLabel("动作来源", { exact: true });
  const elainaClip = page.getByLabel("伊蕾娜动作", { exact: true });
  assert.equal(await motionSet.inputValue(), "valley");
  assert.equal(await elainaClip.isVisible(), false);
  const originalCapture = await page.evaluate(() => {
    assetLab.seek(0.32);
    return assetLab.capture();
  });
  await motionSet.selectOption("elaina");
  await page.waitForFunction(() => assetLab.inspect("avatar-valley").metrics.motionSet === "elaina");
  assert.equal(await elainaClip.isVisible(), true);
  assert.equal(await page.getByLabel("原版动作", { exact: true }).isVisible(), false);
  const elainaPreview = await page.evaluate((originalCapture) => {
    const id = "avatar-valley";
    const { metrics } = assetLab.inspect(id);
    assetLab.seek(0.32);
    const capturesDifferentPose = assetLab.capture() !== originalCapture;
    const clips = {};
    for (const name of ["Idle_Loop", "Walk_Loop", "Jog_Fwd_Loop", "Sprint_Loop",
      "Jump_Start", "Jump_Loop", "Jump_Land", "Cast_Fire"]) {
      assetLab.configure(id, { elainaClip: name });
      assetLab.seek(0.22);
      const first = assetLab.capture();
      assetLab.seek(0.48);
      const current = assetLab.inspect(id).metrics;
      const moving = first !== assetLab.capture();
      assetLab.seek(0.22);
      clips[name] = current.clip === name && current.duration > 0 && Number.isFinite(current.groundOffset)
        && moving && first === assetLab.capture();
    }
    return { metrics, capturesDifferentPose, clips };
  }, originalCapture);
  assert.equal(elainaPreview.metrics.bones, 65);
  assert.equal(elainaPreview.metrics.clips, 33);
  assert.equal(elainaPreview.metrics.elainaClips, 8);
  assert.equal(elainaPreview.capturesDifferentPose, true);
  for (const [name, works] of Object.entries(elainaPreview.clips)) assert.equal(works, true, name);
  const walkClip = page.getByLabel("步行组合动作", { exact: true });
  const valleyClip = page.getByLabel("原版动作", { exact: true });
  const legacyWalkCapture = await page.evaluate(() => {
    assetLab.configure("avatar-valley", { elainaClip: "Walk_Loop" });
    assetLab.seek(.32);
    return assetLab.capture();
  });
  assert.equal(await walkClip.isVisible(), false);
  await motionSet.selectOption("elaina-walk");
  await page.waitForFunction(() => assetLab.inspect("avatar-valley").metrics.motionSet === "elaina-walk");
  assert.equal(await walkClip.isVisible(), true);
  assert.equal(await elainaClip.isVisible(), false);
  assert.equal(await valleyClip.isVisible(), false);
  const walkNames = ["Female_Walk", "Female_Start_Walking", "Female_Stop_Walking", "Female_Stop_And_Start_Walking"];
  assert.deepEqual((await walkClip.locator("option").evaluateAll(options => options.map(option => option.value))).sort(), [...walkNames].sort());
  for (const name of walkNames) {
    await walkClip.selectOption(name);
    const playback = await page.evaluate(() => {
      const id = "avatar-valley";
      assetLab.seek(0);
      const { duration } = assetLab.inspect(id).metrics;
      assetLab.seek(duration * .24);
      const early = assetLab.capture();
      assetLab.seek(duration * .68);
      const later = assetLab.inspect(id).metrics;
      const moving = assetLab.capture() !== early;
      assetLab.seek(duration * .24);
      return { later, moving, repeatable: assetLab.capture() === early };
    });
    assert.equal(playback.later.clip, name);
    assert.equal(playback.later.motionSet, "elaina-walk");
    assert.equal(playback.later.walkClips, 4);
    assert.equal(playback.later.bones, 65);
    assert.ok(playback.later.duration > 0 && Number.isFinite(playback.later.groundOffset), name);
    assert.ok(Math.abs(playback.later.clipTime / playback.later.duration - .68) < .001, name);
    assert.ok(playback.moving && playback.repeatable, name);
  }
  await shot(page, "asset-lab-avatar-elaina-walk");
  await motionSet.selectOption("elaina");
  assert.equal(await elainaClip.isVisible(), true);
  assert.equal(await walkClip.isVisible(), false);
  const legacyRestored = await page.evaluate(previous => {
    assetLab.seek(.32);
    const { clip, motionSet } = assetLab.inspect("avatar-valley").metrics;
    return { clip, motionSet, sameFrame: assetLab.capture() === previous };
  }, legacyWalkCapture);
  assert.deepEqual(legacyRestored, { clip: "Walk_Loop", motionSet: "elaina", sameFrame: true });
  await motionSet.selectOption("valley");
  const restored = await page.evaluate((originalCapture) => {
    const id = "avatar-valley";
    assetLab.seek(0.32);
    return { ...assetLab.inspect(id).metrics, sameFrame: assetLab.capture() === originalCapture };
  }, originalCapture);
  assert.equal(restored.sameFrame, true);
  assert.equal(restored.motionSet, "valley");
  assert.equal(restored.clip, "Idle");
  assert.equal(restored.appearance, hanfu.appearance);
  assert.equal(restored.assemblies, hanfu.assemblies);
  assert.deepEqual(await page.getByLabel("原版动作").selectOption({ label: "奔跑" }), ["Run"]);
  await page.getByLabel("服装", { exact: true }).selectOption("forest");
  await page.getByLabel("发型", { exact: true }).selectOption("pony");
  await page.getByLabel("显示关节").check();
  const imported = await page.evaluate(() => {
    const id = "avatar-valley";
    assetLab.seek(0.12);
    const first = assetLab.capture();
    assetLab.seek(0.41);
    const moving = first !== assetLab.capture();
    assetLab.seek(0.12);
    return { ...assetLab.inspect(id).metrics, moving, repeatable: first === assetLab.capture() };
  });
  assert.equal(imported.bones, 65);
  assert.equal(imported.bodyProfile, "female");
  assert.ok(imported.bindHipWidth > 12 && imported.bindHipWidth < 13.5);
  assert.ok(imported.bindShoulderWidth > 20 && imported.bindShoulderWidth < 23);
  assert.ok(imported.bindHipWidth / imported.bindShoulderWidth < .65);
  assert.ok(imported.bindThighLength / imported.bindShinLength > 1);
  assert.ok(imported.bindThighLength / imported.bindShinLength < 1.1);
  assert.ok(imported.bindNeckLength > 1.8 && imported.bindNeckLength < 2.3);
  assert.equal(imported.headOffsetY, -1.2);
  assert.equal(imported.segments, 64);
  assert.equal(imported.clips, 33);
  assert.equal(imported.clip, "Run");
  assert.equal(imported.appearance, "forest/pony");
  assert.equal(imported.wardrobePaint, false);
  assert.equal(imported.moving, true);
  assert.equal(imported.repeatable, true);
  await shot(page, "asset-lab-avatar-valley");
  await page.getByLabel("显示关节").uncheck();
  await page.evaluate(() => assetLab.configure("avatar-valley", { outfit: "hanfu", hair: "twin" }));
  await page.waitForFunction(() => assetLab.inspect("avatar-valley").metrics.wardrobePaint === true);
  const custom = await page.evaluate(async () => {
    const id = "avatar-valley";
    const png = document.createElement("canvas");
    png.width = png.height = 256;
    const ctx = png.getContext("2d");
    ctx.fillStyle = "#c84e70";
    ctx.fillRect(0, 0, 256, 256);
    const image = await new Promise(resolve => png.toBlob(resolve, "image/png"));
    assetLab.seek(0.63);
    const original = assetLab.capture();
    const applied = await assetLab.replaceAvatarAtlas(id, "hanfu", image);
    const retextured = assetLab.capture() !== original;
    png.width = 64;
    const wrong = await new Promise(resolve => png.toBlob(resolve, "image/png"));
    let rejected = false;
    try { await assetLab.replaceAvatarAtlas(id, "hanfu", wrong); } catch { rejected = true; }
    const restored = await assetLab.replaceAvatarAtlas(id, "hanfu", null);
    const repeat = assetLab.capture() === original;
    const before = assetLab.inspect(id).metrics.assemblies;
    assetLab.configure(id, { cheeks: 0.65, chin: -0.45, nose: 0.5 });
    const sculpt = assetLab.capture();
    assetLab.configure(id, { wind: 2 });
    return { applied, retextured, rejected, restored, repeat, sculpted: sculpt !== original,
      windy: assetLab.capture() !== sculpt, stableMesh: assetLab.inspect(id).metrics.assemblies === before,
      cloth: assetLab.inspect(id).metrics.cloth, draws: assetLab.inspect(id).metrics.opaqueDraws };
  });
  assert.deepEqual(custom, { applied: true, retextured: true, rejected: true, restored: true, repeat: true,
    sculpted: true, windy: true, stableMesh: true, cloth: true, draws: 2 });
  await shot(page, "asset-lab-avatar-hanfu");
  await page.evaluate(() => assetLab.configure("avatar-valley", { outfit: "academy", hair: "braid", clip: "Jump_Loop" }));
  await page.waitForFunction(() => assetLab.inspect("avatar-valley").metrics.wardrobePaint === true);
  await shot(page, "asset-lab-avatar-academy");
  for (const [hair, label] of [["bob", "云弧短发"], ["ribbon", "缎带双低马尾"]]) {
    assert.deepEqual(await page.getByLabel("发型", { exact: true }).selectOption({ label }), [hair]);
    await page.waitForFunction(() => assetLab.inspect("avatar-valley").metrics.wardrobePaint === true);
    const result = await page.evaluate(() => {
      const id = "avatar-valley";
      // The fitted training outfit has no skirt, isolating hair motion.
      assetLab.configure(id, { outfit: "training", clip: "Idle", heading: 132, wind: 0, gaussian: false });
      assetLab.seek(0.93);
      const still = assetLab.capture();
      assetLab.configure(id, { wind: 2 });
      const windy = assetLab.capture();
      assetLab.seek(0.93);
      const repeatable = assetLab.capture() === windy;
      assetLab.configure(id, { gaussian: true });
      const { splats, opaqueDraws, cloth } = assetLab.inspect(id).metrics;
      return { moving: windy !== still, repeatable, splats, opaqueDraws, cloth };
    });
    assert.ok(result.splats > 60 && result.splats < 150);
    assert.equal(result.opaqueDraws, 2);
    assert.equal(result.cloth, false);
    assert.equal(result.moving, true);
    assert.equal(result.repeatable, true);
  }
  const gaitId = "avatar-valley-gait";
  await page.locator(`[data-id="${gaitId}"]`).click();
  await page.waitForFunction(id => assetLab.inspect(id).metrics.status === "就绪", gaitId);
  const gait = await page.evaluate(id => {
    function sample(movement, surface, frames) {
      assetLab.configure(id, { movement, surface, outfit: "academy" });
      assetLab.seek(0);
      assetLab.step(frames);
      return assetLab.inspect(id).metrics;
    }
    function cycle(movement, start, samples, frames = 2) {
      sample(movement, "flat", start);
      return Array.from({ length: samples }, () => {
        assetLab.step(frames);
        return assetLab.inspect(id).metrics;
      });
    }
    const walkRunStart = sample("walkRun", "flat", 2);
    assetLab.step(36);
    const walkRunMiddle = assetLab.inspect(id).metrics;
    assetLab.step(48);
    const walkRunEnd = assetLab.inspect(id).metrics;
    const samples = {
      walk: sample("walk", "flat", 36),
      walkRunStart,
      walkRunMiddle,
      walkRunEnd,
      runOnly: sample("run", "flat", 34),
      runJump: sample("runJump", "flat", 102),
      descent: sample("runJump", "flat", 118),
      compressed: sample("runJump", "flat", 133),
      walkTakeoff: sample("walkJump", "flat", 40),
      walkAfterJump: sample("walkJump", "flat", 80),
      chainFirst: sample("chainJump", "flat", 34),
      chainSecond: sample("chainJump", "flat", 80),
      beforeSlowDown: sample("slowDown", "flat", 66),
      afterSlowDown: sample("slowDown", "flat", 85),
      jump: sample("jump", "flat", 30),
      land: sample("jump", "flat", 58),
      step: sample("stand", "edge", 45),
    };
    sample("pivot", "flat", 1);
    const pivot = [];
    for (let i = 0; i < 35; i++) {
      assetLab.step(4);
      pivot.push(assetLab.inspect(id).metrics.footPlacement);
    }
    const walkCycle = cycle("walk", 25, 37).map(({ footPlacement }) => footPlacement);
    const runCycle = cycle("run", 75, 42, 1);
    return { ...samples, pivot, walkCycle, runCycle };
  }, gaitId);
  assert.equal(gait.walk.gaitMode, "walk");
  assert.ok(gait.walk.gaitSpeed > 1);
  assert.ok(gait.walk.footPlacement.arms.every(({ abduction }) => abduction < 10));
  for (const side of [0, 1]) {
    for (let frame = 1; frame < gait.runCycle.length; frame++) {
      const knee = gait.runCycle[frame].footPlacement.feet[side].kneeBend;
      const previous = gait.runCycle[frame - 1].footPlacement.feet[side].kneeBend;
      assert.ok(Math.abs(knee - previous) < 40, `Run knee snapped on frame ${frame}, side ${side}.`);
    }
    assert.ok(gait.runCycle.some(({ footPlacement: { feet, arms } }) => {
      const other = 1 - side;
      return arms[side].raise > arms[other].raise + 18 &&
        feet[other].ahead > feet[side].ahead + .10;
    }), `Run fails to pair the forward arm with the opposite leg on side ${side}.`);
    assert.ok(gait.runCycle.some(({ footPlacement: { feet } }) => {
      const { planted, y, kneeBend, thighRaise } = feet[side];
      return !planted && y > .18 && kneeBend > 70 && thighRaise > 65;
    }), `Run fails to lift and bend the leg on side ${side}.`);
  }
  assert.ok(gait.runCycle.every(({ gaitMode, gaitSpeed, gaitRunBlend, jumps, jumpPhase }) =>
    gaitMode === "run" && gaitSpeed > 3 && gaitRunBlend > .9 && jumps === 0 && jumpPhase === undefined));
  assert.ok(gait.runCycle.every(({ footPlacement }) => footPlacement.torsoAngle >= 8 && footPlacement.torsoAngle <= 30));
  assert.ok(gait.runCycle.every(({ footPlacement: { arms } }) => !(arms[0].ahead > .18 && arms[1].ahead > .18)),
    "Run tucks both arms strongly forward at the same time.");
  assert.ok(gait.runCycle.every(({ footPlacement }) => Math.abs(footPlacement.headPitch) < 6));
  assert.ok(gait.runCycle.some(({ footPlacement }) => footPlacement.arms.some(({ ahead }) => ahead < -.04)));
  assert.ok(gait.runCycle.some(({ footPlacement }) => footPlacement.arms.some(({ ahead }) => ahead > .04)));
  for (const side of [0, 1]) {
    assert.ok(gait.runCycle.some(({ footPlacement: { feet, arms } }) => {
      const other = 1 - side;
      return arms[side].raise > arms[other].raise + 18 &&
        feet[other].ahead > feet[side].ahead + .10;
    }), `Run fails to pair the forward arm with the opposite leg on side ${side}.`);
  }
  assert.ok(gait.runCycle.some(({ footPlacement }) => footPlacement.feet.every(({ planted }) => !planted)));
  assert.equal(gait.runOnly.gaitMode, "run");
  assert.equal(gait.runOnly.jumps, 0);
  assert.equal(gait.runOnly.jumpPhase, undefined);
  assert.equal(gait.walkRunStart.gaitMode, "walk");
  assert.ok(gait.walkRunStart.gaitRunBlend < gait.walkRunMiddle.gaitRunBlend);
  assert.ok(gait.walkRunMiddle.gaitRunBlend < gait.walkRunEnd.gaitRunBlend);
  assert.equal(gait.walkRunEnd.gaitMode, "run");
  assert.equal(gait.runJump.gaitMode, "run");
  assert.equal(gait.runJump.jumps, 2);
  assert.ok(gait.runJump.gaitLift > .9);
  assert.ok(gait.runJump.footPlacement.feet.every(({ planted }) => !planted));
  function checkOppositeArm(sample) {
    const leadingLeg = sample.jumpLead, trailingLeg = 1 - leadingLeg;
    const { feet, arms } = sample.footPlacement;
    assert.ok(feet[leadingLeg].ahead > feet[trailingLeg].ahead);
    assert.ok(arms[trailingLeg].ahead > .10 && arms[trailingLeg].raise > 14);
    assert.ok(arms[leadingLeg].ahead < -.10 && arms[leadingLeg].raise < -12);
  }
  checkOppositeArm(gait.runJump);
  assert.ok(gait.runJump.footPlacement.torsoLean > 13);
  assert.ok(gait.descent.gaitLift > 0 && gait.descent.gaitLift < gait.runJump.gaitLift);
  assert.ok(gait.descent.footPlacement.arms.every(({ abduction }) => abduction > 25));
  checkOppositeArm(gait.descent);
  assert.equal(gait.compressed.gaitLift, 0);
  assert.ok(gait.compressed.footPlacement.pelvisOffset < -.025);
  assert.equal(gait.walkTakeoff.gaitMode, "walk");
  assert.ok(gait.walkTakeoff.gaitLift > .5 && gait.walkTakeoff.footPlacement.torsoLean > 10);
  checkOppositeArm(gait.walkTakeoff);
  assert.equal(gait.walkAfterJump.gaitMode, "walk");
  assert.equal(gait.walkAfterJump.jumps, 1);
  assert.ok(gait.walkAfterJump.gaitSpeed < 2);
  assert.equal(gait.runJump.gaitMode, "run");
  assert.equal(gait.runJump.jumps, 2);
  assert.ok(gait.runJump.gaitSpeed > 3);
  assert.ok(gait.runJump.footPlacement.torsoLean > 8 && gait.runJump.footPlacement.torsoLean < 30);
  assert.ok(gait.runJump.footPlacement.arms.some(({ raise }) => raise > 10));
  assert.ok(gait.pivot.every(({ feet }) => feet.some(({ planted }) => planted)));
  assert.deepEqual([...new Set(gait.pivot.map(({ turnFoot }) => turnFoot).filter(foot => foot !== null))].sort(), [0, 1]);
  for (let i = 1; i < gait.pivot.length; i++) {
    const previous = gait.pivot[i - 1].feet;
    for (const [foot, point] of gait.pivot[i].feet.entries()) {
      if (point.planted && previous[foot].planted)
        assert.ok(Math.hypot(point.x - previous[foot].x, point.z - previous[foot].z) < .015);
    }
  }
  for (const [sample, jumps] of [[gait.chainFirst, 1], [gait.chainSecond, 2]]) {
    assert.equal(sample.jumps, jumps);
    assert.ok(sample.gaitLift > .55);
    assert.ok(sample.footPlacement.feet[sample.jumpLead].ahead > .25);
    assert.ok(sample.footPlacement.feet[1 - sample.jumpLead].ahead < -.18);
    assert.ok(sample.footPlacement.pelvisForward > 0);
    checkOppositeArm(sample);
  }
  assert.notEqual(gait.chainFirst.jumpLead, gait.chainSecond.jumpLead);
  assert.ok(gait.chainSecond.jumpPhase > 0 && gait.chainSecond.jumpPhase < 1);
  assert.equal(gait.beforeSlowDown.gaitMode, "run");
  assert.equal(gait.afterSlowDown.gaitMode, "walk");
  assert.equal(gait.jump.gaitMode, "idle");
  assert.ok(gait.jump.gaitLift > .35);
  assert.ok(Math.abs(gait.jump.footPlacement.feet[0].ahead - gait.jump.footPlacement.feet[1].ahead) < .01);
  assert.ok(gait.jump.footPlacement.arms.every(({ ahead, raise }) => ahead > .10 && raise > 10 && raise < 24));
  assert.ok(Math.abs(gait.jump.footPlacement.arms[0].ahead - gait.jump.footPlacement.arms[1].ahead) < .01);
  assert.equal(gait.land.gaitLift, 0);
  assert.ok(gait.land.footPlacement.feet.every(({ planted }) => planted));
  assert.ok(gait.land.footPlacement.feet.every(({ y }) => Math.abs(y) < .001));
  assert.notEqual(gait.step.footPlacement.stepFoot, null);
  assert.ok(gait.step.footPlacement.feet.every(({ planted }) => planted));
  const [low, high] = gait.step.footPlacement.feet.map(({ y }) => y).sort((a, b) => a - b);
  assert.ok(Math.abs(low) < .01 && Math.abs(high - .14) < .01);
  assert.ok(gait.walkCycle.every(({ feet }) => feet.some(({ planted }) => planted)));
  for (const side of [0, 1]) {
    assert.ok(gait.walkCycle.some(({ feet }) => feet[side].y > .09 && !feet[side].planted && feet[1 - side].planted));
    assert.ok(gait.walkCycle.some(({ feet, pelvisForward }, i, cycle) => {
      const previous = cycle[i - 1];
      return previous && !previous.feet[side].planted && previous.pelvisForward < -.025 &&
        feet.every(({ planted }) => planted) && pelvisForward < .04 &&
        cycle.slice(i + 1, i + 7).some(sample => sample.feet[side].planted && sample.pelvisForward > .025);
    }), `Weight should transfer to the newly planted foot on side ${side}.`);
  }
  for (let frame = 1; frame < gait.walkCycle.length; frame++) {
    const previous = gait.walkCycle[frame - 1].feet;
    for (const [side, foot] of gait.walkCycle[frame].feet.entries()) {
      if (foot.planted && previous[side].planted)
        assert.ok(Math.hypot(foot.x - previous[side].x, foot.z - previous[side].z) < .005);
    }
  }
  await page.evaluate(id => assetLab.configure(id, { motionSet: "elaina", movement: "walk", surface: "flat" }), gaitId);
  await page.waitForFunction(id => assetLab.inspect(id).metrics.motionSet === "elaina", gaitId);
  const authoredGait = await page.evaluate(id => {
    const info = () => assetLab.inspect(id).metrics;
    assetLab.seek(0);
    assetLab.step(36);
    const walk = info();
    const footfalls = [walk.footPlacement.feet];
    for (let frame = 0; frame < 30; frame++) {
      assetLab.step(1);
      footfalls.push(info().footPlacement.feet);
    }
    assetLab.configure(id, { movement: "jump" });
    assetLab.seek(0);
    const jump = [];
    for (let frame = 0; frame < 58; frame++) {
      assetLab.step(1);
      jump.push(info());
    }
    assetLab.configure(id, { motionSet: "valley", movement: "walk" });
    assetLab.seek(0);
    assetLab.step(36);
    return { walk, footfalls, jump, restored: info() };
  }, gaitId);
  assert.equal(authoredGait.walk.clip, "Walk_Loop");
  assert.equal(authoredGait.restored.clip, "Walk");
  const roundPose = (pose) => JSON.stringify(pose, (_, value) =>
    typeof value === "number" ? Math.round(value * 1000) / 1000 : value);
  assert.equal(roundPose(authoredGait.restored.footPlacement), roundPose(gait.walk.footPlacement));
  assert.notDeepEqual(authoredGait.walk.footPlacement.arms, gait.walk.footPlacement.arms);
  for (let frame = 1; frame < authoredGait.footfalls.length; frame++) {
    const previous = authoredGait.footfalls[frame - 1];
    for (const [side, foot] of authoredGait.footfalls[frame].entries()) {
      if (foot.planted && previous[side].planted) {
        assert.ok(Math.abs(foot.y) < .005);
        assert.ok(Math.hypot(foot.x - previous[side].x, foot.z - previous[side].z) < .005);
      }
    }
  }
  assert.deepEqual([...new Set(authoredGait.jump.map(({ clip }) => clip))],
    ["Idle_Loop", "Jump_Start", "Jump_Loop", "Jump_Land"]);
  assert.ok(authoredGait.jump.some(({ gaitLift, clip }) => clip === "Jump_Loop" && gaitLift > .35));
  assert.ok(authoredGait.jump.some(({ gaitLift, clip, footPlacement }) => clip === "Jump_Land" && gaitLift === 0 &&
    footPlacement.feet.every(({ y, planted }) => planted && Math.abs(y) < .001)));
  await page.evaluate(id => assetLab.configure(id, { motionSet: "elaina-walk", movement: "walkStops", surface: "flat" }), gaitId);
  await page.waitForFunction(id => assetLab.inspect(id).metrics.motionSet === "elaina-walk", gaitId);
  const walkStops = await page.evaluate(id => {
    const sample = () => {
      const { clip, clipTime, duration, gaitMode, gaitSpeed, footPlacement, motionSet } = assetLab.inspect(id).metrics;
      return { clip, gaitMode, gaitSpeed, phase: clipTime / duration, feet: footPlacement.feet, motionSet };
    };
    assetLab.seek(0);
    const samples = [sample()];
    for (let frame = 6; frame <= 438; frame += 6) {
      assetLab.step(6);
      samples.push(sample());
    }
    return samples;
  }, gaitId);
  const walkStages = [];
  for (const sample of walkStops) {
    assert.equal(sample.motionSet, "elaina-walk");
    assert.ok(sample.phase >= 0 && sample.phase < 1, `${sample.clip} phase ${sample.phase}`);
    const stage = walkStages.at(-1);
    if (stage?.[0].clip === sample.clip) stage.push(sample);
    else walkStages.push([sample]);
  }
  assert.deepEqual(walkStages.map(([sample]) => sample.clip), [
    "Idle_Loop", "Female_Start_Walking", "Female_Walk", "Female_Stop_Walking",
    "Female_Stop_And_Start_Walking", "Female_Walk", "Female_Stop_Walking", "Idle_Loop",
  ]);
  const [, starting, walking, briefStop, restarting, resumedWalk, finalStop, settled] = walkStages;
  for (const stage of [starting, briefStop, restarting, finalStop]) {
    assert.ok(stage.length > 1, `${stage[0].clip} never advanced`);
    assert.ok(stage.every(({ phase }, index) => !index || phase > stage[index - 1].phase), `${stage[0].clip} reversed phase`);
  }
  assert.ok(starting[0].phase < .12 && starting.at(-1).phase > .90);
  assert.ok(briefStop[0].phase < .12 && briefStop.at(-1).phase < .35);
  assert.ok(restarting[0].phase > .5 && restarting[0].phase < .75 && restarting.at(-1).phase > .90);
  assert.ok(finalStop[0].phase < .12 && finalStop.at(-1).phase > .90);
  assert.ok([...starting, ...walking, ...restarting, ...resumedWalk].every(({ gaitMode }) => gaitMode === "walk"));
  assert.ok([...briefStop, ...finalStop, ...settled].every(({ gaitMode }) => gaitMode === "idle"));
  for (const [index, { feet }] of walkStops.entries()) {
    assert.ok(feet.some(({ planted }) => planted), `Both feet airborne at walk sample ${index}`);
    for (const [side, foot] of feet.entries()) {
      if (!foot.planted) continue;
      assert.ok(Math.abs(foot.y) < .005, `Foot ${side} off the floor at walk sample ${index}`);
    }
  }
  for (const stage of [walking, resumedWalk]) {
    for (let index = 1; index < stage.length; index++) {
      for (const [side, foot] of stage[index].feet.entries()) {
        const previous = stage[index - 1].feet[side];
        if (foot.planted && previous.planted)
          assert.ok(Math.hypot(foot.x - previous.x, foot.z - previous.z) < .006,
            `Foot ${side} slides during the Female_Walk loop`);
      }
    }
  }
  for (const side of [0, 1]) {
    assert.ok([...walking, ...resumedWalk].some(({ feet }) => !feet[side].planted && feet[side].y > .02), `Foot ${side} never swings`);
  }
  assert.ok(settled.length >= 2 && settled.every(({ feet, gaitSpeed }) => gaitSpeed < .01 && feet.every(({ planted }) => planted)));
  await shot(page, "asset-lab-avatar-elaina-stopped");
  const frames = await page.evaluate(() => {
    assetLab.configure("sprite-hero", { profile: "male", direction: "4", action: "walk", flip: true });
    assetLab.configure("sprite-atlas", { sprite: "beast" });
    assetLab.seek(0);
    const before = [assetLab.inspect("sprite-hero").metrics.frame, assetLab.inspect("sprite-flame").metrics.frame];
    assetLab.seek(0.25);
    return { before, after: [assetLab.inspect("sprite-hero").metrics.frame, assetLab.inspect("sprite-flame").metrics.frame] };
  });
  assert.notEqual(frames.after[0], frames.before[0]);
  assert.notEqual(frames.after[1], frames.before[1]);
  const material = await page.evaluate(() => {
    const apply = assetLab.setMaterial("material-celadon", { preset: "copper", roughness: 0.63, color: "#aea2b4" });
    let rejected = 0;
    for (const run of [
      () => assetLab.setMaterial("hero-male", { roughness: 0.32 }),
      () => assetLab.setMaterial("material-celadon", { preset: "stone", roughness: 9 }),
      () => assetLab.select("nonexistent"),
    ]) {
      try { run(); } catch { rejected++; }
    }
    return { apply, rejected, remaining: assetLab.inspect("material-celadon").values };
  });
  assert.equal(material.rejected, 3);
  assert.deepEqual(material.apply.values, material.remaining);
  assert.equal(material.remaining.roughness, 0.63);
  assert.equal(material.remaining.color, "#aea2b4");
  assert.ok(material.remaining.metalness > 0.8);

  if (process.env.ASSET_LAB_PRODUCTION === "1")
    assert.equal((await page.evaluate(() => performance.getEntriesByType("resource").filter((entry) => /\/runtime-.*\.js$/.test(entry.name)))).length, 0);
  await page.getByRole("button", { name: "场景实验" }).click();
  await page.getByLabel("观察点").selectOption("water");
  const world = await page.evaluate(() => {
    assetLab.setScene({ hour: 13.25, rate: 0 });
    assetLab.setEffect("ink", 0.5);
    const scene = assetLab.trigger("ripple");
    return { scene, options: Object.keys(assetLab.sceneControls().effects), capture: assetLab.capture().slice(0, 32) };
  });
  assert.equal(world.scene.map, 1);
  assert.equal(world.scene.clock.hour, 13.25);
  assert.equal(world.scene.effects.ink, 0.5);
  assert.equal(world.scene.ripples, 1);
  assert.ok(world.scene.mountainTriangles > 100 && world.scene.light.captures > 0);
  assert.ok(world.options.includes("caustics") && world.options.includes("sunShafts"));
  assert.match(world.capture, /^data:image\/png;base64,/);
  await shot(page, "asset-lab-world");
  await page.getByLabel("观察点").selectOption("night");
  assert.ok(await page.evaluate(() => assetLab.trigger("flame").flameSprites >= 2));
  await page.getByRole("button", { name: "资产展台" }).click();
  assert.equal(await page.evaluate(() => assetLab.snapshot().view), "gallery");
  assert.deepEqual(await page.evaluate(() => assetLab.reset().exhibit.values.preset), "glaze");
  await page.close();

  const ambientId = "fx-east-gate-ambient";
  const ambientUrl = new URL(url);
  ambientUrl.searchParams.set("asset", ambientId);
  const ambientPage = await ready({ viewport: { width: 1280, height: 850 } }, ambientUrl);
  assert.equal(await ambientPage.evaluate(() => assetLab.snapshot().selected), ambientId);
  await ambientPage.getByLabel("东门光照").selectOption("day");
  const ambient = await ambientPage.evaluate((id) => {
    assetLab.seek(0.65);
    const day = assetLab.inspect(id).metrics;
    const dayFrame = assetLab.capture();
    assetLab.configure(id, { lighting: "dusk" });
    const dusk = assetLab.inspect(id).metrics;
    const duskFrame = assetLab.capture();
    assetLab.seek(2.65);
    const smokeMoved = assetLab.capture() !== duskFrame;
    assetLab.seek(0.65);
    const repeated = assetLab.capture() === duskFrame;
    assetLab.select("material-celadon", true);
    assetLab.seek(0.65);
    const away = assetLab.inspect(id).metrics;
    assetLab.select(id, true);
    assetLab.seek(0.65);
    const returned = assetLab.inspect(id).metrics;
    return {
      day, dusk, away, returned, smokeMoved, repeated, changedLighting: dayFrame !== duskFrame,
      remountedAtSameFrame: assetLab.capture() === duskFrame,
      expectedPuffs: matchMedia("(pointer: coarse)").matches ? 3 : 5,
    };
  }, ambientId);
  assert.equal(ambient.day.dusk, 0);
  assert.ok(ambient.dusk.dusk > 0.5 && ambient.dusk.windowOpacity > ambient.day.windowOpacity);
  assert.equal(ambient.dusk.windows, 2);
  assert.equal(ambient.dusk.smoke, ambient.expectedPuffs);
  assert.equal(ambient.dusk.seconds, 0.65);
  assert.ok(ambient.changedLighting && ambient.smokeMoved && ambient.repeated && ambient.remountedAtSameFrame);
  assert.equal(ambient.away.allocated, false);
  assert.equal(ambient.away.releases, ambient.dusk.releases + 1);
  assert.equal(ambient.returned.mounts, ambient.dusk.mounts + 1);
  await shot(ambientPage, "asset-lab-east-gate-dusk");
  await ambientPage.close();

  const butterflyId = "wildlife-butterfly";
  const wildlifeUrl = new URL(url);
  wildlifeUrl.searchParams.set("asset", butterflyId);
  const wildlife = await ready({ viewport: { width: 1024, height: 720 } }, wildlifeUrl);
  for (const id of [butterflyId, "wildlife-bird", "wildlife-rabbit"]) {
    const replay = await wildlife.evaluate((id) => {
      assetLab.select(id, true);
      assetLab.seek(0.10);
      const start = assetLab.capture();
      assetLab.seek(0.28);
      const moved = start !== assetLab.capture();
      assetLab.seek(0.10);
      return moved && start === assetLab.capture();
    }, id);
    assert.ok(replay, id);
  }
  await wildlife.evaluate((id) => assetLab.select(id, true), butterflyId);
  const rendering = wildlife.getByLabel("渲染", { exact: true });
  const meshFrame = await wildlife.evaluate(() => assetLab.capture());
  await rendering.selectOption("splats");
  const splats = await wildlife.evaluate((id) => {
    const count = assetLab.inspect(id).metrics.splats;
    const start = assetLab.capture();
    assetLab.seek(0.28);
    const moved = start !== assetLab.capture();
    assetLab.seek(0.10);
    return { count, start, moved, repeated: start === assetLab.capture() };
  }, butterflyId);
  assert.ok(splats.count > 0 && splats.moved && splats.repeated);
  assert.notEqual(splats.start, meshFrame);
  await shot(wildlife, "asset-lab-wildlife-butterfly-splats");
  await rendering.selectOption("mesh");
  assert.equal(await wildlife.evaluate(() => assetLab.capture()), meshFrame);
  const palettes = await wildlife.evaluate((id) => {
    const { options, value } = assetLab.catalog().find((entry) => entry.id === id).controls.find((control) => control.key === "palette");
    return ["mesh", "splats"].map((surface) => {
      assetLab.configure(id, { surface, palette: value });
      assetLab.seek(0.12);
      const original = assetLab.capture();
      const frames = Object.keys(options).map((palette) => {
        assetLab.configure(id, { palette });
        if (assetLab.inspect(id).metrics.palette !== palette) throw new Error(`Incorrect butterfly palette: ${palette}`);
        return assetLab.capture();
      });
      assetLab.configure(id, { palette: value });
      return { distinct: new Set(frames).size, restored: assetLab.capture() === original };
    });
  }, butterflyId);
  assert.deepEqual(palettes, [{ distinct: 8, restored: true }, { distinct: 8, restored: true }]);
  await wildlife.close();

  const creatureIds = [
    "fantasy-earwing", "fantasy-moon-jelly", "fantasy-cloud-ray",
    "soul-beast-man-faced-spider", "soul-beast-phoenix-tail-serpent", "soul-beast-titan-giant-ape",
    "soul-beast-azure-bull-python", "soul-beast-mandala-snake", "soul-beast-soft-boned-rabbit",
    "soul-beast-dark-devilgod-tiger", "soul-beast-darkgold-terrorclaw-bear", "soul-beast-crypt-demon-spider",
    "soul-beast-earth-king-scorpion", "soul-beast-pink-empress-scorpion", "soul-beast-ice-jade-emperor-scorpion",
    "soul-beast-skydream-iceworm", "soul-beast-gale-wolf",
  ];
  const creatureUrl = new URL(url);
  creatureUrl.searchParams.set("asset", creatureIds[0]);
  const creatures = await ready({ viewport: { width: 1024, height: 720 } }, creatureUrl);
  assert.equal(await creatures.evaluate(() => assetLab.snapshot().selected), creatureIds[0]);
  for (const id of creatureIds) {
    const creature = await creatures.evaluate((id) => {
      assetLab.select(id, true);
      assetLab.seek(0.23);
      const { splats, jointPose } = assetLab.inspect(id).metrics;
      const start = assetLab.capture();
      assetLab.seek(0.61);
      const moved = start !== assetLab.capture();
      const changedPose = JSON.stringify(jointPose) !== JSON.stringify(assetLab.inspect(id).metrics.jointPose);
      assetLab.seek(0.23);
      const repeated = start === assetLab.capture();
      assetLab.configure(id, { motion: "rest" });
      const resting = !assetLab.inspect(id).metrics.moving && start !== assetLab.capture();
      assetLab.configure(id, { motion: "active" });
      assetLab.select("material-celadon", true);
      const released = !assetLab.inspect(id).metrics.allocated && assetLab.inspect(id).metrics.splats === 0;
      assetLab.select(id, true);
      if (id === "soul-beast-gale-wolf") assetLab.seek(0.23);
      const remounted = start === assetLab.capture() && splats === assetLab.inspect(id).metrics.splats;
      return { splats, moved, changedPose, repeated, resting, released, remounted };
    }, id);
    assert.ok(creature.splats > 100, id);
    for (const key of ["moved", "changedPose", "repeated", "resting", "released", "remounted"])
      assert.equal(creature[key], true, `${id} ${key}`);
    await shot(creatures, `asset-lab-${id}`);
  }
  const wolfId = "soul-beast-gale-wolf";
  const wolfWalk = await creatures.evaluate((id) => {
    assetLab.select(id, true);
    assetLab.setPlaying(false);
    assetLab.seek(0.08);
    const first = assetLab.inspect(id).metrics;
    assetLab.seek(0.20);
    const second = assetLab.inspect(id).metrics;
    const [a, b] = [first, second].map(({ gait }) => gait.feet["left-hindleg"]);
    const footDrift = Math.hypot(...a.worldTrack.map((value, axis) => value - b.worldTrack[axis]));
    const spineMoved = ["lumbar-front", "thoracic-front"].every((joint) =>
      JSON.stringify(first.jointPose[joint]) !== JSON.stringify(second.jointPose[joint]));
    const rearLegsMirrored = ["knee", "hock", "paw"].every((joint) => {
      const left = second.jointPose[`left-hindleg-${joint}`];
      const right = second.jointPose[`right-hindleg-${joint}`];
      return Math.hypot(left[0] + right[0], left[1] - right[1], left[2] - right[2]) < 1e-6;
    });
    const plain = assetLab.capture();
    assetLab.configure(id, { skeleton: true });
    const skeletonVisible = plain !== assetLab.capture();
    assetLab.configure(id, { skeleton: false, motion: "alert" });
    const alert = assetLab.inspect(id).metrics.gait.motion;
    assetLab.configure(id, { motion: "active" });
    return { bones: second.gait.bones, support: a.contact && b.contact, footDrift, spineMoved, rearLegsMirrored, skeletonVisible, alert };
  }, wolfId);
  assert.equal(wolfWalk.bones, 38);
  assert.ok(wolfWalk.support && wolfWalk.footDrift < 1e-6);
  assert.ok(wolfWalk.spineMoved && wolfWalk.skeletonVisible);
  assert.ok(wolfWalk.rearLegsMirrored);
  assert.equal(wolfWalk.alert, "alert");
  const wolfTrial = await creatures.evaluate(() => {
    const id = "shrek-wolf-trial";
    assetLab.select(id, true);
    assetLab.setPlaying(false);
    assetLab.configure(id, { skill: "5", direction: "45", motion: "claw", loop: false });
    assetLab.seek(0.9);
    const first = assetLab.inspect(id).metrics;
    assetLab.configure(id, { direction: "135" });
    assetLab.seek(0.9);
    const second = assetLab.inspect(id).metrics;
    return {
      instance: first.instance,
      first: { skill: first.skill, shot: first.shot },
      second: { skill: second.skill, shot: second.shot },
    };
  });
  assert.match(wolfTrial.instance.id, /^wolf-[0-9a-f]{32}$/);
  assert.ok(wolfTrial.instance.ageYears >= 10 && wolfTrial.instance.combatPower > 0);
  assert.equal(wolfTrial.first.skill, 5);
  assert.equal(wolfTrial.first.shot.id, 5);
  assert.equal(wolfTrial.first.shot.motion, 3);
  assert.equal(wolfTrial.first.shot.directionDegrees, 45);
  assert.ok(Math.abs(wolfTrial.first.shot.rangeMeters - 50) < 0.01);
  assert.equal(wolfTrial.second.shot.directionDegrees, 135);
  assert.ok(Math.abs(wolfTrial.second.shot.rangeMeters - 50) < 0.01);
  await creatures.evaluate(() => assetLab.select("soul-beast-gale-wolf", true));
  await creatures.getByLabel("动作", { exact: true }).selectOption("bite");
  await creatures.getByLabel("循环动作", { exact: true }).uncheck();
  const wolfAttacks = await creatures.evaluate(({ id, actions }) => {
    const attacks = Object.entries(actions).map(([motion, spec]) => {
      assetLab.seek(7);
      assetLab.configure(id, { motion, loop: false });
      const start = assetLab.inspect(id).metrics;
      const { duration } = spec;
      const time = spec.active[0].reduce((a, b) => (a + b) / 2);
      assetLab.seek(time);
      const contact = assetLab.inspect(id).metrics;
      const png = motion === "bite" || motion === "pounce" ? assetLab.capture() : undefined;
      assetLab.seek(duration * 0.73);
      assetLab.seek(time);
      const replay = JSON.stringify(contact.jointPose) === JSON.stringify(assetLab.inspect(id).metrics.jointPose)
        && (png === undefined || png === assetLab.capture());
      assetLab.seek((spec.recovery + duration - 0.24) / 2);
      const recovery = assetLab.inspect(id).metrics.gait.phase;
      assetLab.seek(duration + 0.2);
      const end = assetLab.inspect(id).metrics;
      assetLab.seek(duration + 2);
      const held = JSON.stringify(end.jointPose) === JSON.stringify(assetLab.inspect(id).metrics.jointPose);
      assetLab.configure(id, { loop: true });
      assetLab.seek(time);
      const cycle = assetLab.inspect(id).metrics;
      assetLab.seek(duration + time);
      const repeated = assetLab.inspect(id).metrics;
      const looped = Object.keys(cycle.jointPose).every((joint) => cycle.jointPose[joint]
        .every((value, axis) => Math.abs(value - repeated.jointPose[joint][axis]) < 1e-6));
      const result = { motion, reset: start.seconds === 0 && start.gait.duration === duration,
        replay, held, looped, recovery, settled: end.gait.phase, active: contact.gait.active,
        finished: end.gait.finished };
      if (motion === "bite") {
        assetLab.seek(spec.windup);
        result.jawRange = Math.abs(assetLab.inspect(id).metrics.jointPose.jaw[3] - contact.jointPose.jaw[3]);
      }
      if (motion === "double-claw") {
        const [[, firstEnd], [secondStart, secondEnd]] = spec.active;
        assetLab.seek((firstEnd + secondStart) / 2);
        result.gap = !assetLab.inspect(id).metrics.gait.active;
        assetLab.seek((secondStart + secondEnd) / 2);
        result.secondContact = assetLab.inspect(id).metrics.gait.active;
      }
      if (motion === "pounce") {
        assetLab.seek((spec.windup + spec.active[0][0]) / 2);
        result.airborne = Object.values(assetLab.inspect(id).metrics.gait.feet).every((foot) => !foot.contact);
        assetLab.seek(spec.recovery);
        const { feet } = assetLab.inspect(id).metrics.gait;
        result.foreLanding = ["left-foreleg", "right-foreleg"].every((leg) => feet[leg].contact)
          && ["left-hindleg", "right-hindleg"].every((leg) => !feet[leg].contact);
      }
      return result;
    });
    assetLab.configure(id, { motion: "active", loop: true });
    return attacks;
  }, { id: wolfId, actions: GALE_WOLF_ACTIONS });
  assert.equal(wolfAttacks.length, 9);
  for (const attack of wolfAttacks) {
    for (const key of ["reset", "replay", "held", "looped", "finished", "active"])
      assert.equal(attack[key], true, `${attack.motion} ${key}`);
    assert.equal(attack.recovery, "recovery", attack.motion);
    assert.equal(attack.settled, "settled", attack.motion);
  }
  assert.ok(wolfAttacks.find(({ motion }) => motion === "bite").jawRange > 0.10);
  const doubleClaw = wolfAttacks.find(({ motion }) => motion === "double-claw");
  assert.ok(doubleClaw.gap && doubleClaw.secondContact);
  const pounce = wolfAttacks.find(({ motion }) => motion === "pounce");
  assert.ok(pounce.airborne && pounce.foreLanding);
  await creatures.close();

  const elainaId = "elaina-motion-reference";
  const elainaUrl = new URL(url);
  elainaUrl.searchParams.set("asset", elainaId);
  const elaina = await ready({ viewport: { width: 1024, height: 720 } }, elainaUrl);
  assert.equal(await elaina.evaluate(() => assetLab.snapshot().selected), elainaId);
  assert.equal(await elaina.evaluate((id) => assetLab.inspect(id).metrics.status, elainaId), "请导入角色 GLB");
  assert.equal(await elaina.getByRole("button", { name: "导入本机 GLB" }).count(), 1);
  assert.equal(await elaina.getByRole("link", { name: "上游模型文件" }).count(), 1);
  assert.equal(await elaina.evaluate(() => performance.getEntriesByType("resource").some(({ name }) => name.endsWith(".glb"))), false);
  await elaina.close();

  const isolatedUrl = new URL(url);
  isolatedUrl.searchParams.set("workspace", "turnaround");
  const turnaround = await ready({ viewport: { width: 1440, height: 960 } }, isolatedUrl);
  assert.deepEqual(await turnaround.evaluate(() => assetLab.catalog().map(({ id }) => id)), ["avatar-turnaround-gaussian"]);
  assert.equal(await turnaround.locator("#assets button").count(), 1);
  assert.equal(await turnaround.locator(".masthead").isVisible(), false);
  assert.equal(await turnaround.locator(".gesture").isVisible(), false);
  assert.equal(await turnaround.locator("#properties").isVisible(), false);
  assert.equal(await turnaround.locator("#studio-surface").textContent(), "高斯");
  await turnaround.waitForFunction(() => assetLab.inspect().metrics.status === "就绪", undefined, { timeout: 25_000 });
  await turnaround.locator("#studio-surface").click();
  assert.equal(await turnaround.locator("#studio-surface").textContent(), "混合");
  await turnaround.locator("#studio-surface").click();
  assert.equal(await turnaround.locator("#studio-surface").textContent(), "网格");
  await turnaround.locator("#studio-surface").click();
  assert.equal(await turnaround.locator("#studio-surface").textContent(), "高斯");
  await turnaround.locator("#studio-adjustments").click();
  assert.equal(await turnaround.locator("#properties").isVisible(), true);
  await turnaround.locator('#controls select[data-key="surface"]').selectOption("gaussian");
  const turnaroundSplats = await turnaround.evaluate(() => assetLab.inspect().metrics.splats);
  assert.ok(turnaroundSplats > 50_000);
  await turnaround.locator("#studio-adjustments").click();
  assert.equal(await turnaround.locator("#properties").isVisible(), false);
  const views = [];
  for (const view of ["front", "side", "back"]) {
    await turnaround.locator(`[data-view="${view}"]`).click();
    views.push(await turnaround.evaluate(() => assetLab.capture()));
    await shot(turnaround, `asset-lab-turnaround-${view}`);
  }
  assert.equal(new Set(views).size, 3);
  await turnaround.locator("#studio-adjustments").click();
  assert.equal(await turnaround.locator("#properties").isVisible(), true);
  await turnaround.locator('#controls select[data-key="surface"]').selectOption("mesh");
  assert.ok(await turnaround.evaluate(() => assetLab.inspect().metrics.triangles > 10_000));
  await turnaround.locator("#studio-adjustments").click();
  await turnaround.close();

  const phoneUrl = new URL(url);
  phoneUrl.searchParams.set("asset", "material-celadon");
  const phone = await ready({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, phoneUrl);
  const projected = await phone.evaluate(() => assetLab.project("material-celadon"));
  assert.equal(projected.visible, true);
  await phone.touchscreen.tap(projected.x, projected.y);
  assert.equal(await phone.getByLabel("材质预设").inputValue(), "stone");
  const gesture = await phone.context().newCDPSession(phone);
  const dispatch = (type, touchPoints) => gesture.send("Input.dispatchTouchEvent", { type, touchPoints });
  await dispatch("touchStart", [{ x: projected.x, y: projected.y }]);
  await dispatch("touchMove", [{ x: projected.x - 85, y: projected.y + 44 }]);
  await dispatch("touchEnd", []);
  assert.equal(await phone.getByLabel("材质预设").inputValue(), "stone");
  assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth), 390);
  await phone.getByRole("button", { name: "聚焦" }).tap();
  await shot(phone, "asset-lab-phone");
  await phone.locator('[data-id="avatar-modular"]').tap();
  await phone.getByLabel("服装", { exact: true }).selectOption("ember");
  await phone.getByLabel("发型", { exact: true }).selectOption("short");
  const phoneAvatar = await phone.evaluate(() => ({
    pose: assetLab.inspect("avatar-modular"),
    projected: assetLab.project("avatar-modular"),
    width: document.documentElement.scrollWidth,
  }));
  assert.equal(phoneAvatar.pose.metrics.appearance, "ember/short");
  assert.equal(phoneAvatar.pose.metrics.bones, 39);
  assert.equal(phoneAvatar.projected.visible, true);
  assert.equal(phoneAvatar.width, 390);
  await shot(phone, "asset-lab-avatar-phone");
  await phone.locator('[data-id="painted-valley-rig"]').tap();
  await phone.waitForFunction(() => assetLab.inspect("painted-valley-rig").metrics.status === "就绪");
  await phone.getByLabel("原版动作").selectOption({ label: "后退" });
  assert.equal(await phone.evaluate(() => assetLab.inspect("painted-valley-rig").metrics.clip), "Walk_Bwd");
  assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth), 390);
  await phone.locator(`[data-id="${ambientId}"]`).tap();
  const mobileAmbient = await phone.evaluate((id) => {
    assetLab.seek(0.65);
    return assetLab.inspect(id).metrics;
  }, ambientId);
  assert.equal(mobileAmbient.windows, 2);
  assert.equal(mobileAmbient.smoke, 3);
  assert.deepEqual(errors, []);
  console.log(`Asset lab: ${initial.catalog.length} exhibits, isolated turnaround views, WebGL2, rigs/wardrobe/sprites, material transactions, East Gate ambience, wildlife, fantasy creatures, HD scene, capture and mobile touch passed.`);
} finally {
  await browser.close();
}
