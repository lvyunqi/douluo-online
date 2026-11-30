import * as T from "three";
import { FixedStepAccumulator } from "@worldforge/web";
import { traveler, prepareAvatar } from "./traveler.js";
import { Guests } from "./guests.js";
import { Controls } from "./controls.js";
import { createMapHud } from "./world/map-hud.js";
import { createRenderQuality } from "./world/render-quality.js";

const el = (id) => document.getElementById(id);
const canvas = el("world"),
  labels = el("names"),
  status = el("status");
function message(text) {
  status.textContent = text;
  status.hidden = !text;
}
const params = new URLSearchParams(location.search);
const lab = params.get("view") === "assets";
const surfaceTools = !lab && params.get("tools") === "terrain";
const touchDevice =
  matchMedia("(pointer: coarse)").matches || navigator.maxTouchPoints > 0;
const loading = el("loading");
const loadMessage = el("loading-message");
const loadFill = el("load-fill");
const loadProgress = el("load-progress");
const loadCount = el("load-count");
const loadButton = el("loading-enter");
const orientationNote = el("orientation-note");
const packageLabels = {
  character: "角色模型",
  scene: "场景素材",
  network: "多人连接",
};
const packageStates = { character: "loading", scene: "loading", network: "loading" };
const packageNodes = {
  character: el("load-character"),
  scene: el("load-scene"),
  network: el("load-network"),
};
const requiredPackages = lab ? [] : ["character", "scene", "network"];
let loadingReady = lab;
let gameStarted = lab;
let typefaceRequested = false;
const mapHud = createMapHud(el("map-hud"), touchDevice);
mapHud.place("史莱克东门", "学院东门 · 猎魂路");

el("metrics").hidden = true;
if (lab) message("");

function scheduleTypeface() {
  if (typefaceRequested) return;
  typefaceRequested = true;
  const load = async () => {
    try {
      await import("./ui-fonts.css");
      await document.fonts?.load('400 14px "Douluo WenKai"', "史莱克东门");
      document.documentElement.classList.add("ui-font-ready");
    } catch {
      // System CJK fonts remain available if the optional typeface cannot load.
    }
  };
  if ("requestIdleCallback" in window)
    window.requestIdleCallback(load, { timeout: 1800 });
  else setTimeout(load, 1200);
}

function enterWorld() {
  if (gameStarted) return;
  gameStarted = true;
  loading.hidden = true;
  el("map-hud").hidden = false;
  el("metrics").hidden = false;
  showControls();
  scheduleTypeface();
}

function showControls() {
  el("planet-link").hidden = false;
  el("terrain-tool").hidden = !surfaceTools;
  el("hint").textContent = touchDevice ? "左侧移动 · 右侧环视" : "WASD 移动 · 拖动环视";
  el("hint").hidden = false;
  setTimeout(() => (el("hint").hidden = true), 7000);
}

async function enterMobileWorld() {
  loadButton.disabled = true;
  loadButton.textContent = "正在切换横屏";
  try {
    if (!document.fullscreenElement && document.documentElement.requestFullscreen)
      await document.documentElement.requestFullscreen({ navigationUI: "hide" });
  } catch {
    // Orientation can still be requested on browsers that do not grant fullscreen.
  }
  try {
    if (typeof screen.orientation?.lock === "function")
      await screen.orientation.lock("landscape");
  } catch {
    // The loading view keeps a manual rotation path for browsers without orientation lock.
  }
  if (matchMedia("(orientation: landscape)").matches) {
    enterWorld();
    return;
  }
  loadButton.disabled = false;
  loadButton.textContent = "竖屏继续";
  loadButton.onclick = enterWorld;
  orientationNote.hidden = false;
  orientationNote.textContent = "浏览器未完成横屏切换。旋转手机后会自动进入，也可以继续游玩。";
}

