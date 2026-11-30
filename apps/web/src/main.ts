import "./style.css";
import { Scene, nearby, field } from "./state";
import { WorldClock } from "./world-clock";
import {
  mountDemoControls,
  effectLabels,
  type Effect,
  type TrialState,
} from "./demo-controls";
import { Renderer } from "./renderer";
import { treeSpecies, treeSites, herbs } from "./botany";
import { springSite } from "./stream";
import { HDRenderer } from "./hd-renderer";
import {
  heroine,
  poseAt,
  portrait as paintPortrait,
  changeSkin,
  type SkinChoice,
  skinName,
  skinRevision,
  localProfile,
  WALK,
  STRIKE,
} from "./hero";
import { enableLandscape, gameDelta, layoutRotation } from "./landscape";
import { skinWidth, skinHeight, templateName } from "./skin-layout";
import { Controls } from "./input";
import type { HeroSocket } from "./hero-motion";
import { jumpProgress } from "./locomotion";
import { tickSeconds } from "./physics";
import { FixedStepAccumulator, FrameSamples } from "@game-engine/web";
import { connect, type Mode, type Transport } from "./transport";

function el<T extends HTMLElement = HTMLElement>(id: string) {
  return document.getElementById(id) as T;
}
const world = el<HTMLCanvasElement>("world");
const context = world.getContext("webgl2", {
  alpha: false,
  antialias: false,
  powerPreference: "high-performance",
});
const renderer = context ? new HDRenderer(world, context) : new Renderer(world);
const clock = new WorldClock(tickSeconds * 1000);
const hd = renderer instanceof HDRenderer ? renderer : null;
const supportedEffects: Effect[] = hd
  ? (Object.keys(effectLabels) as Effect[])
  : [
      "wind",
      "treeShadows",
      "sunShafts",
      "fireflies",
      "flames",
      "flow",
      "ripples",
      "inflow",
    ];
enableLandscape();
const compass = el<HTMLButtonElement>("compass");
compass.hidden = !hd;
el("orbit-hint").hidden = !hd;
compass.onclick = () => {
  hd?.north();
  world.focus({ preventScroll: true });
};
const pointers = new Map<number, { x: number; y: number }>();
world.addEventListener("pointerdown", (e) => {
  if (controls.beginStick(e)) return;
  if (!hd || pointers.size >= 2 || e.button !== 0) return;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  world.setPointerCapture(e.pointerId);
});
world.addEventListener("pointermove", (e) => {
  const prior = pointers.get(e.pointerId);
  if (!prior || !hd) return;
  if (pointers.size === 1) {
    const [dx, dy] = gameDelta(e.clientX - prior.x, e.clientY - prior.y);
    hd.orbit(-dx * 0.007, (dy * Math.PI) / Math.max(1, world.clientHeight));
  } else {
    for (const [id, other] of pointers) {
      if (id === e.pointerId) continue;
      const before = Math.hypot(prior.x - other.x, prior.y - other.y),
        after = Math.hypot(e.clientX - other.x, e.clientY - other.y);
      if (before > 1 && after > 1) hd.magnify(Math.log(after / before));
    }
  }
  prior.x = e.clientX;
  prior.y = e.clientY;
});
for (const event of [
  "pointerup",
  "pointercancel",
  "lostpointercapture",
] as const)
  world.addEventListener(event, (e) => pointers.delete(e.pointerId));
window.addEventListener("blur", () => pointers.clear());
window.addEventListener("keydown", (e) => {
  if (
    !hd ||
    el<HTMLDialogElement>("dialog").open ||
    e.ctrlKey ||
    e.metaKey ||
    e.altKey
  )
    return;
  if (e.code === "KeyQ" || e.code === "KeyR") {
    e.preventDefault();
    hd.orbit(e.code === "KeyQ" ? -0.26 : 0.26);
  }
});
world.addEventListener(
  "wheel",
  (e) => {
    if (hd) {
      e.preventDefault();
      hd.magnify(-e.deltaY * 0.001);
    }
  },
  { passive: false },
);
const samples = new FrameSamples(),
  fps = el("fps"),
  network = el("network"),
  latency = el("rtt"),
  dialog = el<HTMLDialogElement>("dialog"),
  panel = el("panel"),
  attack = el<HTMLButtonElement>("attack"),
  use = el<HTMLButtonElement>("interact");
let scene = new Scene(),
  link: Transport | null = null,
  busy = false,
  noticeTimer = 0,
  goalKey = -1,
  contextKey = "",
  firstReady = 0;

