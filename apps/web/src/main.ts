import "./style.css";
import { Scene, Samples, nearby, field } from "./state";
import { Renderer } from "./renderer";
import { Controls } from "./input";
import { connect, type Mode, type Transport } from "./transport";

function el<T extends HTMLElement = HTMLElement>(id: string) {
  return document.getElementById(id) as T;
}
const renderer = new Renderer(el<HTMLCanvasElement>("world"));
const samples = new Samples(),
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
const portrait = el<HTMLCanvasElement>("portrait").getContext("2d")!;
renderer.atlas.draw(portrait, "hero", 14, 24);
const hp = el("health");
for (let i = 0; i < 5; i++) hp.append(document.createElement("i"));
function notice(msg: string) {
  el("toast").textContent = msg;
  clearTimeout(noticeTimer);
  noticeTimer = window.setTimeout(() => (el("toast").textContent = ""), 3200);
}
function open(title: string) {
  controls.clear();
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
dialog.addEventListener("close", () =>
  el("world").focus({ preventScroll: true }),
);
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
  el("stick"),
  attack,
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
      controls.clear();
      attack.disabled = true;
      setContext("");
      choose("连接已中断，请重新进入试炼。");
    });
    link?.stop();
    link = fresh;
    scene = next;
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
  map: field.maps[scene.map].name,
  localId: scene.own,
  visible: scene.count,
  x: scene.player.x,
  y: scene.player.y,
  phase: scene.player.phase,
  hp: scene.player.hp,
  beastHP: scene.beast,
  windup: scene.windup,
  down: scene.player.down,
  firstReadyMs: Math.round(firstReady),
  cachedChunks: renderer.cachedChunks,
  ...samples.report(),
});
function inspect() {
  open("观测台");
  panel.append(renderer.sheet());
  line("素材预览 · 魂师、守林人、雾鹿与林地构件");
  const r = report();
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
if (new URLSearchParams(location.search).has("dev"))
  Object.defineProperty(window, "soulDemo", {
    value: Object.freeze({ snapshot: report, inspect }),
  });
const resize = () => {
  controls.clear();
  renderer.resize();
};
new ResizeObserver(resize).observe(el("field"));
resize();
let prev = 0,
  acc = 0;
const step = 1000 / 30;
document.addEventListener("visibilitychange", () => {
  controls.clear();
  prev = acc = 0;
  if (document.hidden && link?.mode === "online") link.step(0, 0, 0);
});
function frame(now: number) {
  const delta = prev ? now - prev : 0;
  prev = now;
  if (!document.hidden) {
    acc += delta;
    if (acc > step * 4) {
      samples.dropped += Math.floor((acc - step * 4) / step);
      acc = step * 4;
    }
    while (acc >= step) {
      link?.step(controls.x, controls.y, controls.consume());
      acc -= step;
    }
    const since = performance.now();
    renderer.draw(scene, now, Math.min(0.15, delta / 1000));
    if (link) {
      updateHud();
      if (!firstReady) firstReady = performance.now();
    }
    if (delta > 0) samples.push(delta, performance.now() - since);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
void start(
  new URLSearchParams(location.search).get("mode") === "online"
    ? "online"
    : "training",
);