function updateLoading() {
  if (lab) return;
  const readyCount = requiredPackages.filter(
    (name) => packageStates[name] === "ready",
  ).length;
  const failed = requiredPackages.find(
    (name) => packageStates[name] === "failed",
  );
  const next = requiredPackages.find(
    (name) => packageStates[name] !== "ready",
  );
  for (const name of requiredPackages) {
    const node = packageNodes[name];
    node.dataset.state = packageStates[name];
    node.querySelector(".package-state").textContent =
      packageStates[name] === "ready"
        ? "就绪"
        : packageStates[name] === "failed"
          ? "失败"
            : packageStates[name] === "connecting"
              ? "重试中"
              : "准备中";
  }
  loadCount.textContent = `${readyCount} / ${requiredPackages.length}`;
  loadFill.style.width = `${(readyCount / requiredPackages.length) * 100}%`;
  loadProgress.setAttribute("aria-valuenow", String(readyCount));

  if (failed) {
    loadMessage.textContent = `${packageLabels[failed]}加载失败，请检查网络后重试`;
    loadButton.hidden = false;
    loadButton.disabled = false;
    loadButton.textContent = "重新加载";
    loadButton.onclick = () => location.reload();
    orientationNote.hidden = true;
    return;
  }

  if (readyCount < requiredPackages.length) {
    loadMessage.textContent =
      packageStates[next] === "connecting"
        ? "多人连接中断，正在自动重试"
        : `正在加载${packageLabels[next]}`;
    return;
  }

  loadingReady = true;
  loading.dataset.ready = "true";
  loadMessage.textContent = "必要资源已就绪";
  if (!touchDevice || matchMedia("(orientation: landscape)").matches) {
    enterWorld();
    return;
  }
  loadButton.hidden = false;
  loadButton.disabled = false;
  loadButton.textContent = "进入横屏游戏";
  loadButton.onclick = enterMobileWorld;
  orientationNote.hidden = false;
  orientationNote.textContent = "点按进入时将请求全屏与横屏显示。";
}

function setPackageState(name, state) {
  if (lab) return;
  packageStates[name] = state;
  updateLoading();
}

function onConnectionStatus(text) {
  message(text);
  if (!loadingReady && text) setPackageState("network", "connecting");
}

addEventListener("orientationchange", () => {
  if (loadingReady && touchDevice && matchMedia("(orientation: landscape)").matches)
    enterWorld();
});

updateLoading();

