import * as T from "three";
import { FixedStepAccumulator } from "@worldforge/web";
import { eastRoad, traveler } from "./scenery.js";
import { Guests } from "./guests.js";
import { Controls } from "./controls.js";

const el = (id) => document.getElementById(id);
const canvas = el("world"),
  labels = el("names"),
  status = el("status");
function message(text) {
  status.textContent = text;
  status.hidden = !text;
}
const lab = new URLSearchParams(location.search).get("view") === "assets";
function enter() {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: "high-performance",
  });
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(48, 1, 0.12, 640);
  scene.background = new T.Color(0xb8d9d1);
  scene.fog = new T.FogExp2(0xc4dbcc, 0.0046);
  scene.add(new T.HemisphereLight(0xfff4db, 0x9fb19c, 2.2));
  const sun = new T.DirectionalLight(0xffdfba, 2.0);
  sun.position.set(-65, 94, 32);
  scene.add(sun);
  const controls = new Controls(canvas, el("stick"));
  const actors = new Map(),
    anchor = new T.Vector3(),
    target = new T.Vector3(),
    axes = { x: 0, z: 0 };
  const localClock = new FixedStepAccumulator(1000 / 30, 4);
  const shadowShape = new T.CircleGeometry(0.43, 16);
  shadowShape.rotateX(-Math.PI / 2);
  const shadowInk = new T.MeshBasicMaterial({
    color: 0x4d695a,
    opacity: 0.38,
    transparent: true,
    depthWrite: false,
  });
  const cameraFocus = new T.Vector3();
  let localId = 0,
    transport,
    width = 1,
    height = 1;

  function setActors(frame, id, reset) {
    localId = id;
    const present = new Set();
    for (const p of frame) {
      present.add(p.id);
      let actor = actors.get(p.id);
      if (!actor) {
        const model = traveler(p.id),
          name = document.createElement("span");
        name.className = "name" + (p.id === id ? " mine" : "");
        name.textContent = String(p.id);
        name.dataset.player = String(p.id);
        labels.append(name);
        const shadow = new T.Mesh(shadowShape, shadowInk);
        shadow.position.y = 0.008;
        model.body.add(shadow);
        scene.add(model.body);
        actor = {
          ...model,
          name,
          phase: 0,
          amount: 0,
          velocityX: 0,
          velocityZ: 0,
          last: 0,
        };
        actors.set(p.id, actor);
        actor.body.position.set(p.x, 0.08, p.z);
      }
      const now = performance.now();
      const dt = Math.max(0.07, (now - actor.last) / 1000);
      actor.velocityX = actor.last ? (p.x - actor.x) / dt : 0;
      actor.velocityZ = actor.last ? (p.z - actor.z) / dt : 0;
      actor.x = p.x;
      actor.z = p.z;
      actor.last = now;
      if (reset && p.id === id) cameraFocus.set(p.x, 1.15, p.z);
    }
    for (const [key, a] of actors)
      if (!present.has(key)) {
        scene.remove(a.body);
        a.name.remove();
        actors.delete(key);
      }
  }

  const landscape = new T.Group();
  scene.add(landscape);
  let roadLoaded = false,
    supplyTimer;
  function loadRoad() {
    if (!roadLoaded) {
      eastRoad(landscape);
      const guide = traveler(3);
      guide.body.position.set(-2, 0.08, 397);
      landscape.add(guide.body);
      roadLoaded = true;
    }
  }
  el("supply").onclick = () => {
    message("驿站值守：沿这条路往前，就是星斗大森林。");
    clearTimeout(supplyTimer);
    supplyTimer = setTimeout(() => message(""), 3500);
  };
  if (lab) {
    message("");
    el("location").textContent = "资产展台";
    el("metrics").hidden = true;
    const select = (id) => {
      if (!["traveler", "east-road"].includes(id)) throw Error("未知展品");
      if (id === "east-road") loadRoad();
      landscape.visible = id === "east-road";
      setActors(
        [{ id: 10000000, x: 0, z: id === "east-road" ? 0 : -1 }],
        10000000,
        true,
      );
      controls.distance = id === "traveler" ? 4.1 : 10;
      controls.yaw = id === "traveler" ? 0.25 : Math.PI;
      el("location").textContent =
        id === "traveler" ? "资产展台 · 旅人" : "资产展台 · 学院东门";
    };
    window.assetLab = {
      list: () => ["traveler", "east-road"],
      select,
      snapshot: () => ({
        ids: [...actors.keys()],
        drawCalls: renderer.info.render.calls,
      }),
      capture: () => {
        renderer.render(scene, camera);
        return canvas.toDataURL();
      },
    };
    select(new URLSearchParams(location.search).get("asset") || "traveler");
  } else {
    loadRoad();
    transport = new Guests(setActors, message);
  }
  const api = {
    snapshot: () => ({
      online: !!transport?.ready,
      id: localId,
      players: [...actors].map(([id, a]) => ({ id, x: a.x, z: a.z })),
      rtt: transport?.rtt,
    }),
  };
  window.eastGate = api;
  if (matchMedia("(pointer:coarse)").matches)
    el("hint").textContent = "左手移动　·　右手环视";
  setTimeout(() => (el("hint").hidden = true), 8500);
  function resize() {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
    renderer.setSize(width, height, false);
    camera.aspect = width / Math.max(1, height);
    camera.updateProjectionMatrix();
  }
  resize();
  addEventListener("resize", resize);
  const step = { steps: 0, alpha: 0, droppedSteps: 0 };
  let previous = performance.now(),
    meterAt = previous,
    frames = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, Math.max(0, (now - previous) / 1000));
    previous = now;
    localClock.advance(dt * 1000, step);
    controls.sample(axes);
    if (transport && step.steps) transport.input(axes.x, axes.z, now);
    const alpha = 1 - Math.exp(-dt * 12);
    for (const [id, a] of actors) {
      const pos = a.body.position,
        oldX = pos.x,
        oldZ = pos.z;
      if (id === localId && transport?.ready) {
        // Apply local input on display frames. Reconcile toward the last server
        // sample extrapolated by its age and half the measured round trip.
        const lead = Math.min(
          0.18,
          (now - a.last) / 1000 + transport.rtt * 0.0005,
        );
        pos.x += axes.x * 5 * dt;
        pos.z += axes.z * 5 * dt;
        pos.x += (a.x + axes.x * 5 * lead - pos.x) * (1 - Math.exp(-dt * 8));
        pos.z += (a.z + axes.z * 5 * lead - pos.z) * (1 - Math.exp(-dt * 8));
      } else {
        pos.x += (a.x - pos.x) * alpha;
        pos.z += (a.z - pos.z) * alpha;
      }
      pos.y = Math.abs(pos.x) < 3.6 && Math.abs(pos.z - 92) < 7 ? 0.25 : 0.08;
      const dx = pos.x - oldX,
        dz = pos.z - oldZ,
        dist = Math.hypot(dx, dz);
      a.amount +=
        (Math.min(1, dist / Math.max(0.001, dt) / 4) - a.amount) * alpha;
      if (dist > 0.001) {
        const angle = Math.atan2(dx, dz) - a.body.rotation.y;
        a.body.rotation.y +=
          Math.atan2(Math.sin(angle), Math.cos(angle)) * alpha;
        a.phase += dist * 3.4;
      }
      a.pose(a.phase, a.amount);
    }
    const own = actors.get(localId);
    if (own) {
      target.copy(own.body.position);
      target.y += 1.16;
      cameraFocus.lerp(target, 1 - Math.exp(-dt * 18));
    }
    const radius = controls.distance * Math.cos(controls.pitch);
    camera.position.set(
      cameraFocus.x + radius * Math.sin(controls.yaw),
      cameraFocus.y + controls.distance * Math.sin(controls.pitch),
      cameraFocus.z + radius * Math.cos(controls.yaw),
    );
    camera.lookAt(cameraFocus);
    camera.updateMatrixWorld();
    for (const a of actors.values()) {
      anchor.copy(a.body.position);
      anchor.y += 2.31;
      anchor.project(camera);
      a.name.hidden =
        lab ||
        anchor.z > 1 ||
        anchor.z < -1 ||
        Math.abs(anchor.x) > 1.1 ||
        Math.abs(anchor.y) > 1.1;
      if (!a.name.hidden)
        a.name.style.transform =
          "translate(" +
          Math.round((anchor.x * 0.5 + 0.5) * width) +
          "px," +
          Math.round((0.5 - anchor.y * 0.5) * height) +
          "px) translate(-50%,-100%)";
    }
    renderer.render(scene, camera);
    frames++;
    if (now - meterAt >= 650) {
      el("metrics").textContent =
        Math.round((frames * 1000) / (now - meterAt)) +
        " FPS · " +
        (transport?.rtt || "—") +
        " ms";
      if (!lab && own)
        el("location").textContent =
          own.z > 375
            ? "巡林驿站"
            : own.z > 35
              ? "猎魂路 · " + Math.round(own.z) + " m"
              : "学院东门 · 猎魂路";
      el("supply").hidden =
        lab || !own || Math.hypot(own.x + 2, own.z - 397) > 5;
      frames = 0;
      meterAt = now;
    }
  }
  requestAnimationFrame(frame);
}
try {
  enter();
} catch (error) {
  console.error(error);
  message("场景启动失败，请检查 WebGL 后刷新");
}
