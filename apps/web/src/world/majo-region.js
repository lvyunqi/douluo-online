import * as T from "three";
import { G } from "../reference/majo-world/core/game.js";
import { world } from "../reference/majo-world/world/ground.js";
import { skySystem } from "../reference/majo-world/world/sky.js";
import { cloudBase, CLOUD_THICKNESS } from "../reference/majo-world/render/cloud-layer.js";
import { terrainSystem } from "../reference/majo-world/world/terrain.js";
import { floraSystem } from "../reference/majo-world/world/flora.js";
import { landformsSystem } from "../reference/majo-world/world/landforms.js";
import { structuresSystem } from "../reference/majo-world/world/structures.js";
import { changeTrialLake } from "../reference/majo-world/world/trial-lake.js";
import { prepareTerrainField } from "./terrain-bake.js";
import { createCraterEvents } from "./crater-events.js";
import { createEastGateAmbient } from "./east-gate-ambient.js";
import { createAmbientWildlife } from "./ambient-wildlife.js";
import { createStarDouWildlife } from "./star-dou-wildlife.js";
import { ambienceMix } from "./ambience-zones.js";
import { chartLocation, destinations, ORIGIN_X, ORIGIN_Z } from "./planet/ground-chart.js";
import { createWoodland } from "./planet/woodland.js";
import { createDistricts } from "./planet/districts.js";
import { createRoadsideLandmarks } from "./planet/roadside-landmarks.js";
import { createExplorationLayer } from "./planet/exploration.js";
import { biomePlaces } from "./planet/biome-places.js";
import { createDesertScenery } from "./planet/desert-scenery.js";
import { explorationDestinations, explorationPlaces, isSettlement } from "./planet/exploration-map.js";
import { explorationSiteAt, explorationYaw, sitePoint } from "./planet/exploration-paths.js";
import { districtSquareNames } from "./planet/district-square.js";
import { settlements } from "./planet/district-layout.js";
import { harborFooting } from "./planet/harbor-layout.js";
import { roads } from "./planet/roads.js";
import { cascadeArrival, haotianCascade } from "./planet/cascade-layout.js";
import { createCascadeLayer } from "./planet/cascade.js";
import { starDouCreekView, starDouLake, starDouLakeView } from "./planet/star-dou-hydrology.js";
import { starDouForestDistance } from "./planet/star-dou-vegetation.js";
import { createStarDouWaterLayer } from "./planet/star-dou-water.js";
import { loadMapAssets } from "./majo-map-assets.js";
import { createFlightEffects } from "./flight-effects.js";
import { createSoulRingWorldLight } from "./soul-ring-world-light.js";
import { createWorldTime } from "./world-time.js";
import { weatherFields } from "./planet/weather-frame.js";
import { createWeatherPrecipitation } from "./planet/weather-precipitation.js";
import { createShrekCity } from "./planet/shrek-city.js";
import { createWindImpactMarks } from "./soul-beasts/wind-impact-marks.js";
import { seaGodIsland, seaGodLake, shrekContains, shrekIslandDistance, shrekLakeDistance } from "./planet/shrek-layout.js";
import { shrekBoulevardEdge, shrekPlaza, shrekSquareEdge } from "./planet/shrek-plaza-layout.js";
import { shrekTrainingEdge, shrekTrainingGround } from "./planet/shrek-training-layout.js";

// Keep persisted centimetre coordinates and the existing packet layout. The
// authored map uses a different origin and points west along its main route.
export { ORIGIN_X, ORIGIN_Z, chartLocation, explorationDestinations as destinations };
export { createExplorationJournal, explorationPlaces, isSettlement } from "./planet/exploration-map.js";
export const overviewSurveys = new Set(["sunsea-dunes", ...explorationPlaces.filter(isSettlement).map((place) => place.id)]);
const dongyang = destinations.get("dongyang");
const dock = destinations.get("dongyang-harbor");
const meadowArrival = destinations.get("meadow");
const lowScenery = new Set(["bench", "log-pile", "barrel", "fence", "haystack", "hay-bale", "fold-wall", "shore-rock"]);

export function mapPosition(out, x, z, feet = -Infinity) {
  const px = ORIGIN_X - z;
  const pz = ORIGIN_Z + x;
  if (feet === -Infinity) feet = harborFooting(px - dongyang.x, pz - dongyang.z);
  return out.set(px, world.groundAt(px, pz, feet), pz);
}