async function enter() {
  canvas.style.zIndex = "1";
  const renderer = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(57, 1, 0.25, 3600);
  scene.add(camera);
  const controls = new Controls(canvas, el("stick"));
  const actors = new Map();
  const aim = new T.Vector3(), focus = new T.Vector3(), anchor = new T.Vector3(), boom = new T.Vector3();
  const axes = { x: 0, z: 0 }, movement = new T.Vector3(), probe = new T.Vector3();
  const stepper = new FixedStepAccumulator(1000 / 30, 4);
  const step = { steps: 0, alpha: 0, droppedSteps: 0 };
  let localId = 0, transport, region, map;
  let width = 1, height = 1, elapsed = 0, fps = 0, frameCount = 0, meter = 0;
  let previous = performance.now(), readyAt = 0, activeSurvey = "gate", playing = true;
  let cameraDistance = 0;
  let lastPlace, arrival;
  const quality = createRenderQuality(touchDevice, (detail, scale) => region.setRenderQuality(detail, scale));
  document.addEventListener("visibilitychange", quality.resetSamples);

  function resize() {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    renderer.setPixelRatio(Math.min(devicePixelRatio, touchDevice ? 1.6 : 1.35));
    renderer.setSize(width, height, false);
    camera.aspect = width / Math.max(1, height);
    camera.updateProjectionMatrix();
    mapHud.resize();
    region?.resize(width, height);
  }
  resize();
  addEventListener("resize", resize);

  function addTraveler(id) {
    const a = traveler(id, { labelLayer: labels });
    scene.add(a.body);
    actors.set(id, a);
    return a;
  }

  function setActors(frame, id, reset) {
    localId = id;
    const present = new Set();
    for (const p of frame) {
      present.add(p.id);
      let actor = actors.get(p.id);
      if (!actor) {
        actor = addTraveler(p.id);
        actor.name.classList.toggle("mine", p.id === id);
        actor.body.rotation.y = controls.yaw + Math.PI;
        map.mapPosition(actor.body.position, p.x, p.z);
      }
      actor.x = p.x;
      actor.z = p.z;
      actor.last = performance.now();
      if (reset && p.id === id) {
        map.mapPosition(actor.body.position, p.x, p.z);
        focus.copy(actor.body.position).y += 1.25;
        cameraDistance = 0;
      }
    }
    for (const [key, actor] of actors) {
      if (present.has(key)) continue;
      scene.remove(actor.body);
      actor.dispose();
      actors.delete(key);
    }
    if (actors.has(id)) {
      if (arrival) {
        const cleanUrl = new URL(location.href);
        cleanUrl.searchParams.delete("region");
        history.replaceState(history.state, "", cleanUrl);
        arrival = undefined;
      }
      setPackageState("network", "ready");
    }
  }

  function select(id) {
    if (!Object.hasOwn(map.surveys, id)) throw Error("未知地图取景点");
    activeSurvey = id;
    const [x, z, yaw, distance, pitch] = map.surveys[id];
    const actor = actors.get(localId);
    map.mapPosition(actor.body.position, z - map.ORIGIN_Z, map.ORIGIN_X - x);
    region.move(actor.body.position, actor.body.position.x, actor.body.position.z);
    actor.body.rotation.y = yaw + Math.PI;
    focus.copy(actor.body.position).y += 1.25;
    Object.assign(controls, { yaw, distance, pitch });
    cameraDistance = 0;
    mapHud.place(map.surveyNames[id], "地图展台");
    return snapshot();
  }

  function draw(dt, now) {
    const own = actors.get(localId);
    if (own) {
      const feet = own.body.position;
      aim.copy(feet).y += 1.25;
      focus.lerp(aim, 1 - Math.exp(-dt * 18));
      if (!lab) {
        const place = map.placeAt(feet.x, feet.z);
        if (place !== lastPlace) {
          lastPlace = place;
          mapHud.place(place.name, place.detail);
          el("planet-link").href = place.id ? `./planet.html?place=${place.atlasId ?? place.id}` : "./planet.html";
        }
      }
    }
    const radius = Math.cos(controls.pitch);
    boom.set(radius * Math.sin(controls.yaw), Math.sin(controls.pitch), radius * Math.cos(controls.yaw));
    const free = region.cameraClearance(focus, boom, controls.distance);
    cameraDistance = cameraDistance === 0 || free < cameraDistance
      ? free
      : T.MathUtils.lerp(cameraDistance, free, 1 - Math.exp(-dt * 5));
    camera.position.copy(focus).addScaledVector(boom, cameraDistance);
    camera.lookAt(focus);
    mapHud.heading(controls.yaw);
    camera.updateMatrixWorld();
    for (const actor of actors.values()) {
      anchor.copy(actor.body.position).y += 2.25;
      anchor.project(camera);
      actor.name.hidden = lab || anchor.z > 1 || anchor.z < -1 || Math.abs(anchor.x) > 1.1 || Math.abs(anchor.y) > 1.1;
      if (!actor.name.hidden)
        actor.name.style.transform = `translate(${Math.round((anchor.x * 0.5 + 0.5) * width)}px,${Math.round((0.5 - anchor.y * 0.5) * height)}px) translate(-50%,-100%)`;
    }
    region.draw(dt, elapsed, own?.body.position ?? focus);
    frameCount++;
    if (now - meter >= 650) {
      const rate = frameCount * 1000 / Math.max(1, now - meter);
      fps = rate < 5 ? Math.round(rate * 10) / 10 : Math.round(rate);
      el("fps-value").textContent = String(fps);
      el("rtt-value").textContent = transport?.rtt ? String(transport.rtt) : "—";
      el("metrics").dataset.state = transport?.ready ? "online" : "waiting";
      frameCount = 0;
      meter = now;
    }
  }

  function tick(dt, now) {
    stepper.advance(dt * 1000, step);
    controls.sample(axes);
    const own = actors.get(localId);
    if (own) {
      const pos = own.body.position, x = pos.x, z = pos.z;
      for (let n = 0; n < step.steps; n++) {
        probe.copy(pos);
        region.move(probe, pos.x + axes.x / 6, pos.z + axes.z / 6);
        if (transport?.ready) {
          const dx = (probe.z - pos.z) * 6, dz = (pos.x - probe.x) * 6;
          const scale = Math.max(1, Math.hypot(dx, dz));
          transport.input(dx / scale, dz / scale, now);
        }
        pos.copy(probe);
      }
      if (transport?.ready) {
        const blend = 1 - Math.exp(-dt * 7);
        const lead = Math.min(0.14, Math.max(0, (now - own.last) / 1000) + transport.rtt / 2000);
        const serverX = map.ORIGIN_X - own.z + axes.x * 5 * lead;
        const serverZ = map.ORIGIN_Z + own.x + axes.z * 5 * lead;
        region.move(pos, pos.x + (serverX - pos.x) * blend, pos.z + (serverZ - pos.z) * blend);
      }
      const distance = Math.hypot(pos.x - x, pos.z - z);
      own.amount += (Math.min(1, distance / Math.max(dt, 0.001) / 5) - own.amount) * (1 - Math.exp(-dt * 9));
      if (distance > 0.003) {
        const angle = Math.atan2(pos.x - x, pos.z - z) - own.body.rotation.y;
        own.body.rotation.y += Math.atan2(Math.sin(angle), Math.cos(angle)) * (1 - Math.exp(-dt * 10));
      }
    }
    for (const [id, actor] of actors) {
      if (id !== localId) {
        const pos = actor.body.position;
        map.mapPosition(movement, actor.x, actor.z, pos.y);
        const dx = movement.x - pos.x, dz = movement.z - pos.z;
        const blend = 1 - Math.exp(-dt * 11);
        actor.amount += (Math.min(1, Math.hypot(dx, dz) * 2.2) - actor.amount) * blend;
        if (Math.hypot(dx, dz) > 0.01) {
          const angle = Math.atan2(dx, dz) - actor.body.rotation.y;
          actor.body.rotation.y += Math.atan2(Math.sin(angle), Math.cos(angle)) * blend;
        }
        region.move(pos, pos.x + dx * blend, pos.z + dz * blend);
      }
      for (let n = 0; n < step.steps; n++) actor.pose(1 / 30, actor.amount * 5);
    }
  }

  function snapshot() {
    const p = actors.get(localId)?.body.position;
    return {
      ready: readyAt > 0, readyAt, online: !!(readyAt && transport?.ready), id: localId, fps, rtt: transport?.rtt,
      position: p?.toArray(), camera: camera.position.toArray(), survey: activeSurvey,
      geography: p && map.chartLocation(p.x, p.z),
      quality: quality.snapshot(),
      players: [...actors].map(([id, a]) => ({ id, x: a.x, z: a.z })),
      ...(region?.stats() ?? {}),
    };
  }

  window.eastGate = { snapshot };
  const avatar = prepareAvatar().then(() => setPackageState("character", "ready"), (error) => {
    setPackageState("character", "failed");
    throw error;
  });
  map = await import("./world/majo-region.js");
  const initialSurvey = lab ? params.get("asset") || "gate" : "gate";
  const view = Object.hasOwn(map.surveys, initialSurvey) ? map.surveys[initialSurvey] : map.surveys.gate;
  let start = view, bufferedFrame, bufferedCrater;
  arrival = lab ? undefined : map.destinations.get(params.get("region"));
  if (arrival) {
    el("loading-title").textContent = arrival.name;
    document.title = `${arrival.name} · 斗罗大陆`;
  }

  function applyCrater(event, receivedAt) {
    const now = performance.now() / 1000;
    const ttl = event && event.ttl - (now - receivedAt);
    region.craters.synchronize(ttl > 0 ? {
      ...event, x: map.ORIGIN_X - event.z, z: map.ORIGIN_Z + event.x, ttl,
    } : null, now);
  }

  if (!lab) {
    // Load models and bake the terrain field during admission. Wait for the saved
    // position before sampling neighbourhood geometry, including on a reload.
    let resolveStart;
    start = new Promise((resolve) => { resolveStart = resolve; });
    transport = new Guests((players, id, reset) => {
      if (region) {
        setActors(players, id, reset);
        return;
      }
      bufferedFrame = [players, id, true];
      const self = players.find((player) => player.id === id);
      if (self) {
        resolveStart?.(map.arrivalView(map.ORIGIN_X - self.z, map.ORIGIN_Z + self.x, arrival?.id));
        resolveStart = undefined;
      }
    }, onConnectionStatus, arrival?.route, (event) => {
      const now = performance.now() / 1000;
      if (region) applyCrater(event, now);
      else bufferedCrater = [event, now];
    });
  }
  [region] = await Promise.all([
    map.createMajoRegion({ scene, camera, renderer, mobile: touchDevice, lab, start, progress: (label) => {
      if (packageStates.scene === "loading") loadMessage.textContent = label;
    } }),
    avatar,
  ]);
  resize();
  setPackageState("scene", "ready");
  if (lab) {
    localId = 10000000;
    await addTraveler(localId).ready;
    select(initialSurvey);
    window.assetLab = {
      list: () => Object.keys(map.surveys),
      select,
      setView: ({ yaw = controls.yaw, pitch = controls.pitch, distance = controls.distance }) => {
        if (![yaw, pitch, distance].every(Number.isFinite)) throw new RangeError("无效的地图取景参数");
        controls.yaw = yaw;
        controls.pitch = T.MathUtils.clamp(pitch, 0.10, 1.32);
        controls.distance = T.MathUtils.clamp(distance, 3.8, 16);
        cameraDistance = 0;
      },
      snapshot,
      sample: (x, z) => region.inspect(x, z),
      navigationWalls: () => region.navigationWalls(),
      crater: (event) => region.craters.add(event),
      craterState: () => region.craters.snapshot(),
      deformation: (x, z) => region.deformation(x, z),
      resetTime: () => {
        elapsed = 0;
        region.craters.reset();
      },
      setQuality: (level) => quality.force(level),
      profileQuality: (intervals) => {
        for (const ms of intervals) quality.update(ms / 1000);
        return quality.snapshot();
      },
      probeMove: (x, z, dx, dz) => {
        const point = new T.Vector3();
        map.mapPosition(point, z - map.ORIGIN_Z, map.ORIGIN_X - x);
        const steps = Math.max(1, Math.min(1000, Math.ceil(Math.hypot(dx, dz) / 0.15)));
        const from = point.toArray();
        for (let n = 0; n < steps; n++)
          region.move(point, point.x + dx / steps, point.z + dz / steps);
        return { from, to: point.toArray() };
      },
      setPlaying: (value) => { playing = Boolean(value); },
      step: (frames = 1) => {
        const dt = Math.min(600, Math.max(0, frames | 0)) / 60;
        elapsed += dt;
        draw(dt, performance.now());
        return snapshot();
      },
      capture: () => { draw(0, performance.now()); return canvas.toDataURL(); },
    };
    loading.hidden = true;
    el("map-hud").hidden = false;
    scheduleTypeface();
    showControls();
  } else {
    const [x, z, yaw, distance, pitch] = await start;
    Object.assign(controls, { yaw, distance, pitch });
    map.mapPosition(focus, z - map.ORIGIN_Z, map.ORIGIN_X - x).y += 1.25;
    if (bufferedFrame) setActors(...bufferedFrame);
    if (bufferedCrater) applyCrater(...bufferedCrater);
    bufferedFrame = bufferedCrater = undefined;
    if (surfaceTools) {
      const terrainTool = el("terrain-tool");
      terrainTool.onclick = () => transport.testTerrain();
      window.eastGate.terrain = {
        sample: (x, z) => region.inspect(x, z).h,
        events: () => region.craters.snapshot().active,
      };
    }
  }
  readyAt = performance.now();
  previous = meter = readyAt;

  function frame(now) {
    requestAnimationFrame(frame);
    const realDt = Math.max(0, (now - previous) / 1000);
    const dt = Math.min(0.1, realDt);
    previous = now;
    if (!playing) return;
    if (!lab && gameStarted && !document.hidden) quality.update(realDt);
    elapsed += dt;
    tick(dt, now);
    draw(dt, now);
  }
  requestAnimationFrame(frame);
}

enter().catch((error) => {
  console.error(error);
  if (packageStates.character !== "failed") setPackageState("scene", "failed");
  if (lab) {
    loading.hidden = false;
    loadMessage.textContent = "地图加载失败，请刷新重试";
  }
});