function updatePerformance() {
  const rate = samples.fps?.toString() ?? "—";
  if (fps.textContent !== rate) fps.textContent = rate;
  network.hidden = link?.mode !== "online";
  if (!network.hidden) {
    const delay = link?.rttMs?.toString() ?? "—";
    if (latency.textContent !== delay) latency.textContent = delay;
  }
}

const portrait = el<HTMLCanvasElement>("portrait").getContext("2d")!;
let portraitPose = -1;
let portraitSkin = -1;
let refreshControls: (() => void) | undefined;
let lastControlRefresh = 0;
const hp = el("health");
for (let i = 0; i < 5; i++) hp.append(document.createElement("i"));
function notice(msg: string) {
  el("toast").textContent = msg;
  clearTimeout(noticeTimer);
  noticeTimer = window.setTimeout(() => (el("toast").textContent = ""), 3200);
}
function open(title: string) {
  refreshControls = undefined;
  controls.clear();
  pointers.clear();
  el("panel-title").textContent = title;
  panel.replaceChildren();
  if (!dialog.open) dialog.showModal();
}
function line(msg: string) {
  const p = document.createElement("p");
  p.textContent = msg;
  panel.append(p);
}
function action(label: string, fn: () => void, secondary = false) {
  const btn = document.createElement("button");
  btn.className = "dialog-act" + (secondary ? " secondary" : "");
  btn.textContent = label;
  btn.onclick = fn;
  panel.append(btn);
}
el("close").onclick = () => dialog.close();
dialog.addEventListener("close", () => {
  if (!dialog.open) {
    refreshControls = undefined;
    el("world").focus({ preventScroll: true });
  }
});
function interact() {
  if (!link || !scene.ready || scene.player.down) return;
  const p = scene.player,
    def = field.maps[scene.map];
  if (scene.map === 0 && nearby(p, def.guide, 34)) {
    open("守林人");
    line(
      p.phase === 0
        ? "林东的雾鹿守着百年魂环。穿过木门，等它蓄力时避开，再近身挥斩。"
        : p.phase === 3
          ? "你已经有了第一枚魂环。林中再见，魂师。"
          : "往东走，到木门旁入林。魂兽蓄力时，退出地上的朱红圆圈。",
    );
    action(p.phase === 0 ? "接取试炼" : "继续探索", () => {
      dialog.close();
      if (p.phase === 0) controls.interact();
    });
    return;
  }
  controls.interact();
}
const controls = new Controls(
  world,
  el("stick"),
  attack,
  el<HTMLButtonElement>("jump"),
  () => !!link && !dialog.open,
  interact,
);
use.onclick = () => {
  interact();
  if (!dialog.open) el("world").focus({ preventScroll: true });
};
function setContext(label: string) {
  if (contextKey === label) return;
  contextKey = label;
  use.hidden = !label;
  use.replaceChildren(label);
  if (label) {
    const k = document.createElement("kbd");
    k.textContent = "E";
    use.append(" ", k);
  }
}
function updateHud() {
  if (!scene.ready) return;
  const p = scene.player,
    def = field.maps[scene.map];
  const key = scene.map + (p.phase << 1) + (p.hp << 4) + (p.down << 8);
  if (key !== goalKey) {
    if (p.phase === 3 && goalKey !== -1 && ((goalKey >> 1) & 7) !== 3)
      notice("第一魂环 · 突破成功");
    const objectives = [
      "与守林人交谈 · 接取入林试炼",
      scene.map ? "击败雾鹿 · 留意蓄力范围" : "向东穿过木门 · 进入雾鹿林地",
      "靠近金色魂环 · 吸收魂环",
      "已突破至 11 级 · 第一魂环已吸收",
    ];
    el("place").textContent = def.name;
    el("rule").textContent = scene.map ? "狩猎区" : "安全区";
    el("level").textContent = p.phase === 3 ? "魂师 · Lv.11" : "魂士 · Lv.10";
    el("objective").textContent = p.down
      ? "倒地 · " + p.down + " 秒后返回林驿"
      : objectives[p.phase];
    attack.disabled = !scene.map || !!p.down;
    el<HTMLButtonElement>("jump").disabled = !!p.down;
    hp.setAttribute("aria-label", "生命 " + p.hp + " / 5");
    for (let i = 0; i < 5; i++)
      hp.children[i].classList.toggle("lost", i >= p.hp);
    goalKey = key;
  }
  const label = p.down
    ? ""
    : nearby(p, def.guide, 34)
      ? "与守林人交谈"
      : scene.map && p.phase === 2 && nearby(p, def.beast, 38)
        ? "吸收百年魂环"
        : nearby(p, def.gate, 27)
          ? scene.map
            ? "返回林驿"
            : "进入雾鹿林地"
          : "";
  setContext(label);
}
async function start(mode: Mode) {
  if (busy) return;
  busy = true;
  const next = new Scene();
  let fresh: Transport | null = null;
  try {
    fresh = await connect(mode, next, () => {
      if (link !== fresh) return;
      link = null;
      updatePerformance();
      controls.clear();
      attack.disabled = true;
      el<HTMLButtonElement>("jump").disabled = true;
      setContext("");
      choose("连接已中断，请重新进入试炼。");
    });
    link?.stop();
    link = fresh;
    updatePerformance();
    scene = next;
    clock.reset(performance.now());
    goalKey = -1;
    controls.clear();
    updateHud();
    el("mode").textContent =
      (mode === "online" ? "联机试炼" : "单人试炼") + " ⇄";
    if (dialog.open) dialog.close();
  } catch (e) {
    choose(e instanceof Error ? e.message : String(e));
  } finally {
    busy = false;
  }
}
function choose(
  message = "单人试炼在浏览器运行。联机试炼与同一服务器上的玩家共享林地，切换模式会重新入场。",
) {
  open("选择试炼");
  line(message);
  action("单人试炼", () => void start("training"));
  action("联机试炼", () => void start("online"), true);
}
el("mode").onclick = () => choose();
const report = () => ({
  mode: link?.mode ?? "disconnected",
  rttMs: link?.rttMs ?? null,
  map: field.maps[scene.map].name,
  localId: scene.own,
  visible: scene.count,
  x: scene.player.x,
  y: scene.player.y,
  displayX: scene.displayX,
  displayY: scene.displayY,
  pending: scene.prediction?.pending ?? 0,
  ack: scene.prediction?.ack ?? 0,
  serverTick: scene.prediction?.tick ?? 0,
  phase: scene.player.phase,
  hp: scene.player.hp,
  beastHP: scene.beast,
  windup: scene.windup,
  down: scene.player.down,
  firstReadyMs: Math.round(firstReady),
  cachedChunks: renderer.cachedChunks,
  renderer: hd?.backend ?? "Canvas 2D",
  environment: clock.snapshot(),
  mountainTriangles: hd?.mountainTriangles ?? 0,
  forestLighting: hd?.forestLighting ?? null,
  effects: Object.fromEntries(
    supportedEffects.map((name) => [name, renderer.effects.values[name]]),
  ),
  fireflies: renderer.fireflyCount,
  flameSprites: hd?.flameCount ?? 0,
  waterRipples: renderer.waterMotion.count,
  cameraDistance: hd?.cameraDistance ?? null,
  environmentPointBytes: hd?.gaussianBytes ?? 0,
  splats: hd?.splatCount ?? 0,
  heading: hd?.yaw ?? 0,
  pitch: hd?.viewPitch ?? 0,
  bodyYaw: hd?.motion(scene.own).yaw ?? 0,
  footContacts: hd?.motion(scene.own).contacts ?? null,
  hairTip: hd?.motion(scene.own).hairTip ?? 0,
  skirtHem: hd?.motion(scene.own).skirtHem ?? 0,
  heroReady: heroine.complete && !!heroine.naturalWidth,
  skin: skinName,
  bodyProfile: localProfile,
  locomotion:
    hd?.motion(scene.own).action ??
    (jumpProgress(performance.now(), scene.player.jumpAt) < 1
      ? "jump"
      : Math.hypot(scene.player.vx, scene.player.vz) > 54
        ? "run"
        : Math.hypot(scene.player.vx, scene.player.vz) > 2
          ? "walk"
          : "idle"),
  clothSplats: hd?.clothPoints ?? 0,
  heroSplats: hd?.pointCount ?? 0,
  skinPointBytes: hd?.skinPointBytes ?? 0,
  beastStrandPoints: hd?.strandPoints ?? 0,
  windAmplitude: hd?.windAmplitude ?? 0,
  resolution: [world.width, world.height],
  ...samples.report(),
});
function setTime(options: Parameters<WorldClock["setTime"]>[0] | null) {
  clock.sample(performance.now(), scene.prediction?.tick, scene.last);
  if (options === null) clock.setHour(null);
  else clock.setTime(options);
  if (options === null || options.hour !== undefined) hd?.refreshLighting();
}
function setTrial(patch: Partial<TrialState>) {
  if (!link?.setTrial) throw Error("试炼状态调控仅在单人试炼可用");
  link.setTrial(patch);
  updateHud();
}
function inspect() {
  open("观测台");
  refreshControls = mountDemoControls(
    panel,
    clock,
    setTime,
    renderer.effects,
    supportedEffects,
    link?.setTrial
      ? {
          state: () => ({
            map: scene.map,
            phase: scene.player.phase,
            hp: scene.player.hp,
            beastHP: scene.beast,
          }),
          maps: field.maps.map((m) => m.name),
          apply: setTrial,
        }
      : null,
  );
  panel.append(renderer.sheet());
  const plants = document.createElement("details");
  const title = document.createElement("summary");
  title.textContent = "植被素材";
  plants.append(title);
  plants.addEventListener("toggle", () => {
    if (!plants.open || plants.childElementCount > 1) return;
    const atlas = renderer.plantAtlas();
    for (const [id, recipe] of Object.entries({ ...treeSpecies, ...herbs })) {
      const item = document.createElement("figure"),
        caption = document.createElement("figcaption");
      caption.textContent = recipe.name;
      item.append(atlas.sprites.get(id)!.img, caption);
      plants.append(item);
    }
  });
  plants.className = "plant-catalog";
  panel.append(plants);
  action(
    "预览魂技火焰",
    () => {
      dialog.close();
      renderer.previewFlame();
    },
    true,
  );
  line(
    "主角像素原画 · 正面、回眸、出招与背面。下排为守林人、雾鹿和场景素材的二维版本。",
  );
  async function equip(choice: SkinChoice) {
    try {
      if (
        (await changeSkin(choice)) &&
        dialog.open &&
        el("panel-title").textContent === "观测台"
      )
        inspect();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "皮肤读取失败";
      if (dialog.open && el("panel-title").textContent === "观测台") line(msg);
      else notice(msg);
    }
  }
  line("角色 · " + (localProfile === "male" ? "男" : "女") + " · " + skinName);
  line(
    "方向键行走，按住 Shift 奔跑，J 跳跃。手机轻推摇杆行走，推到底奔跑，点「跃」起跳。",
  );
  for (const name of ["墨樱", "潮蓝", "枫衣", "霜翎", "松岚"] as const) {
    if (name !== skinName)
      action(
        name === "墨樱"
          ? "试穿墨樱 · 黑长直水手服"
          : name === "潮蓝"
            ? "换回潮蓝"
            : name === "松岚"
              ? "男角色 · 松岚"
              : "试穿" + name,
        () => void equip(name),
        true,
      );
  }
  const upload = document.createElement("input");
  upload.type = "file";
  upload.accept = "image/png";
  upload.hidden = true;
  upload.onchange = () => {
    if (upload.files?.[0]) void equip(upload.files[0]);
  };
  panel.append(upload);
  action("导入皮肤 PNG", () => upload.click(), true);
  line(
    `模板 PNG · ${skinWidth} × ${skinHeight}。顶部画五向头部，窄条画左右侧纹。后发和衣身在多个朝向共用。`,
  );
  action(
    "下载皮肤模板",
    () => {
      const a = document.createElement("a");
      a.download = templateName;
      a.href = new URL("skins/" + a.download, document.baseURI).href;
      a.click();
    },
    true,
  );
  if (hd)
    action(
      hd.pointPreview ? "主角改用像素贴图" : "主角试用高斯泼溅",
      () => {
        hd.togglePointPreview();
        inspect();
      },
      true,
    );
  if (hd)
    line(
      hd.pointPreview
        ? "全身高斯试绘 · " + hd.pointCount + " 点"
        : "发梢、衣边与关节轮廓高斯 · " + hd.clothPoints + " 点",
    );
  if (hd)
    line(
      "手机左半屏按下移动，右半屏左右拖动环视、上下拖动调仰角、双指开合缩放。桌面拖动环视、滚轮缩放。点「北」找回朝向。",
    );
  const r = report();
  if (hd)
    line(
      `皮肤点属性 ${(r.skinPointBytes / 1024).toFixed(1)} KiB · 雾鹿柔性高斯 ${r.beastStrandPoints} 点 · 林间风力 ${Math.round(r.windAmplitude * 100)}%`,
    );
  line(
    r.renderer +
      " · " +
      r.resolution.join(" × ") +
      " · 环境高斯 " +
      r.splats +
      " 个",
  );
  line("同图角色 " + r.visible + "　地表缓存 " + r.cachedChunks + " 块");
  line(
    "最近 " +
      r.samples +
      " 帧 · 帧间隔 P95 " +
      r.frameP95Ms +
      " ms · 绘制提交 P95 " +
      r.drawP95Ms +
      " ms",
  );
  action("刷新数据", inspect, true);
  action("返回林地", () => dialog.close());
}
el("tools").onclick = inspect;
Object.defineProperty(window, "soulDemo", {
  value: Object.freeze({
    snapshot: report,
    actors: () =>
      scene.actors
        .filter((a) => a.active)
        .map((a) => ({
          id: a.id,
          profile: a.male ? "male" : "female",
          jumpPhase: jumpProgress(performance.now(), a.jumpAt),
          action: hd?.motion(a.id).action ?? null,
        })),
    inspect,
    setProfile: (profile: "male" | "female") => {
      if (profile !== "male" && profile !== "female")
        throw Error("未知的角色类型");
      return changeSkin(profile === "male" ? "松岚" : "潮蓝");
    },
    socket: (name: HeroSocket, actor = scene.own) =>
      hd?.socket(actor, name) ?? null,
    previewFlame: () => renderer.previewFlame(),
    waterImpact: (x: number, z: number, power = 1) =>
      renderer.waterMotion.impact(x, z, clock.seconds, power),
    vegetation: () =>
      structuredClone({
        trees: treeSpecies,
        herbs,
        sites: treeSites[scene.map],
        spring: springSite(scene.map),
      }),
    setHour: (hour: number | null) =>
      setTime(hour === null ? null : { hour, rate: 0 }),
    setTime,
    setEffect: (name: Effect, value: number) => {
      if (!supportedEffects.includes(name))
        throw Error("当前渲染器不支持此环境项");
      renderer.effects.set(name, value);
    },
    setTrial,
  }),
});
const resize = () => {
  controls.clear();
  pointers.clear();
  renderer.resize();
};
new ResizeObserver(resize).observe(el("field"));
layoutRotation.addEventListener("change", resize);
resize();
const needle = compass.querySelector("span")!;
let lastHeading = Infinity;
let prev = 0;
const fixedStep = new FixedStepAccumulator(1000 * tickSeconds, 4);
const frameStep = { steps: 0, alpha: 0, droppedSteps: 0 };
document.addEventListener("visibilitychange", () => {
  controls.clear();
  pointers.clear();
  prev = 0;
  fixedStep.reset();
  samples.resetRate();
  updatePerformance();
});
function sendInput(buttons: number) {
  const angle = hd?.yaw ?? 0,
    c = Math.cos(angle),
    s = Math.sin(angle),
    x = controls.x,
    z = controls.y;
  const length = Math.max(1, Math.hypot(x, z) / controls.magnitudeLimit);
  link?.step(
    Math.round((c * x + s * z) / length),
    Math.round((-s * x + c * z) / length),
    buttons |
      ((localProfile === "male") === scene.player.male
        ? 0
        : localProfile === "male"
          ? 16
          : 8),
  );
}
function frame(now: number) {
  const delta = prev ? now - prev : 0;
  prev = now;
  if (!document.hidden) {
    fixedStep.advance(delta, frameStep);
    for (let i = 0; i < frameStep.steps; i++) {
      sendInput(controls.consume());
    }
    const since = performance.now();
    scene.sampleLocal(now, frameStep.alpha, Math.min(0.15, delta / 1000));
    clock.sample(now, scene.prediction?.tick, scene.last);
    if (refreshControls && now - lastControlRefresh >= 200) {
      refreshControls();
      lastControlRefresh = now;
    }
    const rendered = renderer.draw(scene, now, Math.min(0.15, delta / 1000), clock);
    const heading = Math.round(((hd?.yaw ?? 0) * 180) / Math.PI);
    if (heading !== lastHeading) {
      needle.style.transform = "rotate(" + heading + "deg)";
      lastHeading = heading;
    }
    if (link) {
      updateHud();
      if (scene.ready && heroine.complete && heroine.naturalWidth) {
        const p = scene.player;
        const pose = poseAt(now, p.id, !!(controls.x || controls.y), p.swingAt);
        const expression =
          pose >= STRIKE ? STRIKE + 5 : pose >= WALK ? 0 : pose;
        if (expression !== portraitPose || portraitSkin !== skinRevision) {
          paintPortrait(portrait, expression);
          portraitPose = expression;
          portraitSkin = skinRevision;
        }
        if (!firstReady) firstReady = performance.now();
      }
    }
    if (
      delta > 0 &&
      samples.push(delta, performance.now() - since, rendered, frameStep.droppedSteps)
    )
      updatePerformance();
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
const entry = new URLSearchParams(location.search);
if (entry.get("skin") === "ink-sailor")
  void changeSkin("墨樱").catch(() => notice("墨樱皮肤加载失败，可在观测台重试。"));
void start(entry.get("mode") === "online" ? "online" : "training");