export function combatGround(x, z) {
  return world.groundAt(x, z);
}

function flightGround(x, z, y) {
  const ground = world.groundAt(x, z, y, 0.15);
  return Math.max(world.seaLevel, world.waterLevelAt(x, z, ground), ground);
}

const gate = { id: "shrek", name: "史莱克东门", detail: "学院东门 · 猎魂路" };
const city = { id: "shrek-city", atlasId: "shrek", name: "史莱克城", detail: "商街 · 唐门" };
const academy = { id: "shrek-academy", atlasId: "shrek", name: "史莱克学院", detail: "外院 · 海神湖东岸" };
const plaza = { id: "shrek-plaza", atlasId: "shrek", name: "史莱克广场", detail: "海神唐三像" };
const avenue = { id: "shrek-avenue", atlasId: "shrek", name: "史莱克主干道", detail: "初代史莱克七怪群像" };
const training = { id: "shrek-training-ground", atlasId: "shrek", name: "史莱克露天训练场", detail: "外院演武场 · 环形看台" };
const lake = { id: "sea-god-lake", atlasId: "shrek", name: "海神湖", detail: "史莱克学院" };
const island = { id: "sea-god-island", atlasId: "shrek", name: "海神岛", detail: "内院 · 海神阁 · 黄金古树" };
const forest = destinations.get("forest");
const forestLake = { id: "star-dou-life-lake", atlasId: forest.id, name: "生命之湖", detail: "星斗大森林 · 核心区" };
const forestInterior = { ...forest, detail: "密林 · 魂兽栖息地" };
const wilderness = { name: "斗罗大陆", detail: "野外" };
export function placeAt(x, z) {
  if (Math.abs(x - 1910) < 70 && Math.abs(z + 187) < 62) return destinations.get("meadow");
  if (Math.abs(x - dock.x - 16) < 37 && Math.abs(z - dock.z) < 30) return dock;
  if (shrekContains(x, z)) {
    if (shrekSquareEdge(x, z) <= 0) return plaza;
    if (shrekBoulevardEdge(x, z) <= 0) return avenue;
    if (shrekTrainingEdge(x, z) <= 0) return training;
    if (Math.abs(x - seaGodLake.x) < seaGodLake.rx * 1.30 && Math.abs(z - seaGodLake.z) < seaGodLake.rz * 1.30) {
      if (Math.abs(x - seaGodIsland.x) < seaGodIsland.rx * 1.28 && Math.abs(z - seaGodIsland.z) < seaGodIsland.rz * 1.28 &&
          shrekIslandDistance(x, z) < 1.12) return island;
      if (shrekLakeDistance(x, z) < 1.13) return lake;
    }
    return x > 1925 && x < 2078 && z < 757 ? academy : city;
  }
  if (Math.abs(x - haotianCascade.x) < 66 && Math.abs(z - haotianCascade.z) < 55) return destinations.get("haotian-falls");
  if (Math.abs(x - starDouLake.x) < 88 && Math.abs(z - starDouLake.z) < 70) return forestLake;
  const site = explorationSiteAt(x, z);
  if (site) return explorationPlaces.find((place) => place.id === site.id);
  if (Math.max(Math.abs(x), Math.abs(z)) < 3000) return gate;
  if (starDouForestDistance(x, z) < 1520) return forestInterior;
  for (const place of destinations.values()) {
    if (place.route && !place.atlasId && Math.abs(x - place.x) < 480 && Math.abs(z - place.z) < 480) return place;
  }
  const biome = biomePlaces.find((place) => Math.abs(x - place.x) < 1500 && Math.abs(z - place.z) < 1500);
  if (biome) return biome;
  return wilderness;
}

