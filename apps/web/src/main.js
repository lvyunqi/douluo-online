import * as T from "three";
import { FixedStepAccumulator } from "@worldforge/web";
import { traveler, prepareAvatar } from "./traveler.js";
import { Guests } from "./guests.js";
import { GuestPrediction, GuestTrail, SnapshotClock, TICK_MS } from "./world/guest-motion.js";
import { loadGuestNavigation } from "./world/guest-navigation.js";
import { clampCameraDistance, clampCameraPitch, Controls } from "./controls.js";
import { createGameSettings } from "./settings.js";
import { createGameAtlas, createMapHud } from "./world/map-hud.js";
import { createRenderQuality, renderDevice } from "./world/render-quality.js";
import { trackGeometryResidency } from "./world/geometry-residency.js";

const el = (id) => document.getElementById(id);

export async function startGame({
  lab, touchDevice, fail, progress, connection, network, workerFinished, ready,
}) {
  const params = new URLSearchParams(location.search);
  const canvas = el("world"), labels = el("names"), status = el("status");
  const atlasLink = el("planet-link"), atlasPath = atlasLink.getAttribute("href");
  const surfaceTools = !lab && params.get("tools") === "terrain";
  const navigationHud = el("navigation-hud");
  const mapHud = createMapHud(el("map-hud"), navigationHud);
  mapHud.place("史莱克东门", "学院东门 · 猎魂路");
  let gameStarted = false;
  status.hidden = true;

  function enterWorld() {
    gameStarted = true;
    el("map-hud").hidden = false;
    el("metrics").hidden = lab;
    el("hud-vitals").hidden = lab;
    el("hud-speed").hidden = lab;
    el("stick").hidden = false;
    el("action-wheel").hidden = lab || !touchDevice;
    navigationHud.hidden = false;
    if (!lab) settings.show();
    mapHud.weather(region.weather());
    el("terrain-tool").hidden = !surfaceTools;
    el("hint").textContent = touchDevice ? "左侧摇杆移动 · 右侧上滑抬头 · 双指开合缩放" : "WASD 奔跑 · Z 慢走 · 空格跳跃";
    el("hint").hidden = false;
    setTimeout(() => (el("hint").hidden = true), 7000);
  }

  function onConnectionStatus(text) {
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
  const controls = new Controls(canvas, el("stick"), el("action-wheel"), () => gameStarted && !atlas.open && !settings.open);
  let lowQualityLink = params.get("quality") === "low";
  const settings = createGameSettings(el("game"), () => controls.reset(), (preferences) => {
    lowQualityLink = false;
    quality.configure(preferences);
    transport?.saveVideoSettings(preferences);
  }, (motionSet) => {
    applyMotionSet(motionSet);
    transport?.saveMotionSettings(motionSet);
  });
  const atlas = createGameAtlas(el("game"), () => {
    controls.reset();
    quality.resetSamples();
    frameCount = 0;
    previous = meter = performance.now();
    stepper.reset();
  }, travelTo, () => {
    const feet = actors.get(localId)?.body.position;
    return feet ? { x: feet.x, z: feet.z, yaw: controls.yaw } : null;
  });
  const actors = new Map();
  const present = new Set();
  const peerQueue = [];
  const peerView = new T.Frustum(), viewMatrix = new T.Matrix4();
  const peerBounds = new T.Sphere(new T.Vector3(), 2.4);
  const peerAnimation = { frames: 0, visible: 0, poses: 0, mounts: 0, cpuMs: 0 };
  let frameMean = 1 / 60;
  const aim = new T.Vector3(), focus = new T.Vector3(), anchor = new T.Vector3(), boom = new T.Vector3();
  const axes = { x: 0, z: 0, strength: 0 }, motion = { x: 0, z: 0 };
  const probe = new T.Vector3();
  const stepper = new FixedStepAccumulator(TICK_MS, 4);
  const snapshotClock = new SnapshotClock();
  const navigation = loadGuestNavigation();
  void navigation.catch(() => {});
  const step = { steps: 0, alpha: 0, droppedSteps: 0 };
  let localId = 0, transport, region, map, prediction;
  let width = 1, height = 1, elapsed = 0, fps = 0, frameCount = 0, meter = 0;
  let previous = performance.now(), readyAt = 0, activeSurvey = "gate", playing = true;
  let cameraDistance = 0;
  let lastPlace, arrival, admissionActor;
  let renderScale = 1;
  function applyQualityProfile() {
    const { detail, profile } = quality.snapshot();
    region?.setRenderQuality({ detail, ...profile });
  }

  const quality = createRenderQuality(touchDevice, (_detail, scale) => {
    applyQualityProfile();
    if (scale !== renderScale) {
      renderScale = scale;
      resize();
    }
  });
  document.addEventListener("visibilitychange", quality.resetSamples);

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

  function applyMotionSet(motionSet) {
    for (const actor of actors.values()) actor.setMotionSet(motionSet);
  }

  function addTraveler(id) {
    const a = traveler(id, { labelLayer: labels, peer: id !== localId, motionSet: settings.motionSet });
    a.lastPoseAt = -Infinity;
    scene.add(a.body);
    actors.set(id, a);
    return a;
  }

  function resetLocal(x, z, seq) {
    const actor = actors.get(localId);
    prediction.reset(x, z, seq);
    actor.motionDistance = 0;
    actor.motionReset = true;
    stepper.reset();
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
      if (p.id !== id) {
        if (actor.trail.push(p.x, p.z, time)) {
          actor.motionReset = true;
          actor.jumpAt = undefined;
        }
      } else if (reset) {
        resetLocal(p.x, p.z);
        map.mapPosition(actor.body.position, actor.x, actor.z);
        focus.copy(actor.body.position).y += 1.25;
        cameraDistance = 0;
      } else if (prediction.reconcile(p.x, p.z, ack)) {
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
          atlasLink.href = place.id ? `${atlasPath}?place=${place.atlasId ?? place.id}` : atlasPath;
        }
      }
    }
    const { yaw, pitch, distance } = controls;
    // Looking up changes the view pitch without pushing the camera through the ground.
    const armPitch = Math.max(0, pitch);
    const radius = Math.cos(armPitch);
    const approach = T.MathUtils.smoothstep(-pitch, 0, Math.PI / 2);
    boom.set(radius * Math.sin(yaw), Math.sin(armPitch), radius * Math.cos(yaw));
    const free = region.cameraClearance(focus, boom, distance * (1 - 0.45 * approach));
    cameraDistance = cameraDistance === 0 || free < cameraDistance
      ? free
      : T.MathUtils.lerp(cameraDistance, free, 1 - Math.exp(-dt * 5));
    camera.position.copy(focus).addScaledVector(boom, cameraDistance);
    camera.rotation.set(-pitch, yaw, 0, "YXZ");
    if (own) mapHud.position(own.body.position.x, own.body.position.z, controls.yaw, now);
    if (!lab) mapHud.speed(own ? prediction.speed : 0);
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
    geometryResidency?.beginFrame(now);
    region.draw(dt, elapsed, own?.body.position ?? focus);
    geometryResidency?.sweep();
    frameCount++;
    if (now - meter >= 650) {
      const rate = frameCount * 1000 / Math.max(1, now - meter);
      fps = rate < 5 ? Math.round(rate * 10) / 10 : Math.round(rate);
      mapHud.weather(region.weather());
      if (!lab) mapHud.metrics(fps, transport?.rtt, transport?.ready);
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
    return !own.motionReset && own.canJump && (!transport || transport.jump()) && own.startJump();
  }

  function tick(dt, now, realDt) {
    stepper.advance(realDt * 1000, step);
    transport?.ping();
    const own = actors.get(localId);
    const turnBlend = 1 - Math.exp(-dt * 12);
    if (own) {
      controls.sample(axes, own.movementPace);
      const pos = own.body.position;
      for (let n = 0; n < step.steps; n++) {
        let dx = axes.z, dz = -axes.x;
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
      map.mapPosition(pos, motion.x / 100, motion.z / 100, pos.y);
      if (prediction.dx || prediction.dz) turn(own, prediction.dx, prediction.dz, turnBlend);
      else turn(own, axes.z, -axes.x, turnBlend);
      const wasGrounded = own.canJump;
      controls.tryJump(now, startLocalJump);
      own.pose(dt, Math.max(0, travelled - own.motionDistance), own.motionReset, axes.strength, region.footGround, realDt);
      if (!wasGrounded && own.canJump) controls.tryJump(now, startLocalJump);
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
    peerView.setFromProjectionMatrix(viewMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const [id, actor] of actors) {
      if (id === localId) continue;
      const pos = actor.body.position;
      const x = (pos.z - map.ORIGIN_Z) * 100;
      const z = (map.ORIGIN_X - pos.x) * 100;
      // Snapshot time advances on the wall clock even when a render frame is slow.
      actor.trail.sample(motion, renderTime, realDt * 1000);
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
      const relocated = actor.motionReset || distance > Math.max(1, realDt * 10);
      if (relocated || distance > .0001) map.mapPosition(pos, motion.x / 100, motion.z / 100, relocated ? -Infinity : pos.y);
      peerBounds.center.copy(pos).y += 1.25;
      const reset = relocated || !actor.body.visible;
      actor.body.visible = peerView.intersectsSphere(peerBounds);
      actor.motionReset = false;
      if (!actor.body.visible) continue;
      peerAnimation.visible++;
      if (distance > .0001 && !relocated) turn(actor, dx, dz, turnBlend);
      if (!reset && actor.canJump && actor.jumpAt !== undefined && renderTime >= actor.jumpAt) {
        actor.startJump((renderTime - actor.jumpAt) / 1000);
        actor.jumpAt = undefined;
      }
      actor.advancePose(dt, reset ? 0 : distance, reset, undefined, rangeSquared < 22 ** 2 ? region.footGround : undefined, realDt);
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
      quality: quality.snapshot(),
      gpu,
      geometryResidency: geometryResidency?.stats(),
      snapshotBufferMs: snapshotClock.delay,
      peerAnimation: { ...peerAnimation },
      players: [...actors].map(([id, a]) => ({ id, x: a.x, z: a.z, visual: a.body.position.toArray(), lift: a.lift,
        visible: a.body.visible, lastPoseAt: Number.isFinite(a.lastPoseAt) ? a.lastPoseAt : null })),
      movement: prediction && { pending: prediction.pending, distance: prediction.distance,
        correction: Math.hypot(prediction.offsetX, prediction.offsetZ) / 100,
        gait: actors.get(localId)?.locomotion() },
      ...(region?.stats() ?? {}),
    };
  }

  window.eastGate = { snapshot };
  progress("正在加载角色模型");
  const avatar = prepareAvatar(() => progress("连接不稳，正在重新加载角色模型"), settings.motionSet === "elaina").catch((error) => {
    fail("角色模型加载失败，请重新加载");
    throw error;
  });
  void avatar.catch(() => {});
  progress("正在读取地貌与素材");
  map = await import("./world/majo-region.js");
  const initialSurvey = lab ? params.get("asset") || "gate" : "gate";
  const view = Object.hasOwn(map.surveys, initialSurvey) ? map.surveys[initialSurvey] : map.surveys.gate;
  let start = view, bufferedFrame, bufferedCrater;
  arrival = lab ? undefined : map.destinations.get(params.get("region"));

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
    transport = new Guests((players, id, reset, tick, ack, receivedAt) => {
      if (region) {
        setActors(players, id, reset, tick, ack, receivedAt);
        return;
      }
      bufferedFrame = [players, id, true, tick, ack, receivedAt];
      const self = players.find((player) => player.id === id);
      if (self) {
        resolveStart?.(map.arrivalView(map.ORIGIN_X - self.z / 100, map.ORIGIN_Z + self.x / 100, arrival?.id));
        resolveStart = undefined;
      }
    }, onConnectionStatus, arrival?.route, (event) => {
      const now = performance.now() / 1000;
      if (region) applyCrater(event, now);
      else bufferedCrater = [event, now];
    }, queueRemoteJump, {
      restore(preferences) {
        if (lowQualityLink) preferences = { ...preferences, preset: "low" };
        settings.setVideo(preferences);
        quality.configure(preferences);
      },
      status: settings.setSaveStatus,
    }, {
      restore(motionSet) {
        settings.setMotionSet(motionSet);
        applyMotionSet(motionSet);
      },
      status: settings.setMotionSaveStatus,
    });
  }
  const loaded = await Promise.all([
    map.createMajoRegion({
      scene, camera, renderer, mobile: touchDevice, lab, start,
      progress, workerFinished,
    }),
    avatar,
    navigation,
  ]);
  region = loaded[0];
  mapHud.terrain(region.mapSample, map.destinations.values());
  applyQualityProfile();
  prediction = new GuestPrediction(loaded[2]);
  resize();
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
        controls.pitch = clampCameraPitch(pitch);
        controls.distance = clampCameraDistance(distance);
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
      setVideoSettings: (preferences) => quality.configure(preferences),
      setEastGateLighting: (value) => region.setEastGateLighting(value),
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
  if (!lab) draw(0, readyAt);
  ready(() => {
    enterWorld();
    resize();
  });

  function frame(now) {
    requestAnimationFrame(frame);
    const realDt = Math.max(0, (now - previous) / 1000);
    const dt = Math.min(0.1, realDt);
    previous = now;
    if (!gameStarted || !playing) return;
    if (atlas.open) {
      transport?.ping();
      return;
    }
    if (!lab && !document.hidden) quality.update(realDt);
    elapsed += dt;
    tick(dt, now, realDt);
    draw(dt, now);
  }
  requestAnimationFrame(frame);
}
