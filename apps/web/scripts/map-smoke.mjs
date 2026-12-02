import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium } from "../../../demo/node_modules/playwright-core/index.mjs";
import { AUTHORED_CORE, GATE_ROAD_JOIN, chartPosition, destinations } from "../src/world/planet/ground-chart.js";
import { CONTINENT_SCALE } from "../src/world/planet/coordinates.js";
import { harbor } from "../src/world/planet/harbor-layout.js";
import { snowLine } from "../src/world/planet/biome.js";
import { haotianCascade } from "../src/world/planet/cascade-layout.js";
import { roads } from "../src/world/planet/roads.js";

const base = process.env.DOULUO_URL || "http://127.0.0.1:5179/";
const output = resolve(import.meta.dirname, "../../../artifacts/map-qa");
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--disk-cache-size=1", "--disable-gpu-shader-disk-cache"],
});
try {
  const handheld = Boolean(process.env.DOULUO_VERIFY_QUALITY);
  const page = await browser.newPage(handheld
    ? { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 }
    : { viewport: { width: 1120, height: 630 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (line) => { if (line.type() === "error") errors.push(line.text()); });
  page.on("response", (response) => { if (response.status() >= 400) errors.push(response.url()); });
  const url = new URL("?view=assets", base);
  if (process.env.DOULUO_START_ASSET) url.searchParams.set("asset", process.env.DOULUO_START_ASSET);
  await page.goto(url.href, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.eastGate?.snapshot().ready, undefined, { timeout: 180_000 });
  await page.evaluate(() => window.assetLab.setPlaying(false));
  if (process.env.DOULUO_START_ASSET) {
    const initial = await page.evaluate(() => window.assetLab.step(1));
    assert.equal(initial.survey, process.env.DOULUO_START_ASSET);
    assert.equal(initial.terrain.footingSize, 80);
    const [x, , z] = initial.position;
    assert.deepEqual([initial.initialTerrainFocus[0], initial.initialTerrainFocus[2]], [x, z]);
  }
  if (process.env.DOULUO_BAKE_NAVIGATION) {
    const walls = await page.evaluate(() => window.assetLab.navigationWalls());
    assert.ok(walls.length > 100);
    const file = Buffer.alloc(8 + walls.length * 16);
    file.write("DLW1");
    file.writeUInt32LE(walls.length, 4);
    walls.forEach(({ x, z, halfX, halfZ, yaw }, i) => {
      const at = 8 + i * 16;
      file.writeInt32LE(Math.round(x * 100), at);
      file.writeInt32LE(Math.round(z * 100), at + 4);
      file.writeUInt16LE(Math.ceil(halfX * 100), at + 8);
      file.writeUInt16LE(Math.ceil(halfZ * 100), at + 10);
      file.writeFloatLE(yaw, at + 12);
    });
    await writeFile(resolve(import.meta.dirname, "../../../crates/east-gate/map/majo-walls.bin"), file);
    console.log(`${walls.length} walls, ${file.length} bytes.`);
  }
  const fantasyAtSurvey = { forest: "earwing", lake: "moon-jelly" };
  for (const id of ["gate", "city", "forest", "lake"]) {
    const report = await page.evaluate((survey) => {
      const lab = window.assetLab;
      lab.select(survey);
      return lab.step(60);
    }, id);
    await page.screenshot({ path: `${output}/${id}.jpg`, type: "jpeg", quality: 85, timeout: 45000 });
    assert.equal(report.survey, id);
    assert.ok(report.colliders > 100);
    assert.ok(report.terrain.drawn > 0);
    assert.ok(report.flora.grassTriangles > 0);
    assert.ok(report.position.every(Number.isFinite) && report.camera.every(Number.isFinite));
    assert.equal(report.fantasyWildlife?.kind, fantasyAtSurvey[id]);
    if (report.fantasyWildlife) assert.ok(report.fantasyWildlife.splats > 0);
    assert.equal(report.butterflies.length, report.wildlife.butterfly);
    if (id === "city") assert.equal(report.butterflies.length, 0);
    if (id === "forest" || id === "lake") assert.ok(report.butterflies.length > 0);
    for (const { plant, anchor: [x, z], position: [px, , pz] } of report.butterflies) {
      assert.match(plant, /^(flower[124]|fern[12]|sunflower|lavender|heather|gorse)$/);
      assert.ok(Math.hypot(x - px, z - pz) < 0.65);
    }
    console.log(id, JSON.stringify({
      bootMs: Math.round(report.readyAt), position: report.position,
      grassTriangles: report.flora.grassTriangles, terrainTriangles: report.terrain.triangles,
    }));
    assert.deepEqual(report.errors, []);
  }
  const wall = await page.evaluate(() => window.assetLab.probeMove(2224, 62, 0, -9));
  assert.ok(wall.to[2] > 55.5, `Spawn road should meet a wall away from the doorway, got ${wall.to}`);
  assert.deepEqual(errors, []);
  const crater = await page.evaluate(() => {
    const lab = window.assetLab;
    lab.select("meadow");
    lab.resetTime();
    const x = 1910, z = -187, id = 402;
    const from = lab.sample(x, z).h;
    const seed = lab.crater({ id, x, z, at: 0, ttl: 4 });
    const broken = lab.sample(x, z).h;
    const active = lab.craterState().active;
    lab.step(240);
    const restored = lab.sample(x, z).h;
    const expired = lab.craterState().active;
    lab.resetTime();
    const replaySeed = lab.crater({ id, x, z, at: 0, ttl: 4 });
    const replay = lab.sample(x, z).h;
    return { from, seed, broken, active, restored, expired, replaySeed, replay };
  });
  assert.ok(crater.broken < crater.from - 1);
  assert.equal(crater.restored, crater.from);
  assert.equal(crater.replay, crater.broken);
  assert.equal(crater.replaySeed, crater.seed);
  assert.equal(crater.active.length, 1);
  assert.equal(crater.expired.length, 0);
  console.log("crater", JSON.stringify(crater));
  const cold = await page.evaluate(() => window.eastGate.snapshot().terrainFieldSource);
  assert.ok(["worker", "cache"].includes(cold), `Unexpected terrain source: ${cold}`);
  console.log("field", cold);
  if (process.env.DOULUO_VERIFY_CONTINENT) {
    const seam = await page.evaluate(({ start, join }) => {
      const lab = window.assetLab;
      const heights = [];
      const z = lab.select("gate").position[2];
      for (let x = start; x < join; x += 16) heights.push(lab.sample(x, z).h);
      heights.push(lab.sample(join, z).h);
      return { above: lab.sample(2560.1, z).h, below: lab.sample(2559.9, z).h,
        joinGap: Math.abs(lab.sample(start + 0.1, z).h - lab.sample(start - 0.1, z).h),
        crossing: lab.probeMove(2448, z, 240, 0), gate: lab.snapshot().geography, heights,
        trunk: lab.sample(join, z).road };
    }, { start: AUTHORED_CORE, join: GATE_ROAD_JOIN });
    assert.ok(Math.abs(seam.above - seam.below) < 0.1);
    assert.ok(seam.joinGap < 0.1);
    assert.ok(seam.crossing.to[0] > 2560);
    assert.ok(seam.crossing.to[1] > 0);
    assert.deepEqual([seam.gate.east, seam.gate.north], [14100, 2250]);
    assert.ok(seam.heights.every((height, i) => height > 0 && (!i || Math.abs(height - seam.heights[i - 1]) < 3)));
    assert.ok(seam.trunk < 0.05);
    const gate = destinations.get("shrek");
    for (const id of ["causeway", "world-forest", "world-tiandou", "world-lingdou", "world-xingluo", "world-mingdu"]) {
      const region = await page.evaluate((id) => {
        const lab = window.assetLab;
        lab.select(id);
        for (let frame = 0; frame < 8; frame++) lab.step(1);
        return lab.snapshot();
      }, id);
      assert.ok(region.position[1] > 0);
      assert.ok(region.terrain.drawn > 0);
      assert.ok(region.flora.grassTriangles > 0);
      if (id === "world-forest") assert.ok(region.woodland.trees > 30);
      const destination = id.startsWith("world-") && destinations.get(id.slice(6));
      if (destination) {
        const { east, north } = destination;
        const [x, , z] = region.position;
        assert.equal(x - gate.x, (east - gate.east) * CONTINENT_SCALE);
        assert.equal(z - gate.z, (gate.north - north) * CONTINENT_SCALE);
        assert.deepEqual([region.geography.east, region.geography.north], [east, north]);
      }
      if (process.env.DOULUO_VERIFY_DISTRICTS && /^world-(?!forest)/.test(id)) {
        assert.equal(region.district?.id, id.slice(6));
        assert.ok(region.district.buildings > 8);
        assert.ok(region.district.props >= 11);
      }
      assert.equal(region.geography.tile.level, 9);
      assert.deepEqual(region.errors, []);
      await page.screenshot({ path: `${output}/${id}.jpg`, type: "jpeg", quality: 85, timeout: 45000 });
      console.log(id, JSON.stringify({ position: region.position, geography: region.geography, terrain: region.terrain.drawn }));
    }
    assert.deepEqual(errors, []);
  }
  if (process.env.DOULUO_VERIFY_DISTRICTS) {
    const square = await page.evaluate(() => {
      const lab = window.assetLab;
      lab.select("world-xingluo-square");
      const { position: [x, , z] } = lab.step(1);
      return { floor: lab.sample(x, z).road, blocked: lab.probeMove(x, z, 0, 10) };
    });
    assert.equal(square.floor, 0);
    assert.ok(square.blocked.to[2] - square.blocked.from[2] < 5);
    await page.screenshot({ path: `${output}/world-xingluo-square.jpg`, type: "jpeg", quality: 85, timeout: 45000 });
    assert.deepEqual(errors, []);
  }
  if (process.env.DOULUO_VERIFY_LANDMARKS) {
    for (const id of ["dragon", "haotian", "white-tiger", "oak", "dongyang", "dragon"]) {
      const report = await page.evaluate((place) => {
        window.assetLab.select(`world-${place}`);
        return window.assetLab.step(1);
      }, id);
      assert.equal(report.district?.id, id);
      assert.equal(report.district.buildings, 5);
      assert.ok(report.district.cached <= report.district.cacheLimit);
      assert.ok(report.position[1] > 0);
      assert.deepEqual(report.errors, []);
      await page.screenshot({ path: `${output}/world-${id}.jpg`, type: "jpeg", quality: 85, timeout: 45000 });
      console.log(id, JSON.stringify({ position: report.position, district: report.district }));
    }
    assert.deepEqual(errors, []);
  }
  if (process.env.DOULUO_VERIFY_ROADS) {
    const report = await page.evaluate(() => {
      const lab = window.assetLab;
      lab.select("east-trunk-road");
      const { position: [x, , z], terrain, flora } = lab.step(8);
      return { road: lab.sample(x, z), verge: lab.sample(x, z + 60), terrain, flora };
    });
    assert.ok(report.road.road < 0.05);
    assert.ok(report.verge.road > 5);
    assert.ok(report.terrain.drawn > 0 && report.flora.grassTriangles > 0);
    assert.deepEqual(errors, []);
    await page.screenshot({ path: `${output}/east-trunk-road.jpg`, type: "jpeg", quality: 86, timeout: 45000 });
    console.log("trunk road", JSON.stringify(report));
  }
  if (process.env.DOULUO_VERIFY_HARBOR) {
    const { x, z } = destinations.get("dongyang");
    const dock = destinations.get("dongyang-harbor");
    assert.deepEqual([dock.x - x, dock.z - z], [harbor.arrival, harbor.z]);
    const result = await page.evaluate(({ x, z, pier }) => {
      const lab = window.assetLab;
      lab.select("world-dongyang-harbor");
      let view;
      for (let frame = 0; frame < 14; frame++) view = lab.step(1);
      const heights = [];
      for (let i = 40; i <= 150; i++) heights.push(lab.sample(x + i, z).h);
      return { view, heights, bed: lab.sample(x + pier.end - 5, z).h,
        along: lab.probeMove(x + pier.start - 1, z, pier.end - pier.start + 5, 0),
        across: lab.probeMove(x + pier.start + 12, z, 0, 7) };
    }, { x, z: z + harbor.z, pier: harbor.pier });
    const { view, heights, bed, along, across } = result;
    await page.screenshot({ path: `${output}/dongyang-harbor${handheld ? "-phone" : ""}.jpg`, type: "jpeg", quality: 88, timeout: 45000 });
    assert.equal(view.district?.id, "dongyang");
    assert.equal(view.district?.harbor, true);
    assert.ok(Math.abs(view.position[1] - harbor.quay.top) < 0.02);
    assert.ok(heights[0] - heights.at(-1) > 30);
    assert.ok(heights.every((height, i) => !i || Math.abs(height - heights[i - 1]) < 0.8));
    assert.ok(bed < -6);
    assert.ok(along.to[0] > x + harbor.pier.end - 1 && along.to[0] < x + harbor.pier.end - 0.2);
    assert.equal(along.to[1], harbor.pier.top);
    assert.ok(across.to[2] > z + harbor.z + 1 && across.to[2] < z + harbor.z + harbor.pier.halfWidth);
    assert.equal(across.to[1], harbor.pier.top);
    assert.deepEqual(view.errors, []);
    assert.deepEqual(errors, []);
    console.log("dongyang harbor", JSON.stringify({ bed, along, across, water: view.water }));
  }
  if (process.env.DOULUO_VERIFY_MOUNTAINS) {
    const ridge = await page.evaluate(([x, z]) => window.assetLab.sample(x, z), chartPosition(3330, 18080));
    assert.ok(ridge.h > 1300 && ridge.h > snowLine(18080) + 300);
    for (const id of ["haotian-pass", "world-haotian"]) {
      const view = await page.evaluate((id) => {
        const lab = window.assetLab;
        lab.select(id);
        return lab.step(1);
      }, id);
      assert.equal(view.district?.id, "haotian");
      assert.ok(view.position[1] > 760 && view.position[1] < ridge.h);
      assert.equal(view.terrain.footingSize, 80);
      if (id === "haotian-pass") {
        const [x, y, z] = view.position;
        const [roadX, roadZ, elevation] = roads.find(({ to }) => to === "haotian").points.at(-5);
        assert.deepEqual([x, z], [roadX, roadZ]);
        assert.ok(Math.abs(y - elevation / 10) < 3);
        const road = await page.evaluate(([x, z]) => window.assetLab.sample(x, z).road, [x, z]);
        assert.ok(road < 0.05);
      }
      assert.ok(view.terrain.drawn > 0);
      assert.deepEqual(view.errors, []);
      await page.screenshot({ path: `${output}/${id}${handheld ? "-phone" : ""}.jpg`, type: "jpeg", quality: 88, timeout: 45000 });
      console.log(id, JSON.stringify({ position: view.position, terrain: view.terrain.drawn, ridge: ridge.h }));
    }
    assert.deepEqual(errors, []);
  }
  if (process.env.DOULUO_VERIFY_CASCADE) {
    const falls = destinations.get("haotian-falls");
    const fortress = destinations.get("haotian");
    assert.deepEqual([falls.x - fortress.x, falls.z - fortress.z], [-70, 266]);
    const result = await page.evaluate(({ x, z, pool, creek }) => {
      const lab = window.assetLab;
      lab.select("haotian-falls");
      lab.resetTime();
      const start = lab.step(1);
      const later = lab.step(60);
      const [upstream, surface] = creek[2];
      return { start, later, surface, creek: lab.sample(x + upstream, z), bed: lab.sample(x + pool.offset, z),
        bank: lab.sample(x + pool.offset, z + pool.radius + 6) };
    }, haotianCascade);
    assert.equal(result.start.terrain.footingSize, 80);
    assert.deepEqual([result.start.position[0], result.start.position[2]], [falls.x, falls.z]);
    assert.equal(result.start.cascade.meshes, 5);
    assert.ok(result.start.cascade.triangles <= 246);
    assert.ok(Math.abs(result.later.cascade.seconds - result.start.cascade.seconds - 1) < 1e-6);
    assert.ok(result.creek.h < result.surface - 0.4);
    assert.ok(result.bed.h < haotianCascade.pool.level - 1);
    assert.ok(result.bank.h > haotianCascade.pool.level);
    assert.deepEqual(result.start.errors, []);
    assert.deepEqual(errors, []);
    await page.screenshot({ path: `${output}/haotian-falls${handheld ? "-phone" : ""}.jpg`, type: "jpeg", quality: 88, timeout: 45000 });
    console.log("haotian falls", JSON.stringify({ bed: result.bed.h, water: result.later.cascade }));
  }
  if (process.env.DOULUO_VERIFY_NORTH) {
    const north = destinations.get("far-north");
    const ridgePoint = chartPosition(6200, 34040);
    const result = await page.evaluate(({ north, ridgePoint }) => {
      const lab = window.assetLab;
      lab.select("world-far-north");
      const view = lab.step(1);
      return { view, road: lab.sample(north.x, north.z), ridge: lab.sample(...ridgePoint) };
    }, { north, ridgePoint });
    assert.ok(result.road.road < 0.05 && result.road.h > snowLine(north.north));
    assert.ok(result.ridge.h > 750 && result.ridge.h > result.road.h + 300);
    assert.equal(result.view.district?.buildings, 2);
    assert.ok(result.view.woodland.trees > 5);
    assert.ok(result.view.woodland.rocks > 5);
    assert.deepEqual([result.view.geography.east, result.view.geography.north], [north.east, north.north]);
    assert.equal(result.view.terrain.footingSize, 80);
    assert.deepEqual(result.view.errors, []);
    assert.deepEqual(errors, []);
    await page.screenshot({ path: `${output}/world-far-north${handheld ? "-phone" : ""}.jpg`, type: "jpeg", quality: 88, timeout: 45_000 });
    console.log("far north", JSON.stringify({ road: result.road.h, ridge: result.ridge.h }));
  }
  if (handheld) {
    const proof = await page.evaluate(() => {
      const lab = window.assetLab;
      lab.select("lake");
      lab.setQuality(null);
      const original = lab.step(1);
      let stationary;
      for (let frame = 0; frame < 12; frame++) stationary = lab.step(1);
      lab.setView({ yaw: .65 });
      const orbit = lab.step(1);
      const hitch = lab.profileQuality([900]);
      const shed = lab.profileQuality(Array(64).fill(33));
      const lighter = lab.step(1);
      lab.profileQuality(Array(120).fill(33));
      const reduced = lab.step(1);
      lab.profileQuality(Array(3200).fill(1000 / 60));
      const restored = lab.step(1);
      lab.profileQuality([400, 400, 400]);
      const emergency = lab.step(1);
      return { original, stationary, orbit, hitch, shed, lighter, reduced, restored, emergency };
    });
    assert.equal(proof.stationary.grassQuality.fieldBakes, proof.original.grassQuality.fieldBakes);
    assert.equal(proof.stationary.water.visibilityChecks, proof.original.water.visibilityChecks);
    assert.ok(proof.stationary.skyCaptures > proof.original.skyCaptures);
    assert.ok(proof.stationary.skyCaptures < proof.original.skyCaptures + 12);
    assert.ok(proof.orbit.skyCaptures > proof.stationary.skyCaptures);
    assert.ok(proof.orbit.water.visibilityChecks > proof.stationary.water.visibilityChecks);
    assert.equal(proof.hitch.level, 0);
    assert.equal(proof.shed.detail, 1);
    assert.ok(proof.shed.scale < proof.original.quality.scale);
    assert.equal(proof.lighter.water.reflection, false);
    assert.ok(proof.lighter.flora.grassTriangles < proof.orbit.flora.grassTriangles);
    assert.ok(proof.reduced.renderSize[0] < proof.original.renderSize[0]);
    assert.equal(proof.restored.quality.level, 0);
    assert.deepEqual(proof.restored.renderSize, proof.original.renderSize);
    assert.deepEqual(proof.restored.renderFeatures, proof.original.renderFeatures);
    assert.deepEqual(proof.restored.errors, []);
    assert.equal(proof.emergency.quality.detail, 3);
    assert.ok(proof.emergency.renderSize[0] < proof.reduced.renderSize[0]);
    assert.equal(proof.emergency.water.reflection, false);
    assert.deepEqual(proof.emergency.renderFeatures, {
      post: false, bloom: false, shafts: false, samples: 0, shadows: false,
    });
    assert.deepEqual(proof.emergency.errors, []);
    assert.deepEqual(errors, []);
    console.log("quality", JSON.stringify({
      grass: [proof.original.flora.grassTriangles, proof.lighter.flora.grassTriangles],
      pixels: [proof.original.renderSize, proof.reduced.renderSize, proof.restored.renderSize, proof.emergency.renderSize],
    }));
  }
  if (process.env.DOULUO_VERIFY_CACHE) {
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.eastGate?.snapshot().ready, undefined, { timeout: 180_000 });
    const warm = await page.evaluate(() => window.eastGate.snapshot());
    assert.equal(warm.terrainFieldSource, "cache");
    console.log("field", warm.terrainFieldSource, Math.round(warm.readyAt));
  }
} finally { await browser.close(); }