const surveys = {
  gate: [ORIGIN_X, ORIGIN_Z, 1.36, 9, 0.22],
  village: [2200, 59, 0.2, 8, 0.22],
  forest: [2077, -20, 1.48, 7, 0.24],
  meadow: [1906, -202, 1.4, 9, 0.24],
  "battle-meadow": [meadowArrival.x, meadowArrival.z + 4, 1.1, 10, 0.34],
  lake: [1874, -174, 2.1, 9, 0.2],
  city: [-2160, -460, 0.02, 6.8, 0.15],
  causeway: [2525, ORIGIN_Z, -1.59, 9, 0.25],
  "shrek-city": [1406, 530, 0.2, 1070, 0.72],
  "shrek-west-houses": [790, 456, -0.42, 46, 0.29],
  "shrek-market-street": [1115, 457, -Math.PI / 2 + 0.055, 19, 0.13],
  "shrek-south-houses": [1270, 869, -0.5, 56, 0.38],
  "shrek-marble-houses": [2091, 531, -0.31, 33, 0.23],
  "shrek-plaza": [shrekPlaza.x, shrekPlaza.z - 26, Math.PI, 249, 0.43],
  "shrek-colonnade": [shrekPlaza.x - 48, shrekPlaza.z - 8, Math.PI - 0.16, 22, 0.045],
  "shrek-avenue": [shrekPlaza.x, 551, Math.PI, 108, 0.06],
  "shrek-tang-san": [shrekPlaza.x, shrekPlaza.z - 23, Math.PI, 37, -0.32],
  "shrek-wolf-trial": [shrekTrainingGround.x + 8, shrekTrainingGround.z, Math.PI / 2, 9, 0.25],
  "shrek-training-ground": [shrekTrainingGround.x, shrekTrainingGround.z, 0.47, 280, 0.82],
  "shrek-training-entry": [shrekTrainingGround.x + shrekTrainingGround.halfWidth - 1,
    shrekTrainingGround.z, Math.PI / 2, 13, 0.20],
  "sea-god-lake": [1949, 486, Math.PI / 2, 8, -0.185],
  "sea-god-promenade": [1927, 437, 1.13, 13, 0.13],
  "sea-god-shore": [1509, 732, -0.12, 14, 0.31],
  "sea-god-island": [1628, 468, 1.88, 13, -0.30],
  "sea-god-council": [1604, 486, 1.68, 5, 0.06],
  "sea-god-residence": [1531, 448, 0.04, 3.8, 0.04],
};
export { surveys };
export const surveyNames = {
  gate: "史莱克东门", village: "东门村舍", forest: "林间小径",
  meadow: "猎魂草场", lake: "西风湖", city: "远钟城街区",
  "battle-meadow": "猎魂草场 · 战斗展台",
  causeway: "史莱克东驿道",
  "shrek-city": "史莱克城全景", "sea-god-lake": "海神湖 · 东岸", "sea-god-island": "海神岛 · 黄金古树",
  "sea-god-shore": "海神湖 · 南岸庭园",
  "shrek-west-houses": "史莱克外城 · 西街石屋", "shrek-south-houses": "史莱克外城 · 南街石屋",
  "shrek-market-street": "史莱克外城 · 市集街",
  "shrek-marble-houses": "史莱克外城 · 大理石街屋",
  "shrek-plaza": "史莱克广场 · 初代七怪群像", "shrek-avenue": "史莱克主干道",
  "shrek-colonnade": "史莱克广场 · 藤柱廊", "sea-god-promenade": "海神湖 · 滨湖步道",
  "shrek-tang-san": "史莱克广场 · 海神唐三像",
  "shrek-wolf-trial": "史莱克露天训练场 · 疾风狼演武",
  "shrek-training-ground": "史莱克露天训练场 · 全景", "shrek-training-entry": "史莱克露天训练场 · 东入口",
  "sea-god-council": "海神阁 · 议事大殿", "sea-god-residence": "海神阁 · 居所",
};
const [[roadX, roadZ], [nextX, nextZ]] = roads[0].points.slice(5, 7);
surveys["east-trunk-road"] = [roadX, roadZ, Math.atan2(roadX - nextX, roadZ - nextZ), 10, 0.26];
surveyNames["east-trunk-road"] = "史莱克至星斗驿道";
surveys["forest-waystation"] = [13699, 253, 0.18, 12, 0.18];
surveyNames["forest-waystation"] = "星斗驿道 · 歇脚亭";
surveys["star-dou-life-lake"] = [starDouLakeView.x, starDouLakeView.z, -Math.PI / 2, 13, 0.35];
surveyNames["star-dou-life-lake"] = "生命之湖 · 星斗核心区";
surveys["star-dou-creek"] = [starDouCreekView.x, starDouCreekView.z, -Math.PI / 2 - 0.18, 9, 0.34];
surveyNames["star-dou-creek"] = "星斗大森林 · 林间溪谷";
surveys["star-dou-deep-grove"] = [46890, 5950, -Math.PI / 2, 9, 0.22];
surveyNames["star-dou-deep-grove"] = "星斗大森林 · 古树深处";
surveys["north-road-cairn"] = [-27901, -131504, -1.38, 10, 0.21];
surveyNames["north-road-cairn"] = "极北驿道 · 引路石";
for (const { route, id, name, x, z } of destinations.values()) {
  if (route === 0 || id === "meadow" || id === "haotian-falls") continue;
  const wood = id === "forest";
  surveys[`world-${id}`] = [x, z, wood ? -Math.PI + 0.33 : 1.53, wood ? 9 : 7.4, 0.25];
  surveyNames[`world-${id}`] = name;
}
for (const { id, name, x, z, square } of settlements) {
  if (square === undefined) continue;
  surveys[`world-${id}-square`] = districtSquareNames[id]
    ? [x + square + 1.5, z + 1.5, 2.90, 15.5, 0.28]
    : [x + square, z - 1.5, 1.53, 8.5, 0.42];
  surveyNames[`world-${id}-square`] = `${name}广场`;
}
surveys["world-dongyang-harbor"] = [dock.x, dock.z, -1.13, 12.8, 0.29];
const north = destinations.get("far-north");
surveys["world-far-north"] = [north.x, north.z, 0.1, 10.7, 0.18];
const summitRoad = roads.find((road) => road.to === "haotian").points;
const [passX, passZ] = summitRoad.at(-5);
surveys["haotian-pass"] = [passX, passZ, 0.36, 12, 0.14];
surveyNames["haotian-pass"] = "昊天山道";
surveys["haotian-falls"] = [cascadeArrival.x, cascadeArrival.z, cascadeArrival.yaw, cascadeArrival.distance, cascadeArrival.pitch];
surveyNames["haotian-falls"] = "昊天飞瀑";
for (const site of explorationPlaces) {
  const settlement = isSettlement(site);
  const [x, z] = sitePoint(site, 0, settlement ? 24 : 14);
  const yaw = explorationYaw(site) + (settlement ? 0.64 : 0.13);
  surveys[site.id] = [x, z, yaw, site.kind === "town" ? 65 : settlement ? 46 : 10, settlement ? 0.58 : 0.20];
  surveyNames[site.id] = site.name;
}
for (const { id, name, x, z, yaw, distance, pitch } of biomePlaces) {
  surveys[id] = [x, z, yaw, distance, pitch];
  surveyNames[id] = name;
}

