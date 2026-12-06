import * as T from "three";
import { FixedStepAccumulator } from "@worldforge/web";
import { traveler, prepareAvatar } from "./traveler.js";
import { Guests } from "./guests.js";
import { GuestPrediction, GuestTrail, SnapshotClock, TICK_MS } from "./world/guest-motion.js";
import { loadGuestNavigation } from "./world/guest-navigation.js";
import { clampCameraDistance, clampCameraPitch, Controls } from "./controls.js";
import { createCombatHud } from "./combat-hud.js";
import { wolfTrialSample } from "./world/soul-beasts/wolf-training-skills.js";
import { createGameSettings } from "./settings.js";
import { createKeyBindings, gameplayKey, keyLabel, setShortcut } from "./key-bindings.js";
import { createPlayerPanel } from "./player-panel.js";
import { readAppearance, saveAppearance } from "./character/appearance.js";
import { openAppearanceEditor } from "./character/editor.js";
import { createGameAtlas, createMapHud } from "./world/map-hud.js";
import { createRenderQuality, renderDevice } from "./world/render-quality.js";
import { videoGroups } from "./video-settings.js";
import { trackGeometryResidency } from "./world/geometry-residency.js";
import { createFlightHud } from "./flight-hud.js";
import { syncSoulRingAction } from "./touch-actions.js";
import { canLand, wrap } from "./world/flight-motion.js";
import { SoulRingCeremony } from "./world/soul-ring-ceremony.js";
import { createWorldAmbience } from "./world/world-ambience.js";

const el = (id) => document.getElementById(id);

