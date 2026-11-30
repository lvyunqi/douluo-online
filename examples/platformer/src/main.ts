import "./style.css";
import {
  decayFactor,
  FrameSamples,
  ResourceCache,
  ResourceScope,
  SceneSlot,
  startFixedLoop,
} from "@game-engine/web";
import levelsUrl from "./levels.json?url&no-inline";
import { drawRunner, scenery } from "./paint";
import { frameHeight, frameWidth, heroHeight, heroWidth, type Level, Runner, stepSeconds } from "./world";

const canvas = document.querySelector<HTMLCanvasElement>("#view")!;
const g = canvas.getContext("2d", { alpha: false })!;
const stage = document.querySelector("#stage")!;
const shards = document.querySelector("#shards")!;
const fps = document.querySelector("#fps")!;
const status = document.querySelector("#status")!;
const restart = document.querySelector<HTMLButtonElement>("#restart")!;
const samples = new FrameSamples();
const scenes = new SceneSlot<number>();
const lifetime = new ResourceScope();
const events = new AbortController();
lifetime.defer(() => events.abort());
lifetime.defer(() => scenes.clear());
const listeners = { signal: events.signal };
const levels = new ResourceCache(async (url: string): Promise<readonly Level[]> => {
  const response = await fetch(url);
  if (!response.ok) throw Error("关卡文件读取失败");
  const pack = await response.json();
  if (pack.version !== 1 || !Array.isArray(pack.levels) || !pack.levels.length)
    throw Error("关卡版本不兼容");
  return pack.levels;
});
lifetime.defer(() => levels.clear());

const runner = new Runner();
let level: Level | undefined;
let backdrop: HTMLCanvasElement | undefined;
let picked = new Uint8Array(0);
let lights = 0;
let index = 0;
let phase: "loading" | "playing" | "finished" | "error" = "loading";
let viewX = 0;
let elapsed = 0;
let facingInput = 0;
const instructions = "方向键移动，空格跳跃。收集灯火后前往出口。";
const keys = new Set<string>();
const pointers = new Map<number, { action: string; button: HTMLButtonElement }>();
let jump = false;
function clearInput() {
  keys.clear();
  for (const { button } of pointers.values()) button.classList.remove("held");
  pointers.clear();
  jump = false;
  facingInput = 0;
}
function direction() {
  let left = keys.has("ArrowLeft") || keys.has("KeyA");
  let right = keys.has("ArrowRight") || keys.has("KeyD");
  for (const { action } of pointers.values()) {
    left ||= action === "left";
    right ||= action === "right";
  }
  return Number(right) - Number(left);
}
window.addEventListener("keydown", (event) => {
  const code = event.code;
  if (!["ArrowLeft", "ArrowRight", "KeyA", "KeyD", "Space", "ArrowUp", "KeyW"].includes(code)) return;
  if (code === "Space" && event.target instanceof HTMLButtonElement) return;
  event.preventDefault();
  keys.add(code);
  if (!event.repeat && (code === "Space" || code === "ArrowUp" || code === "KeyW"))
    jump = true;
}, listeners);
window.addEventListener("keyup", (event) => keys.delete(event.code), listeners);
window.addEventListener("blur", clearInput, listeners);
for (const button of document.querySelectorAll<HTMLButtonElement>("[data-action]")) {
  const action = button.dataset.action!;
  button.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, { action, button });
    button.classList.add("held");
    if (action === "jump") jump = true;
  }, listeners);
  button.addEventListener("click", (event) => {
    if (!event.detail && action === "jump") jump = true;
  }, listeners);
  for (const name of ["pointerup", "pointercancel", "lostpointercapture"] as const) {
    button.addEventListener(name, (event) => {
      pointers.delete(event.pointerId);
      if (![...pointers.values()].some((claim) => claim.button === button)) button.classList.remove("held");
    }, listeners);
  }
}
function countLights() {
  shards.textContent = `◆ ${lights}/${picked.length}`;
}
async function openLevel(next: number) {
  phase = "loading";
  restart.disabled = true;
  clearInput();
  try {
    const pack = await levels.get(levelsUrl);
    if (events.signal.aborted) return;
    if (next === pack.length) {
      phase = "finished";
      status.textContent = "两处山灯已点亮。";
      return;
    }
    const entry = pack[next];
    if (scenes.key === next) scenes.clear();
    scenes.enter(next, (scope) => {
      const art = scenery(entry, 2901 + next * 73);
      scope.defer(() => {
        art.width = art.height = 0;
        level = backdrop = undefined;
      });
      backdrop = art;
      level = entry;
      picked = new Uint8Array(entry.lights.length);
    });
    index = next;
    lights = 0;
    elapsed = viewX = 0;
    runner.deaths = 0;
    runner.spawn(entry);
    stage.textContent = entry.name;
    status.textContent = instructions;
    countLights();
    phase = "playing";
  } catch (error) {
    if (events.signal.aborted) return;
    phase = "error";
    status.textContent = error instanceof Error ? error.message : "关卡无法打开";
  } finally {
    restart.disabled = false;
  }
}
restart.addEventListener("click", () => void openLevel(phase === "finished" ? 0 : index), listeners);
window.addEventListener("pagehide", (event) => {
  if (!event.persisted) lifetime.dispose();
}, listeners);