export function arrivalView(x, z, id = placeAt(x, z).id) {
  if (id === "shrek-wolf-trial") return [x, z, Math.PI / 2, 7.6, 0.23];
  if (id === "shrek-city") return [x, z, 1.53, 9, 0.22];
  if (id === "shrek-plaza" || id === "shrek-avenue") return [x, z, Math.PI, 9, 0.22];
  const site = explorationDestinations.get(id);
  if (site && isSettlement(site)) return [x, z, explorationYaw(site), 9, 0.22];
  const view = surveys[id] ?? surveys[`world-${id}`] ?? surveys.gate;
  const [, , yaw, distance, pitch] = view;
  return [x, z, yaw, distance * 0.85, pitch];
}

function cameraClearance(origin, direction, distance) {
  const skin = 0.16;
  let nearest = Math.min(distance, world.raycastGround(origin, direction, distance + skin, 0.25) - skin);
  world.collidersNear(origin.x + direction.x * distance / 2, origin.z + direction.z * distance / 2, distance / 2 + 1.7, (c) => {
    let lo = 0, hi = nearest;
    function clip(p, d, min, max) {
      if (Math.abs(d) < 1e-8) return p >= min && p <= max;
      const a = (min - p) / d, b = (max - p) / d;
      lo = Math.max(lo, Math.min(a, b));
      hi = Math.min(hi, Math.max(a, b));
      return lo <= hi;
    }
    const roof = c.eaves || 0;
    if (!clip(origin.y, direction.y, c.y0 - skin, c.y1 + skin)) return false;
    const x = origin.x - c.x, z = origin.z - c.z;
    if (c.box) {
      const cos = Math.cos(c.rot || 0), sin = Math.sin(c.rot || 0);
      const hw = c.hw + skin + roof, hd = c.hd + skin + roof;
      if (!clip(x * cos - z * sin, direction.x * cos - direction.z * sin, -hw, hw) ||
          !clip(x * sin + z * cos, direction.x * sin + direction.z * cos, -hd, hd)) return false;
    } else {
      const a = direction.x ** 2 + direction.z ** 2;
      const b = x * direction.x + z * direction.z;
      const delta = x * x + z * z - (c.r + skin) ** 2;
      if (a < 1e-8) {
        if (delta > 0) return false;
      } else {
        const disc = b * b - a * delta;
        if (disc < 0) return false;
        const root = Math.sqrt(disc);
        lo = Math.max(lo, (-b - root) / a);
        hi = Math.min(hi, (-b + root) / a);
        if (lo > hi) return false;
      }
    }
    nearest = Math.min(nearest, lo);
    return nearest <= skin;
  });
  return Math.max(0.25, nearest);
}