export async function startGame({
  lab, touchDevice, fail, progress, connection, network, workerFinished, ready, initialTicket,
  authenticationRequired,
}) {
  const params = new URLSearchParams(location.search);
  const canvas = el("world"), labels = el("names"), status = el("status");
  const atlasLink = el("planet-link"), atlasPath = atlasLink.getAttribute("href");
  const surfaceTools = !lab && params.get("tools") === "terrain";
  const navigationHud = el("navigation-hud");
  const mapHud = createMapHud(el("map-hud"), navigationHud);
  const flightLab = lab && params.get("flight") === "1";
  const soulRingLab = lab && params.get("soul-rings") === "1";
  const combatLab = lab && params.get("combat") === "1";
  const wolfLab = combatLab && params.get("asset") === "shrek-wolf-trial";
  const ambienceLab = lab && params.get("ambience") === "1";
  const weatherLab = lab && params.get("weather") === "1";
  const explorationLab = lab && params.get("exploration") === "1";
  let explorationJournal;
  const ambience = (!lab || ambienceLab) ? createWorldAmbience() : null;
  const actionWheel = el("action-wheel");
  const keyBindings = createKeyBindings();
  const desktopPointer = matchMedia("(pointer: fine)");
  const key = (action) => keyLabel(keyBindings.codes(action)[0]);
  const directionKeys = () => ["forward", "left", "backward", "right"].map(key).join(" ");
  const canPlay = () => gameStarted && !el("game").inert && !atlas.open && !settings.open && !playerPanel.open && !appearanceDialog.open;
  const flightSoulRingToggle = el("flight-soul-ring-toggle");
  flightSoulRingToggle.addEventListener("click", toggleSoulRings);
  const flightHud = createFlightHud(el("flight-gauge"), actionWheel, el("stick"), el("flight-notice"));
  mapHud.place("史莱克东门", "学院东门 · 猎魂路");
  let gameStarted = false;
  let hintTimer, shownFlightHint = false;
  status.hidden = true;

  function unlockAmbience(event) {
    if (event.isTrusted && gameStarted && !el("game").inert) ambience.activate();
  }
  if (ambience) {
    for (const type of ["pointerup", "click", "keydown"]) window.addEventListener(type, unlockAmbience, { capture: true });
    document.addEventListener("visibilitychange", () => ambience.setVisible(!document.hidden));
  }

  let noticeTimer;
  function announce(text) {
    clearTimeout(noticeTimer);
    status.textContent = text;
    status.hidden = false;
    noticeTimer = setTimeout(() => { status.hidden = true; }, 9000);
  }

  function showHint(message) {
    const hint = el("hint");
    clearTimeout(hintTimer);
    hint.textContent = message;
    hint.hidden = false;
    hintTimer = setTimeout(() => { hint.hidden = true; }, 6200);
  }

  function updateWeatherHud() {
    mapHud.weather(region.weather(), region.temperature);
  }

  function enterWorld() {
    gameStarted = true;
    if (navigator.userActivation?.isActive) ambience?.activate();
    el("map-hud").hidden = false;
    el("metrics").hidden = lab;
    el("hud-speed").hidden = lab && !flightLab;
    el("stick").hidden = false;
    actionWheel.hidden = (lab && !flightLab && !soulRingLab) || !touchDevice;
    navigationHud.hidden = false;
    if (!lab || ambienceLab) settings.show();
    if (!lab || combatLab) combat.show();
    updateWeatherHud();
    el("terrain-tool").hidden = !surfaceTools;
    if (!desktopPointer.matches && touchDevice) showHint("左侧摇杆移动 · 动作键下滑飞行 / 上滑魂环");
    else if (lab) showHint(`${directionKeys()} 移动 · ${key("jump")} 跳跃 · ${key("flight")} 起飞 · ${key("soulRings")} 开关魂环`);
    if (wolfLab) window.assetLab.wolf(5);
    else if (combatLab) window.assetLab.combat();
    if (softwareRendering) announce(quality.snapshot().pinned
      ? "检测到软件渲染（未使用显卡加速），自动画质已锁定最低档。"
      : "检测到软件渲染（未使用显卡加速），当前使用手动画质，可能非常卡顿。");
  }

  function onConnectionStatus(text) {
    clearTimeout(noticeTimer);
    status.textContent = text;
    status.hidden = !text;
    connection(text);
  }

  const renderer = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
  const gpu = renderDevice(renderer.getContext());
  const geometryResidency = touchDevice ? trackGeometryResidency(renderer) : null;
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(57, 1, 0.25, 3600);
  scene.add(camera);
  const combat = createCombatHud(scene, canPlay, (slot) =>
    !lab && !flying.mode &&
    actors.get(localId)?.canJump && transport?.cast(slot), touchDevice, keyBindings);
  const combatTargetPosition = (id) => actors.get(id)?.body.position;
  const controls = new Controls(canvas, el("stick"), actionWheel, canPlay, toggleSoulRings, keyBindings);
  keyBindings.subscribe(controls.reset);
  const appearanceDialog = el("character-editor");
  const playerPanel = createPlayerPanel(el("game"), () => controls.reset(), editAppearance);
  let lowQualityLink = params.get("quality") === "low";
  const settings = createGameSettings(el("game"), () => controls.reset(), (preferences) => {
    lowQualityLink = false;
    quality.configure(preferences);
    transport?.saveVideoSettings(preferences);
  }, (tab) => playerPanel.show(tab), (volume) => {
    ambience?.setVolume(volume);
    if (gameStarted && navigator.userActivation?.isActive) ambience?.activate();
  }, keyBindings, () => editAppearance(localId));
  const atlas = createGameAtlas(el("game"), () => {
    controls.reset();
    resetFrameTiming();
    stepper.reset();
  }, travelTo, () => {
    const feet = actors.get(localId)?.body.position;
    return feet ? { x: feet.x, z: feet.z, yaw: controls.yaw } : null;
  });
  const interfaceShortcuts = [
    ["map", atlasLink, () => atlasLink.click()],
    ["player", el("open-player"), () => playerPanel.show("attributes")],
    ["inventory", el("open-inventory"), () => playerPanel.show("inventory")],
  ];
  if (!lab) {
    function updateInterfaceShortcuts() {
      for (const [action, button] of interfaceShortcuts) setShortcut(button, keyBindings, action);
    }
    keyBindings.subscribe(updateInterfaceShortcuts);
    updateInterfaceShortcuts();
    addEventListener("keydown", (event) => {
      if (!canPlay() || !gameplayKey(event)) return;
      const shortcut = interfaceShortcuts.find(([action]) => keyBindings.matches(action, event.code));
      if (!shortcut) return;
      event.preventDefault();
      if (!event.repeat) {
        const [, , activate] = shortcut;
        activate();
      }
    });
  }
  const actors = new Map();
  const present = new Set();
  const peerQueue = [];
  const peerView = new T.Frustum(), viewMatrix = new T.Matrix4();
  const peerBounds = new T.Sphere(new T.Vector3(), 2.4);
  const peerAnimation = { frames: 0, visible: 0, poses: 0, mounts: 0, cpuMs: 0 };
  let frameMean = 1 / 60;
  const aim = new T.Vector3(), focus = new T.Vector3(), anchor = new T.Vector3(), boom = new T.Vector3();
  const axes = { x: 0, z: 0, strength: 0 }, motion = { x: 0, z: 0 };
  const flying = { mode: 0 }, peerFlight = { mode: 0 };
  const flightInput = { turn: 0, throttle: 0, rise: 0, flags: 0, yaw: 0 };
  let flightSpaceLoading, labInput, flightClearance = 0, flightLandable = false;
  let cameraRoll = 0, lensKick = 0, boostStarted = false;
  let peerWakeAt = 0;
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const soulRings = new SoulRingCeremony(scene);
  const probe = new T.Vector3();
  const stepper = new FixedStepAccumulator(TICK_MS, 4);
  const snapshotClock = new SnapshotClock();
  const navigation = loadGuestNavigation();
  void navigation.catch(() => {});
  const step = { steps: 0, alpha: 0, droppedSteps: 0 };
  let moveSpeedBps = 10000;
  let localId = 0, transport, region, map, prediction;
  let width = 1, height = 1, elapsed = 0, fps = 0, frameCount = 0, meter = 0;
  let previous = performance.now(), readyAt = 0, activeSurvey = "gate", playing = true;
  let cameraDistance = 0;
  let lastPlace, arrival, admissionActor;
  let renderScale;
  let lastWorkMs = null;
  const intervals = new Float32Array(120), workTimes = new Float32Array(intervals.length);
  let sampleIndex = 0, sampleCount = 0;

  function resetFrameTiming() {
    quality.resetSamples();
    previous = meter = performance.now();
    frameCount = sampleCount = sampleIndex = 0;
    lastWorkMs = null;
  }

  function syncSoulRingControls() {
    actionWheel.toggleAttribute("data-soul-ring-active", soulRings.active);
    flightSoulRingToggle.setAttribute("aria-pressed", String(soulRings.active));
    syncSoulRingAction(actionWheel);
  }

  function toggleSoulRings() {
    if (!gameStarted || atlas.open || settings.open || playerPanel.open) return;
    if (soulRings.active) clearSoulRings();
    else playSoulRings();
  }

  function playSoulRings(seeds) {
    const actor = actors.get(localId);
    if (!gameStarted || !actor || atlas.open || settings.open || playerPanel.open) return;
    soulRings.reducedMotion = reducedMotion.matches;
    soulRings.root.position.copy(actor.body.position).y += actor.lift;
    const state = soulRings.play(seeds, elapsed * 1000);
    soulRings.root.visible = true;
    actionWheel.setAttribute("data-soul-ring-busy", "");
    syncSoulRingControls();
    return state;
  }

  function clearSoulRings() {
    if (!soulRings.active) return;
    soulRings.clearRings();
    actionWheel.removeAttribute("data-soul-ring-busy");
    syncSoulRingControls();
    region?.setSoulRingLight(null);
  }
  function applyQualityProfile() {
    const { detail, profile } = quality.snapshot();
    region?.setRenderQuality({ detail, ...profile });
  }

  function softwareLabel() {
    if (!softwareRendering) return "";
    return quality.snapshot().pinned ? "软件渲染 · 已锁最低档" : "软件渲染 · 手动档";
  }

  function renderDiagnostics() {
    const { level, detail, scale, preset, auto, pinned } = quality.snapshot();
    const p95 = percentile95(intervals), mainP95 = percentile95(workTimes);
    return [
      ["显卡", gpu.renderer || "—"],
      ["渲染方式", softwareRendering ? (pinned ? "软件渲染，自动档已锁定最低档" : "软件渲染，使用手动档") : "硬件加速"],
      ["画质", `${auto ? "自动" : `手动「${presetNames[preset] ?? preset}」`} · 档位 ${level} · 细节 ${detail}`],
      ["渲染分辨率", `${Math.round(scale * 100)}% · ${canvas.width}×${canvas.height}`],
      ["帧率", `${fps} FPS`],
      ["帧间隔 P95", p95 === null ? "—" : `${p95} ms`],
      ["主线程 P95", mainP95 === null ? "—" : `${mainP95} ms`],
    ];
  }

  // The asset lab keeps full control for inspection; the game pins the lowest
  // automatic rung while a software rasterizer is doing the drawing.
  const softwareRendering = gpu.software && !lab;
  const presetNames = Object.fromEntries(videoGroups.preset[0][2]);
  const quality = createRenderQuality(touchDevice, (_detail, scale) => {
    applyQualityProfile();
    if (scale !== renderScale) {
      renderScale = scale;
      resize();
    }
  }, { software: softwareRendering });
  renderScale = quality.snapshot().scale;
  document.addEventListener("visibilitychange", resetFrameTiming);

  function resize() {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    const baseRatio = Math.min(devicePixelRatio, touchDevice ? 1.6 : 1.35);
    renderer.setDrawingBufferSize(Math.max(1, width), Math.max(1, height), baseRatio * renderScale);
    camera.aspect = width / Math.max(1, height);
    camera.updateProjectionMatrix();
    region?.resize(width, height);
  }
  if (lowQualityLink) {
    const preferences = { preset: "low" };
    settings.setVideo(preferences);
    quality.configure(preferences);
  }
  resize();
  new ResizeObserver(resize).observe(canvas);

  function addTraveler(id) {
    const peer = id !== localId;
    const a = traveler(id, { labelLayer: labels, peer, appearance: peer ? null : readAppearance(id) });
    a.lastPoseAt = -Infinity;
    scene.add(a.body);
    actors.set(id, a);
    return a;
  }

  function editAppearance(id, onSave) {
    if (id !== localId || !actors.has(id)) return false;
    controls.reset();
    openAppearanceEditor(readAppearance(id), value => {
      saveAppearance(value, id);
      actors.get(id)?.setAppearance(value);
      onSave?.();
    });
    return true;
  }

  function resetLocal(x, z, seq) {
    const actor = actors.get(localId);
    prediction.reset(x, z, seq);
    flying.mode = controls.flightMode = 0;
    controls.resetFlightView();
    flightClearance = 0;
    flightLandable = false;
    region.resetFlightEffects();
    flightHud.update(performance.now(), flying, 0, false, false);
    actor.motionDistance = 0;
    actor.motionReset = true;
    stepper.reset();
  }

  let peerFlightMapRequested = false;
  function loadFlightMap(quiet = false) {
    return flightSpaceLoading ??= import("./world/flight-space.js")
      .then(({ loadFlightSpace }) => loadFlightSpace())
      .then((space) => { prediction.flightSpace = space; return space; })
      .catch((error) => {
        flightSpaceLoading = undefined;
        if (!quiet || controls.flightRequest) {
          controls.flightRequest = false;
          flightHud.notice("飞行地图加载失败，请重试");
        }
        console.error(error);
      });
  }

  async function travelTo(id) {
    const destination = map.destinations.get(id);
    if (!destination || !transport) throw new Error("这里暂时无法传送。");
    const { x, z, seq } = await transport.travel(destination.route);
    const own = actors.get(localId);
    if (!own) throw new Error("连接中断，重连后可重试传送。");
    own.x = x / 100;
    own.z = z / 100;
    map.mapPosition(own.body.position, own.x, own.z);
    const feet = own.body.position;
    const [, , yaw, distance, pitch] = map.arrivalView(feet.x, feet.z, id);
    resetLocal(x, z, seq);
    controls.reset();
    Object.assign(controls, { yaw, distance, pitch });
    own.body.rotation.y = yaw + Math.PI;
    focus.copy(feet).y += 1.25;
    cameraDistance = 0;
  }

  function setActors(frame, id, reset, serverTick, ack, receivedAt) {
    localId = id;
    const time = frame.length ? snapshotClock.push(serverTick, receivedAt, reset) : 0;
    present.clear();
    for (const p of frame) {
      present.add(p.id);
      let actor = actors.get(p.id);
      if (!actor) {
        actor = addTraveler(p.id);
        actor.name.classList.toggle("mine", p.id === id);
        actor.body.rotation.y = controls.yaw + Math.PI;
        if (p.id === id) map.mapPosition(actor.body.position, p.x / 100, p.z / 100);
        else actor.body.position.set(map.ORIGIN_X - p.z / 100, 0, map.ORIGIN_Z + p.x / 100);
        actor.trail = p.id === id ? null : new GuestTrail();
        actor.motionReset = true;
      }
      actor.x = p.x / 100;
      actor.z = p.z / 100;
      actor.setDisplayName(p.name);
      if (p.id !== id) {
        if (actor.trail.push(p.x, p.z, time, p.flight)) {
          actor.motionReset = true;
          actor.jumpAt = undefined;
        }
      } else if (reset) {
        resetLocal(p.x, p.z);
        prediction.flight = p.flight && { ...p.flight };
        map.mapPosition(actor.body.position, actor.x, actor.z);
        focus.copy(actor.body.position).y += 1.25;
        cameraDistance = 0;
      } else if (prediction.reconcile(p.x, p.z, ack, p.flight)) {
        actor.motionReset = true;
        map.mapPosition(actor.body.position, prediction.x / 100, prediction.z / 100);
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
    const own = actors.get(id);
    if (own) {
      if (arrival) {
        const cleanUrl = new URL(location.href);
        cleanUrl.searchParams.delete("region");
        history.replaceState(history.state, "", cleanUrl);
        arrival = undefined;
      }
      if (!gameStarted && admissionActor !== own) {
        admissionActor = own;
        network(false);
        own.ready.then(() => {
          if (admissionActor === own && actors.get(localId) === own) network(true);
        }).catch((error) => {
          if (admissionActor !== own || actors.get(localId) !== own) return;
          console.error(error);
          fail("角色初始化失败，请重新加载");
        });
      }
    } else if (!gameStarted) network(false);
  }

  function queueRemoteJump(id, tick) {
    if (id === localId || snapshotClock.origin === undefined) return;
    const actor = actors.get(id);
    if (actor) actor.jumpAt = snapshotClock.timeOfTick(tick);
  }

  function select(id) {
    if (!Object.hasOwn(map.surveys, id)) throw Error("未知地图取景点");
    activeSurvey = id;
    const [x, z, yaw, distance, pitch] = map.surveys[id];
    const actor = actors.get(localId);
    map.mapPosition(actor.body.position, z - map.ORIGIN_Z, map.ORIGIN_X - x);
    region.move(actor.body.position, actor.body.position.x, actor.body.position.z);
    resetLocal(Math.round((actor.body.position.z - map.ORIGIN_Z) * 100),
      Math.round((map.ORIGIN_X - actor.body.position.x) * 100));
    actor.body.rotation.y = yaw + Math.PI;
    focus.copy(actor.body.position).y += 1.25;
    const overview = id === "shrek-city" || id === "shrek-plaza" || id === "shrek-avenue" ||
      id === "shrek-training-ground" || map.overviewSurveys.has(id);
    Object.assign(controls, { yaw, distance, pitch, overview });
    cameraDistance = 0;
    mapHud.place(map.surveyNames[id], "地图展台");
    return snapshot();
  }

  function updateAmbience(now, own) {
    if (gameStarted && own && ambience) ambience.update(lab ? performance.now() : now, own.body.position, region.ambienceAt);
  }

  function draw(dt, now) {
    const own = actors.get(localId);
    combat.draw(map, lab ? elapsed * 1000 : now, gameStarted, !!flying.mode, atlas.open || settings.open || playerPanel.open, combatTargetPosition);
    if (soulRings.active) {
      soulRings.root.visible = !!own;
      if (own) {
        soulRings.root.position.copy(own.body.position).y += own.lift;
        if (soulRings.update(elapsed * 1000)) actionWheel.removeAttribute("data-soul-ring-busy");
        region.setSoulRingLight(soulRings.lighting, soulRings.root.position);
      } else region.setSoulRingLight(null);
    }
    if (own) {
      const feet = own.body.position;
      aim.copy(feet).y += 1.25;
      if (flying.mode) {
        controls.updateFlightView(flying, dt);
        const lookAhead = flying.speed * .065 * controls.followWeight;
        aim.x -= Math.cos(flying.course) * lookAhead;
        aim.z += Math.sin(flying.course) * lookAhead;
      }
      focus.lerp(aim, 1 - Math.exp(-dt * 18));
      if (!lab || explorationLab) {
        const place = map.placeAt(feet.x, feet.z);
        if (place !== lastPlace) {
          lastPlace = place;
          mapHud.place(place.name, place.detail);
          atlasLink.href = place.id ? `${atlasPath}?place=${place.atlasId ?? place.id}` : atlasPath;
        }
        if (place.kind && gameStarted && !flying.mode && !explorationJournal.has(place.id) &&
            (feet.x - place.x) ** 2 + (feet.z - place.z) ** 2 < (map.isSettlement(place) ? 24 : 17) ** 2 &&
            explorationJournal.add(place.id)) {
          showHint(`已发现 ${place.name} · ${place.description}`);
        }
      }
    }
    const { yaw, pitch, distance } = controls;
    // Looking up changes the view pitch without pushing the camera through the ground.
    const armPitch = Math.max(0, pitch);
    const radius = Math.cos(armPitch);
    const approach = T.MathUtils.smoothstep(-pitch, 0, Math.PI / 2);
    const drive = flying.mode ? .38 * T.MathUtils.smoothstep(flying.speed, 2, 15) +
      .62 * T.MathUtils.smoothstep(flying.speed, 15, 26) : 0;
    const skimming = flying.mode ? 1 - T.MathUtils.smoothstep(flightClearance, .5, 4) : 0;
    const boosting = Boolean(flying.mode && flying.gust > .2);
    if (boosting && !boostStarted && !reducedMotion.matches) lensKick = 4;
    boostStarted = boosting;
    lensKick *= Math.exp(-dt * 5);
    const nextFov = T.MathUtils.lerp(camera.fov, 57 + (reducedMotion.matches ? 0 : 13 * drive + lensKick), -Math.expm1(-dt * 7));
    if (Math.abs(nextFov - camera.fov) > .01) {
      camera.fov = nextFov;
      camera.updateProjectionMatrix();
    }
    boom.set(radius * Math.sin(yaw), Math.sin(armPitch), radius * Math.cos(yaw));
    const mapOverview = controls.overview;
    const free = mapOverview ? distance
      : region.cameraClearance(focus, boom, (distance + 2.2 * drive - .55 * skimming) * (1 - 0.45 * approach));
    cameraDistance = cameraDistance === 0 || free < cameraDistance
      ? free
      : T.MathUtils.lerp(cameraDistance, free, 1 - Math.exp(-dt * 5));
    camera.position.copy(focus).addScaledVector(boom, cameraDistance);
    const targetRoll = flying.mode && !reducedMotion.matches ? -flying.bank * .14 * controls.followWeight : 0;
    cameraRoll = T.MathUtils.lerp(cameraRoll, targetRoll, -Math.expm1(-dt * 8));
    camera.rotation.set(-pitch, yaw, cameraRoll, "YXZ");
    if (own) mapHud.position(own.body.position.x, own.body.position.z,
      flying.mode ? flying.heading + Math.PI / 2 : controls.yaw, now);
    if (!lab || flightLab) mapHud.speed(own ? flying.mode ? flying.speed : prediction.speed : 0);
    camera.updateMatrixWorld();
    for (const actor of actors.values()) {
      if (!actor.body.visible) {
        if (!actor.name.hidden) actor.name.hidden = true;
        continue;
      }
      anchor.copy(actor.body.position).y += 2.25 + actor.lift;
      anchor.project(camera);
      const hidden = lab || anchor.z > 1 || anchor.z < -1 || Math.abs(anchor.x) > 1.1 || Math.abs(anchor.y) > 1.1;
      if (actor.name.hidden !== hidden) actor.name.hidden = hidden;
      if (hidden) continue;
      const px = Math.round((anchor.x * .5 + .5) * width), py = Math.round((.5 - anchor.y * .5) * height);
      if (actor.labelX !== px || actor.labelY !== py) {
        actor.labelX = px;
        actor.labelY = py;
        actor.name.style.transform = `translate(${px}px,${py}px) translate(-50%,-100%)`;
      }
    }
    combat.drawEffects(camera);
    geometryResidency?.beginFrame(now);
    region.draw(dt, elapsed, now, own?.body.position ?? focus, flying, mapOverview, transport?.weather);
    updateAmbience(now, own);
    mapHud.time(region.worldMinute);
    geometryResidency?.sweep();
    frameCount++;
    if (now - meter >= 650) {
      const rate = frameCount * 1000 / Math.max(1, now - meter);
      fps = rate < 5 ? Math.round(rate * 10) / 10 : Math.round(rate);
      updateWeatherHud();
      if (!lab) {
        mapHud.metrics({ fps, rtt: transport?.rtt, online: transport?.ready, software: softwareLabel() });
        if (settings.open) settings.setDiagnostics(renderDiagnostics());
      }
      frameCount = 0;
      meter = now;
    }
  }

  function turn(actor, dx, dz, blend) {
    if (dx === 0 && dz === 0) return;
    const angle = Math.atan2(-dz, dx) - actor.body.rotation.y;
    actor.body.rotation.y += Math.atan2(Math.sin(angle), Math.cos(angle)) * blend;
  }

  function startLocalJump() {
    const own = actors.get(localId);
    return !prediction.flight?.mode && !own.motionReset && own.canJump && (!transport || transport.jump()) && own.startJump();
  }

  function stepFlight(own, now) {
    const mode = prediction.flight?.mode ?? 0;
    if (!mode && !controls.flightRequest && !labInput) return false;
    if (!mode && controls.flightRequest && !own.canJump) return false;
    if (!(flightLab || transport?.canFly)) {
      controls.flightRequest = false;
      flightHud.notice("当前连接暂时无法起飞");
      return false;
    }
    const space = prediction.flightSpace;
    if (!space) {
      if (!flightSpaceLoading) {
        flightHud.notice("正在准备飞行地图");
        void loadFlightMap();
      }
      return false;
    }
    const heading = prediction.dx || prediction.dz ? Math.atan2(prediction.dx, prediction.dz)
      : own.body.rotation.y - 1.5 * Math.PI;
    controls.sampleFlight(flightInput, now, mode, heading);
    if (labInput) Object.assign(flightInput, labInput);
    const requested = controls.flightRequest;
    if (prediction.step(0, 0, transport?.command, flightInput, transport?.flightCommand)) {
      controls.flightRequest = false;
      if (requested && !mode && !prediction.flight?.mode)
        flightHud.notice("这里无法起飞，请移到有净空的地面");
      else if (requested && mode === 1 && prediction.flight?.mode === 1 && !canLand(prediction, space))
        flightHud.notice("降低高度并减速后降落");
    }
    if (labInput) labInput.flags &= 4;
    return true;
  }

  function tick(dt, now, realDt) {
    stepper.advance(realDt * 1000, step);
    transport?.ping();
    const own = actors.get(localId);
    const turnBlend = 1 - Math.exp(-dt * 12);
    if (own) {
      controls.sample(axes, own.movementPace);
      if (combat.down) axes.x = axes.z = axes.strength = 0;
      const targetYaw = axes.x || axes.z ? Math.atan2(axes.x, axes.z) : undefined;
      const pivoting = own.turnInPlace(targetYaw, dt, !combat.down &&
        !own.motionReset && !controls.flightMode && !controls.flightRequest && controls.jumpDeadline === undefined);
      const pos = own.body.position;
      for (let n = 0; n < step.steps; n++) {
        if (!combat.down && stepFlight(own, now)) continue;
        let dx = pivoting ? 0 : axes.z, dz = pivoting ? 0 : -axes.x;
        if (dx || dz) {
          // Keep local foliage and step-height constraints during input sampling.
          // Reconciliation reuses the already-quantized command.
          const x = map.ORIGIN_X - prediction.z / 100;
          const z = map.ORIGIN_Z + prediction.x / 100;
          probe.y = pos.y;
          region.move(probe, x + axes.x / 6, z + axes.z / 6);
          const movedX = (probe.z - z) * 6, movedZ = (x - probe.x) * 6;
          const scale = Math.max(1, Math.hypot(movedX, movedZ) / Math.hypot(dx, dz));
          dx = movedX / scale;
          dz = movedZ / scale;
        }
        prediction.step(Math.round(dx * 127), Math.round(dz * 127), transport?.command);
      }
      const travelled = prediction.sample(motion, step.alpha, dt);
      const airHeight = prediction.sampleFlight(flying, step.alpha, dt);
      if (airHeight) {
        const x = map.ORIGIN_X - motion.z / 100, z = map.ORIGIN_Z + motion.x / 100;
        pos.set(x, region.flightHeight(x, z, flying.y, motion.x, motion.z, prediction.flightSpace), z);
      }
      else map.mapPosition(pos, motion.x / 100, motion.z / 100, pos.y);
      const wasFlying = controls.flightMode;
      controls.flightMode = flying.mode;
      if (wasFlying !== flying.mode) controls.jumpDeadline = undefined;
      if (wasFlying && !flying.mode) controls.resetFlightView();
      own.airborne = !!flying.mode;
      if (flying.mode) {
        if (!shownFlightHint) {
          shownFlightHint = true;
          if (!desktopPointer.matches && touchDevice) showHint("左摇杆飞行 · 星键升降 · 右侧拖动环视，双击回正");
          else if (lab) showHint(`${directionKeys()} 飞行 · ${key("boost")} 加速 · ${key("jump")} / ${key("descend")} 升降 · ${key("recenter")} 回正 · ${key("flight")} 降落`);
          else showHint("拖动鼠标环视");
        }
        own.body.rotation.y += wrap(flying.heading + 1.5 * Math.PI - own.body.rotation.y) * turnBlend;
        const space = prediction.flightSpace;
        flightClearance = Math.max(0, pos.y - region.flightGround(pos.x, pos.z, pos.y));
        flightLandable = !!space && canLand(prediction, space);
        own.flightPose(dt, flying, true);
      } else {
        if (wasFlying) own.body.rotation.y += wrap(flying.heading + 1.5 * Math.PI - own.body.rotation.y) * turnBlend;
        else if (!pivoting) {
          if (prediction.dx || prediction.dz) turn(own, prediction.dx, prediction.dz, turnBlend);
          else turn(own, axes.z, -axes.x, turnBlend);
        }
        const wasGrounded = own.canJump;
        if (!combat.down) controls.tryJump(now, startLocalJump);
        own.pose(dt, Math.max(0, travelled - own.motionDistance), own.motionReset, pivoting ? 0 : axes.strength, region.footGround, realDt);
        if (!combat.down && !wasGrounded && own.canJump) controls.tryJump(now, startLocalJump);
        flightClearance = 0;
        flightLandable = false;
      }
      flightHud.update(now, flying, flightClearance, flightLandable, !!flying.mode && controls.flightBoost);
      own.motionDistance = travelled;
      own.motionReset = false;
    }
    const renderTime = snapshotClock.sample(now);
    const visualLimit = renderScale < .75 ? 65 : 100;
    const focusX = own?.body.position.x ?? focus.x, focusZ = own?.body.position.z ?? focus.z;
    frameMean += (Math.min(realDt, .25) - frameMean) * .1;
    const constrained = frameMean > .033;
    peerQueue.length = 0;
    peerAnimation.visible = 0;
    peerAnimation.frames++;
    if (actors.size <= 1) return;
    let peerWakeBudget = now >= peerWakeAt ? (touchDevice ? 1 : 2) : 0;
    if (peerWakeBudget) peerWakeAt = now + 165;
    peerView.setFromProjectionMatrix(viewMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const [id, actor] of actors) {
      if (id === localId) continue;
      const pos = actor.body.position;
      const x = (pos.z - map.ORIGIN_Z) * 100;
      const z = (map.ORIGIN_X - pos.x) * 100;
      // Snapshot time advances on the wall clock even when a render frame is slow.
      actor.trail.sample(motion, renderTime, realDt * 1000, peerFlight);
      const nextX = map.ORIGIN_X - motion.z / 100, nextZ = map.ORIGIN_Z + motion.x / 100;
      const limit = actor.body.visible ? visualLimit + 8 : visualLimit;
      const rangeSquared = (nextX - focusX) ** 2 + (nextZ - focusZ) ** 2;
      if (rangeSquared > limit ** 2) {
        actor.body.visible = false;
        actor.motionReset = true;
        pos.x = nextX;
        pos.z = nextZ;
        continue;
      }
      const dx = motion.x - x, dz = motion.z - z;
      const distance = Math.hypot(dx, dz) / 100;
      const relocated = actor.motionReset || distance > Math.max(1, realDt * (peerFlight.mode ? 40 : 10));
      if (peerFlight.hasHeight) {
        if (!flightSpaceLoading && !peerFlightMapRequested) {
          peerFlightMapRequested = true;
          void loadFlightMap(true);
        }
        pos.set(nextX, region.flightHeight(nextX, nextZ, peerFlight.y, motion.x, motion.z, prediction.flightSpace), nextZ);
      }
      else if (relocated || distance > .0001 || actor.airborne)
        map.mapPosition(pos, motion.x / 100, motion.z / 100, relocated ? -Infinity : pos.y);
      actor.airborne = !!peerFlight.mode;
      peerBounds.center.copy(pos).y += 1.25;
      const reset = relocated || !actor.body.visible;
      actor.body.visible = peerView.intersectsSphere(peerBounds);
      actor.motionReset = false;
      if (!actor.body.visible) continue;
      peerAnimation.visible++;
      if (peerFlight.mode) {
        if (peerWakeBudget && rangeSquared < 52 ** 2 && region.peerSkim(pos.x, pos.z, pos.y, peerFlight.speed)) peerWakeBudget--;
        actor.body.rotation.y += wrap(peerFlight.heading + 1.5 * Math.PI - actor.body.rotation.y) * turnBlend;
        actor.jumpAt = undefined;
        actor.flightPose(dt, peerFlight);
      } else {
        if (distance > .0001 && !relocated) turn(actor, dx, dz, turnBlend);
        if (!reset && actor.canJump && actor.jumpAt !== undefined && renderTime >= actor.jumpAt) {
          actor.startJump((renderTime - actor.jumpAt) / 1000);
          actor.jumpAt = undefined;
        }
        actor.advancePose(dt, reset ? 0 : distance, reset, undefined, rangeSquared < 22 ** 2 ? region.footGround : undefined, realDt);
      }
      const interval = rangeSquared > 22 ** 2 ? 90 : constrained ? 50 : 1000 / 60;
      const age = now - actor.lastPoseAt;
      if (reset || age >= interval - 1) {
        actor.posePriority = reset ? Infinity : age / interval;
        peerQueue.push(actor);
      }
    }
    // A join burst must not build five rigs in a snapshot callback. Give the
    // oldest due pose the next slot; everyone still advances position and jump time.
    peerQueue.sort((a, b) => b.posePriority - a.posePriority);
    const began = performance.now(), budgetMs = constrained ? 3 : 5;
    let mounted = false;
    for (const actor of peerQueue) {
      if (!actor.hasModel) {
        if (mounted) continue;
        mounted = true;
        peerAnimation.mounts++;
      }
      actor.drawPose();
      actor.lastPoseAt = now;
      peerAnimation.poses++;
      if (performance.now() - began >= budgetMs) break;
    }
    peerAnimation.cpuMs += performance.now() - began;
  }

  function snapshot() {
    const p = actors.get(localId)?.body.position;
    return {
      ready: readyAt > 0, readyAt, online: !!(readyAt && transport?.ready), id: localId, fps, rtt: transport?.rtt,
      position: p?.toArray(), camera: camera.position.toArray(), cameraPitch: -camera.rotation.x, survey: activeSurvey,
      geography: p && map.chartLocation(p.x, p.z),
      flight: { ...flying, clearance: flightClearance, landable: flightLandable, fov: camera.fov, roll: cameraRoll,
        view: controls.freeLook ? "free" : "follow", viewYaw: controls.yaw, viewPitch: controls.pitch },
      soulRings: soulRings.inspect(),
      combat: combat.snapshot(),
      soulRingLighting: region?.soulRingLighting(),
      quality: quality.snapshot(),
      frameTiming: {
        samples: sampleCount,
        p95Ms: percentile95(intervals),
        mainThreadP95Ms: percentile95(workTimes),
      },
      gpu,
      geometryResidency: geometryResidency?.stats(),
      snapshotBufferMs: snapshotClock.delay,
      peerAnimation: { ...peerAnimation },
      players: [...actors].map(([id, a]) => ({ id, x: a.x, z: a.z, visual: a.body.position.toArray(), lift: a.lift,
        airborne: !!a.airborne, visible: a.body.visible, lastPoseAt: Number.isFinite(a.lastPoseAt) ? a.lastPoseAt : null })),
      avatar: actors.get(localId)?.inspect(),
      movement: prediction && { pending: prediction.pending, distance: prediction.distance,
        correction: Math.hypot(prediction.offsetX, prediction.offsetZ) / 100,
        gait: actors.get(localId)?.locomotion() },
      ...(region?.stats() ?? {}),
    };
  }

  function percentile95(samples) {
    if (!sampleCount) return null;
    const sorted = samples.slice(0, sampleCount).sort();
    return Math.round(sorted[Math.ceil(sampleCount * .95) - 1] * 10) / 10;
  }

  window.eastGate = { snapshot };
  progress("正在加载角色模型");
  const avatar = prepareAvatar(() => progress("连接不稳，正在重新加载角色模型")).catch((error) => {
    fail("角色模型加载失败，请重新加载");
    throw error;
  });
  void avatar.catch(() => {});
  progress("正在读取地貌与素材");
  map = await import("./world/majo-region.js");
  explorationJournal = map.createExplorationJournal();
  const initialSurvey = lab ? params.get("asset") || (combatLab ? "battle-meadow" : "gate") : "gate";
  const view = Object.hasOwn(map.surveys, initialSurvey) ? map.surveys[initialSurvey] : map.surveys.gate;
  let start = view, bufferedFrame;
  const bufferedCraters = [];
  arrival = lab ? undefined : map.destinations.get(params.get("region"));

  function applyCrater(event, receivedAt) {
    if (!event) return;
    const now = performance.now() / 1000;
    const ttl = event.ttl - (now - receivedAt);
    if (ttl <= 0) return;
    const x = map.ORIGIN_X - event.z, z = map.ORIGIN_Z + event.x;
    region.craters.add({ id: event.id, x, z, at: now, ttl, kind: event.kind,
      yaw: event.yaw + Math.PI / 2, allowProtected: true });
    if (event.kind === 1) {
      region.windImpact({
        id: event.id,
        from: { x: map.ORIGIN_X - event.fromZ, z: map.ORIGIN_Z + event.fromX },
        to: { x, z },
        ttl,
        at: now,
      });
    }
  }

  if (!lab) {
    // Load models and bake the terrain field during admission. Wait for the saved
    // position before sampling neighbourhood geometry, including on a reload.
    let resolveStart;
    start = new Promise((resolve) => { resolveStart = resolve; });
    transport = new Guests((players, id, reset, tick, ack, receivedAt) => {
      if (region) {
        setActors(players, id, reset, tick, ack, receivedAt);
        return;
      }
      bufferedFrame = [players, id, true, tick, ack, receivedAt];
      const self = players.find((player) => player.id === id);
      if (self) {
        const x = map.ORIGIN_X - self.z / 100, z = map.ORIGIN_Z + self.x / 100;
        resolveStart?.(map.arrivalView(x, z));
        resolveStart = undefined;
      }
    }, onConnectionStatus, arrival?.route, (event) => {
      const now = performance.now() / 1000;
      if (region) applyCrater(event, now);
      else if (event && !bufferedCraters.some(([buffered]) => buffered.id === event.id)) {
        bufferedCraters.push([event, now]);
        if (bufferedCraters.length > 24) bufferedCraters.shift();
      }
    }, queueRemoteJump, {
      restore(preferences) {
        if (lowQualityLink) preferences = { ...preferences, preset: "low" };
        settings.setVideo(preferences);
        quality.configure(preferences);
      },
      status: settings.setSaveStatus,
    }, initialTicket, (resume) => {
      playerPanel.close();
      controls.reset();
      authenticationRequired(resume);
    }, (packet) => {
      if (packet.type === "movement") {
        moveSpeedBps = packet.bps;
        if (prediction) prediction.moveSpeedBps = moveSpeedBps;
      }
      else combat.receive(packet);
    });
  }
  const loaded = await Promise.all([
    map.createMajoRegion({
      scene, camera, renderer, mobile: touchDevice, lab, weatherLab, start,
      progress, workerFinished,
    }),
    avatar,
    navigation,
  ]);
  region = loaded[0];
  mapHud.terrain(region.mapSample, [
    ...[...map.destinations.values()].filter((place) => !place.kind || place.kind === "biome"),
    ...map.explorationPlaces.map((place) => map.isSettlement(place) ? place
      : { ...place, kind: "discovery", visible: () => explorationJournal.has(place.id) }),
  ]);
  applyQualityProfile();
  prediction = new GuestPrediction(loaded[2]);
  prediction.moveSpeedBps = moveSpeedBps;
  resize();
  if (lab) {
    localId = 10000000;
    await addTraveler(localId).ready;
    select(initialSurvey);
    if (flightLab) {
      await loadFlightMap();
    }
    window.assetLab = {
      list: () => Object.keys(map.surveys),
      select,
      setView: ({ yaw = controls.yaw, pitch = controls.pitch, distance = controls.distance }) => {
        if (![yaw, pitch, distance].every(Number.isFinite)) throw new RangeError("无效的地图取景参数");
        controls.yaw = yaw;
        controls.pitch = clampCameraPitch(pitch, controls.overview);
        if (flying.mode) controls.holdFlightView(controls.yaw, controls.pitch);
        controls.distance = clampCameraDistance(distance, controls.overview);
        cameraDistance = 0;
      },
      snapshot,
      playSoulRings,
      ...(ambienceLab && {
        ambience: ambience.inspect,
        moveAmbienceProbe(x, z, height = 0) {
          if (![x, z, height].every(Number.isFinite) || height < 0) throw new RangeError("无效的环境音取样位置");
          const own = actors.get(localId);
          own.body.position.set(x, region.flightGround(x, z, Infinity) + height, z);
        },
      }),
      ...(weatherLab && { setWeather(kind) {
        region.setWeather(kind);
        draw(0, performance.now());
        updateWeatherHud();
        return region.stats().weather;
      } }),
      ...(combatLab && { async wolf(skill = 5, age = 0) {
        const arrival = map.destinations.get("shrek-wolf-trial");
        const x = Math.round((arrival.z - map.ORIGIN_Z) * 100);
        const z = Math.round((map.ORIGIN_X - arrival.x + 17) * 100);
        await combat.loadWolf();
        combat.clear();
        combat.receive(wolfTrialSample(skill, age, x, z), elapsed * 1000);
        draw(0, performance.now());
        return combat.snapshot();
      }, combat: (changes = {}) => {
        const meadow = map.destinations.get("meadow");
        combat.receive({
          type: "config", x: Math.round((meadow.z - map.ORIGIN_Z) * 100) + 400,
          z: Math.round((map.ORIGIN_X - meadow.x) * 100), radius: 3.65,
        }, elapsed * 1000);
        combat.receive({
          hp: 66_500, maxHP: 66_500, sp: 15_300, maxSP: 15_300, beastHP: 43_200,
          beastMaxHP: 43_200, warning: 900, down: 0, cast: 0, hit: 0, cooldowns: [0, 0], ...changes,
          type: "state",
        }, elapsed * 1000);
        draw(0, performance.now());
        return combat.snapshot();
      } }),
      sample: (x, z) => region.inspect(x, z),
      navigationWalls: () => region.navigationWalls(),
      flightGeometry: () => region.flightGeometry(),
      meadowWake: (x, z) => region.meadowWake(x, z),
      ...(flightLab && { flight(input, ticks = 1) {
        labInput = { ...flightInput, turn: 0, throttle: 0, rise: 0, flags: 0, ...input };
        for (let n = 0; n < Math.min(600, Math.max(1, ticks | 0)); n++) {
          elapsed += TICK_MS / 1000;
          tick(TICK_MS / 1000, elapsed * 1000, TICK_MS / 1000);
          draw(TICK_MS / 1000, elapsed * 1000);
        }
        labInput = undefined;
        return snapshot();
      } }),
      crater: (event) => region.craters.add(event),
      craterState: () => region.craters.snapshot(),
      deformation: (x, z) => region.deformation(x, z),
      resetTime: () => {
        clearSoulRings();
        combat.clear();
        elapsed = 0;
        region.craters.reset();
        region.resetWindImpacts();
      },
      setQuality: (level) => quality.force(level),
      setVideoSettings: (preferences) => quality.configure(preferences),
      setEastGateLighting: (value) => region.setEastGateLighting(value),
      setTime(options) {
        region.setWorldTime(options);
        draw(0, performance.now());
        updateWeatherHud();
        return snapshot().worldTime;
      },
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
      capture({ airborneFlora = true } = {}) {
        const render = () => { draw(0, performance.now()); return canvas.toDataURL(); };
        return airborneFlora ? render() : region.withoutAirborneFlora(render);
      },
    };
  } else {
    const [x, z, yaw, distance, pitch] = await start;
    Object.assign(controls, { yaw, distance, pitch });
    map.mapPosition(focus, z - map.ORIGIN_Z, map.ORIGIN_X - x).y += 1.25;
    if (bufferedFrame) setActors(...bufferedFrame);
    for (const buffered of bufferedCraters) applyCrater(...buffered);
    bufferedCraters.length = 0;
    bufferedFrame = undefined;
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
  if (!lab) draw(0, readyAt);
  ready(() => {
    enterWorld();
    resize();
    resetFrameTiming();
  });

  function frame(now) {
    requestAnimationFrame(frame);
    const realDt = Math.max(0, (now - previous) / 1000);
    const dt = Math.min(0.1, realDt);
    previous = now;
    if (!gameStarted) {
      transport?.ping();
      return;
    }
    if (!playing) return;
    if (atlas.open || appearanceDialog.open) {
      if (prediction.flight?.mode) tick(dt, now, realDt);
      updateAmbience(now, actors.get(localId));
      transport?.ping();
      return;
    }
    if (document.hidden) {
      tick(dt, now, realDt);
      return;
    }
    const began = performance.now();
    if (lastWorkMs !== null && realDt > 0) {
      if (!lab) quality.update(realDt, lastWorkMs / 1000);
      intervals[sampleIndex] = realDt * 1000;
      workTimes[sampleIndex] = lastWorkMs;
      sampleIndex = (sampleIndex + 1) % intervals.length;
      sampleCount = Math.min(intervals.length, sampleCount + 1);
    }
    elapsed += dt;
    tick(dt, now, realDt);
    draw(dt, now);
    lastWorkMs = performance.now() - began;
  }
  requestAnimationFrame(frame);
}