function step() {
  if (!level || phase !== "playing") return;
  facingInput = direction();
  runner.step(level, facingInput, jump);
  jump = false;
  elapsed += stepSeconds;
  const x = runner.x + heroWidth * 0.5;
  const y = runner.y + heroHeight * 0.5;
  for (let i = 0; i < picked.length; i++) {
    if (picked[i]) continue;
    const [lx, ly] = level.lights[i];
    if (Math.abs(lx - x) > 9 || Math.abs(ly - y) > 12) continue;
    picked[i] = 1;
    lights++;
    countLights();
    if (lights === picked.length) status.textContent = "山灯齐了，前往出口。";
  }
  const [gateX, gateY] = level.exit;
  if (Math.abs(x - gateX) < 9 && Math.abs(y - (gateY - 7)) < 12) {
    if (lights === picked.length) void openLevel(index + 1);
    else status.textContent = "还缺灯火。";
  }
}

function render(_: number, delta: number, alpha: number, dropped: number) {
  if (!level || !backdrop) return;
  const since = performance.now();
  const x = runner.previousX + (runner.x - runner.previousX) * alpha;
  const y = runner.previousY + (runner.y - runner.previousY) * alpha;
  const target = Math.max(0, Math.min(level.width - frameWidth, x - 144));
  if (Math.abs(viewX - target) > 192) viewX = target;
  else viewX += (target - viewX) * (1 - decayFactor(delta / 1000, 9));
  const cam = Math.round(viewX);
  g.drawImage(backdrop, cam, 0, frameWidth, frameHeight, 0, 0, frameWidth, frameHeight);
  const [gateX, gateY] = level.exit;
  g.fillStyle = lights === picked.length ? "#f8d47d" : "#567177";
  g.fillRect(gateX - cam - 8, gateY - 23, 16, 2);
  g.fillRect(gateX - cam - 8, gateY - 23, 2, 23);
  g.fillRect(gateX - cam + 6, gateY - 23, 2, 23);
  for (let i = 0; i < picked.length; i++) {
    if (picked[i]) continue;
    const [lx, ly] = level.lights[i];
    const bob = Math.round(2 * Math.sin(elapsed * 4 + i));
    g.fillStyle = "#b88f5b";
    g.fillRect(lx - cam - 3, ly + bob - 3, 7, 7);
    g.fillStyle = "#fff0ae";
    g.fillRect(lx - cam - 1, ly + bob - 4, 3, 9);
    g.fillRect(lx - cam - 4, ly + bob - 1, 9, 3);
  }
  const stride = runner.grounded && facingInput ? Math.sign(Math.sin(elapsed * 22)) : 0;
  drawRunner(g, Math.round(x) - cam, Math.round(y), runner.face, stride);
  if (delta > 0 && samples.push(delta, performance.now() - since, true, dropped))
    fps.textContent = `${samples.fps} FPS`;
}
g.fillStyle = "#122f36";
g.fillRect(0, 0, frameWidth, frameHeight);
lifetime.defer(startFixedLoop({
  stepMs: stepSeconds * 1000,
  maxStepsPerFrame: 4,
  step,
  render,
  visibilityChanged() {
    clearInput();
    samples.resetRate();
    fps.textContent = "— FPS";
  },
}));

if (import.meta.env.DEV || new URLSearchParams(location.search).has("inspect")) {
  Object.defineProperty(window, "platformerDemo", {
    value: Object.freeze({
      snapshot: () => ({
        phase, index, lights, x: runner.x, y: runner.y, grounded: runner.grounded,
        deaths: runner.deaths, stageBuffers: backdrop ? 1 : 0, ...samples.report(),
      }),
    }),
  });
}
void openLevel(0);