const desktop = { name: "med", shadowSize: 1536, density: 0.75, viewDist: 1600 };
const handheld = { name: "low", mobile: true, shadowSize: 1024, density: 0.35, viewDist: 850, bloom: false };
const renderDistance = { low: 1600, medium: 2400, high: 3600 };
const previewWeather = {
  clear: { cover: .24, temperature: 26 },
  rain: { cover: .93, rain: .95, wind: 1.4, windX: 6, windZ: -1, temperature: 18 },
  snow: { cover: .87, snow: .88, windX: 2, windZ: -1, temperature: -6 },
  mist: { cover: .5, mist: .76, temperature: 13 },
  dust: { cover: .27, dust: .72, wind: 1.6, windX: 7, windZ: 2, temperature: 39 },
};

export async function createMajoRegion({ scene, camera, renderer, mobile, progress, workerFinished, lab, weatherLab, start }) {
  changeTrialLake(true);
  const worldTime = createWorldTime(lab);
  const unixOrigin = performance.timeOrigin / 1000;
  Object.assign(G, {
    scene, camera, renderer, world, mode: "play",
    worldTime,
    quality: mobile ? handheld : desktop,
    floraPlacementDensity: desktop.density,
    terrainField: prepareTerrainField(workerFinished),
    params: {}, settings: {}, state: { flags: {}, playTime: 0 },
    player: { pos: new T.Vector3(), vel: new T.Vector3(), speed: 0 },
  });
  progress("正在读取地貌与素材");
  const [[x, z, yaw, distance, pitch], assets] = await Promise.all([
    start, loadMapAssets(() => progress("连接不稳，正在重新加载地图素材")),
  ]);
  G.assets = assets;
  mapPosition(G.player.pos, z - ORIGIN_Z, ORIGIN_X - x);
  G.player.pos.y = Math.max(G.player.pos.y, harborFooting(x - dongyang.x, z - dongyang.z));
  const initialTerrainFocus = G.player.pos.toArray();
  G.env.focus.copy(G.player.pos);
  const armPitch = Math.max(0, pitch);
  const radius = Math.cos(armPitch) * distance;
  camera.position.set(x + Math.sin(yaw) * radius, G.player.pos.y + 1.25 + Math.sin(armPitch) * distance,
    z + Math.cos(yaw) * radius);
  camera.rotation.set(-pitch, yaw, 0, "YXZ");
  world.onDeform((event) => G.events.emit("terrain:deformed", event));
  const loads = [
    [skySystem, "天空与云影"],
    [terrainSystem, "地形、水面与道路"],
    [floraSystem, "草场与树林"],
    [landformsSystem, "山岩与地标"],
    [structuresSystem, "街区与房屋"],
  ];
  for (const [system, label] of loads) {
    progress(`正在生成${label}`);
    await system.init(G);
  }
  progress("正在准备场景");
  terrainSystem.start();
  const woodland = createWoodland(G);
  G.flora.grass?.meadowWake.setExteriorTrees(woodland.canopiesNear);
  const districts = createDistricts(G);
  const roadside = createRoadsideLandmarks(scene, world.baseHeightAt, { mobile });
  const exploration = createExplorationLayer(scene, world, mobile);
  const desert = createDesertScenery(scene, world, mobile);
  const shrek = createShrekCity(G);
  const cascades = createCascadeLayer(scene, mobile);
  const starDouWater = createStarDouWaterLayer(scene, { mobile });
  const precipitation = !lab || weatherLab ? createWeatherPrecipitation(scene, { mobile }) : null;
  const precipitationView = {};
  let preset = previewWeather.rain, previewTransition = 0;
  let sampledAt, temperature, appliedTransition, weatherDetail = 0;
  let sheltered = false;
  const craters = createCraterEvents(world);
  const windImpactMarks = createWindImpactMarks(scene, world);
  const flightEffects = createFlightEffects(scene, world, mobile);
  const eastGateAmbient = createEastGateAmbient(scene, G.structures.places.peacefulCountry, mobile);
  const soulRingLight = createSoulRingWorldLight(scene, world);
  const wildlife = createAmbientWildlife(scene, world, G.flora, woodland, mobile);
  const starDouWildlife = createStarDouWildlife(scene, world, mobile, [
    { kind: "soft-boned-rabbit", x: 46876, z: 5932, yaw: 1.78, scale: 1.9 },
    { kind: "titan-giant-ape", x: 46901, z: 5950, yaw: 1.42, scale: 4.6 },
    { kind: "azure-bull-python", x: 46877, z: 6033, y: starDouLake.level - 2.35, yaw: 1.49, scale: 5.7 },
  ]);
  G.terrain.uniforms.trRainforest.value.set((forest.x + starDouLake.x) / 2, (forest.z + starDouLake.z) / 2, 0);

  function advanceWeather(dt, target, feet) {
    const transition = weatherLab ? previewTransition : target.transition;
    const snap = appliedTransition !== transition;
    const state = G.journeyWeather.state;
    const blend = -Math.expm1(-dt * 2);
    for (const field of weatherFields) {
      const value = target[field] ?? (field === "elevation" ? Math.max(0, world.heightAt(feet.x, feet.z))
        : field === "wind" ? 1 : 0);
      state[field] = snap ? value : T.MathUtils.lerp(state[field], value, blend);
    }
    appliedTransition = transition;
    sampledAt = target.sampledAt;
  }

  function drawPrecipitation(seconds, mapOverview) {
    const state = G.journeyWeather.state, eye = camera.position;
    sheltered = mapOverview || (state.rain + state.snow > 0.015 &&
      world.ceilingAt(eye.x, eye.z, eye.y) < eye.y + 25);
    const overcast = Math.max(state.rain, state.snow, T.MathUtils.smoothstep(state.cover, 0.4, 0.9));
    const cloudTop = cloudBase(overcast, state.elevation) + CLOUD_THICKNESS;
    const belowCloud = 1 - T.MathUtils.smoothstep(eye.y, cloudTop - 20, cloudTop);
    precipitationView.rain = state.rain * belowCloud;
    precipitationView.snow = state.snow * belowCloud;
    precipitationView.windX = state.windX;
    precipitationView.windZ = state.windZ;
    precipitationView.night = state.night;
    precipitationView.sheltered = sheltered;
    precipitation.update(seconds, camera, precipitationView, weatherDetail);
  }

  return {
    get worldMinute() { return worldTime.minute; },
    get temperature() { return temperature; },
    setWorldTime(options) {
      worldTime.setTime(options);
      skySystem.state.dome.invalidateLighting();
    },
    setWeather(kind) {
      if (!weatherLab || !Object.hasOwn(previewWeather, kind)) throw new RangeError("未知的天气预览类型");
      preset = previewWeather[kind];
      previewTransition++;
      skySystem.state.dome.invalidateLighting();
    },
    setEastGateLighting: eastGateAmbient.setLighting,
    setSoulRingLight: soulRingLight.update,
    soulRingLighting: soulRingLight.inspect,
    ambienceAt({ x, y, z }, out) {
      ambienceMix(x, z, Math.max(0, y - flightGround(x, z, y)), G.journeyWeather.state.night, out);
      out.wind = Math.min(1, out.wind * G.journeyWeather.state.wind);
    },
    weather() {
      if (!lab && appliedTransition === undefined) return "pending";
      const weather = G.journeyWeather.state;
      const sky = skySystem.state;
      if (weather.snow > 0.1 && weather.snow >= weather.rain) return "snow";
      if (Math.max(sky.rain, weather.rain) > 0.1) return "showers";
      if (weather.dust > 0.18) return "dust";
      if (weather.mist > 0.22) return "mist";
      const cover = sky.cloud ?? weather.cover;
      if (cover > 0.62) return "overcast";
      if (cover > 0.41) return "cloudy";
      return weather.night > 0.5 ? "night" : "clear";
    },
    mapSample(x, z) {
      const h = world.heightAt(x, z);
      return { h, road: world.roadDist(x, z), water: Number.isFinite(world.waterLevelAt(x, z, h)) };
    },
    resize(width, height) {
      G.events.emit("resize", { w: width, h: height });
    },
    setRenderQuality(profile) {
      weatherDetail = profile.detail;
      const far = renderDistance[profile.distance];
      if (camera.far !== far) {
        camera.far = far;
        camera.updateProjectionMatrix();
      }
      G.events.emit("video:quality", profile);
    },
    draw(dt, seconds, now, feet, flight, mapOverview, serverWeather) {
      assets.startDecorations();
      const unixSeconds = unixOrigin + now / 1000;
      worldTime.sample(seconds, unixSeconds);
      G.params.mapOverview = mapOverview;
      G.time.t = G.state.playTime = seconds;
      G.time.dt = G.time.rdt = dt;
      G.time.frame++;
      craters.advance(lab ? seconds : performance.now() / 1000);
      windImpactMarks.update(now / 1000);
      G.player.pos.copy(feet);
      G.terrain.uniforms.trRainforest.value.z = starDouForestDistance(feet.x, feet.z) < 2350 ? 1 : 0;
      flightEffects.update(dt, seconds, G.player, feet, flight);
      G.env.focus.copy(feet);
      const target = weatherLab ? preset : serverWeather;
      temperature = target?.temperature;
      if (target) advanceWeather(dt, target, feet);
      for (const [system] of loads) system.update?.(dt, dt);
      if (appliedTransition !== undefined) drawPrecipitation(seconds, mapOverview);
      camera.updateMatrixWorld();
      for (const [system] of loads) system.lateUpdate?.(dt, dt);
      woodland.update(camera);
      districts.update(camera, G.journeyWeather.state.night);
      roadside.update(camera);
      exploration.update(camera, feet);
      desert.update(camera);
      shrek.update(camera, seconds);
      cascades.update(camera);
      starDouWater.update(camera, seconds, G.journeyWeather.state.night);
      eastGateAmbient.update(camera, seconds, G.journeyWeather.state.night);
      wildlife.update(feet, seconds, camera);
      starDouWildlife.update(feet, camera, seconds);
      G.renderFrame();
    },
    inspect(x, z) { return world.sample(x, z); },
    flightGround,
    // Flight predicts from a global height field. Near the ground, put the
    // feet at the same clearance over the terrain that is actually drawn.
    flightHeight(x, z, y, netX, netZ, space) {
      if (!space?.contains(netX, netZ)) {
        const terrain = world.heightAt(x, z);
        return Math.max(y, world.seaLevel, world.waterLevelAt(x, z, terrain), terrain);
      }
      const raw = space.terrain(netX, netZ);
      const ground = Math.max(space.sea, raw);
      const surface = space.surface(netX, netZ, Math.round(y * 100), raw);
      if (surface > ground) return y;
      const clearance = Math.max(0, y - ground / 100);
      const terrain = world.heightAt(x, z);
      const local = Math.max(world.seaLevel, world.waterLevelAt(x, z, terrain), terrain);
      const delta = local - ground / 100;
      const near = 1 - T.MathUtils.smoothstep(clearance, 4, 30 + 2 * Math.abs(delta));
      return Math.max(local, y + delta * near);
    },
    footGround(x, z, referenceY) { return world.groundAt(x, z, referenceY, .30); },
    craters,
    windImpact(event) { return windImpactMarks.add(event, event.at ?? performance.now() / 1000); },
    resetWindImpacts: windImpactMarks.clear,
    resetFlightEffects: flightEffects.clear,
    meadowWake(x, z) { return G.flora.grass?.meadowWake?.field.at(x, z, G.time.t); },
    withoutAirborneFlora(capture) {
      const layers = G.flora.grass?.meadowWake.mesh.layers;
      if (!layers) return capture();
      const mask = layers.mask;
      layers.disableAll();
      try { return capture(); }
      finally { layers.mask = mask; }
    },
    peerSkim(x, z, y, speed) {
      const clearance = y - world.seaLevel;
      if (clearance > 1.45 || clearance < 0 || speed < 5) return false;
      return G.water.wake(x, z, Math.min(.7, speed * .032) * (1 - clearance / 1.65));
    },
    deformation(x, z) { return world.deformOffsetAt(x, z); },
    flightGeometry() {
      const staticHeight = (x, z) => world.heightAt(x, z) - world.deformOffsetAt(x, z);
      const solids = [];
      for (const shapes of [world.colliders, world.platforms]) {
        for (const shape of shapes) {
          const { x, z, box, hw, hd, r, rot, y0, y1, top, thick } = shape;
          if (shape.dead || shape.tag === "exploration") continue;
          if (shape.tag === "flora" && !shape.prop) continue;
          const nx = Math.round((z - ORIGIN_Z) * 100), nz = Math.round((ORIGIN_X - x) * 100);
          const slab = shapes === world.platforms;
          const low = slab ? top - thick : y0;
          const high = slab ? top : y1;
          const terrain = staticHeight(x, z);
          solids.push([nx, nz, Math.min(65535, Math.ceil((box ? hw : r) * 100)),
            box ? Math.min(65535, Math.ceil(hd * 100)) : 0,
            box ? Math.fround((rot || 0) + Math.PI / 2) : 0,
            Math.floor((Number.isFinite(low) ? low : terrain - 10) * 100),
            Math.ceil((Number.isFinite(high) ? high : terrain + 30) * 100), Number(slab)]);
        }
      }
      return solids;
    },
    cameraClearance,
    navigationWalls() {
      return world.colliders.filter((wall) => {
        if (wall.dead || wall.tag === "district" || wall.tag === "exploration" || (wall.tag === "flora" && !wall.prop)) return false;
        const ground = world.heightAt(wall.x, wall.z);
        const low = wall.prop || lowScenery.has(wall.tag);
        return wall.y1 > ground + (low ? 0.2 : 0.65) && wall.y0 < ground + 1.74;
      }).map(({ x, z, box, hw, hd, rot, r, prop, tag }) => ({
        x: z - ORIGIN_Z, z: ORIGIN_X - x,
        halfX: box ? hw : r, halfZ: box ? hd : 0,
        yaw: box ? (rot || 0) + Math.PI / 2 : 0, prop: prop ?? tag,
      }));
    },
    stats() {
      const weather = G.journeyWeather.state;
      return {
        initialTerrainFocus,
        flightEffects: { ...flightEffects.stats(), water: G.water?.flightWakeStats(),
          meadow: G.flora.grass?.meadowWake?.stats },
        mapAssets: assets.stats(),
        terrainFieldSource: G.terrainFieldSource,
        terrain: G.terrain.stats(),
        renderDraws: renderer.info.render.calls,
        renderTriangles: renderer.info.render.triangles,
        flora: G.flora.stats?.(),
        grassQuality: G.flora.grass?.quality(),
        water: G.water.stats?.(),
        woodland: woodland.stats(),
        district: districts.stats(),
        roadside: roadside.stats(),
        exploration: exploration.stats(),
        desert: desert.stats(),
        shrek: shrek.stats(),
        cascade: cascades.stats(),
        starDouWater: starDouWater.stats(),
        eastGateAmbience: eastGateAmbient.stats(),
        wildlife: wildlife.stats(),
        starDouWildlife: starDouWildlife.stats(),
        ...(lab && { butterflies: wildlife.butterflyStats() }),
        fantasyWildlife: wildlife.fantasyStats(),
        renderDistance: camera.far,
        renderSize: G.post.renderSize.toArray(),
        skyCaptures: skySystem.state.dome.lowCaptures,
        worldTime: { ...worldTime.snapshot(), night: G.journeyWeather.state.night,
          sunlight: G.journeyWeather.state.sunlight, elevation: G.journeyWeather.state.sunElevation },
        ...(precipitation && { weather: {
          ...Object.fromEntries(weatherFields.map((field) => [field, weather[field]])),
          ...precipitation.stats(), sampledAt, temperature, sheltered,
        } }),
        renderFeatures: G.post.features(),
        videoEffects: G.post.videoEffects(),
        structures: Object.keys(G.structures.places),
        colliders: world.colliders.length,
        errors: G.errors.map(({ where, message }) => ({ where, message })),
      };
    },
    move(position, x, z) {
      const y = position.y;
      position.x = x;
      position.z = z;
      position.y = world.groundAt(x, z, y);
      world.resolveCollisions(position, 0.32, 1.74);
      woodland.resolveCollisions(position, 0.32, 1.74);
      position.y = world.groundAt(position.x, position.z, y);
    },
  };
}
