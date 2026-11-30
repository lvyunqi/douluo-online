import { FrameSamples } from "@game-engine/web";
import { choice, metadata, range, type Control, type Sample, type Values } from "./contracts";
import { catalog, douluoShared, finishCatalog, prepareCatalog, type DouluoShared } from "./douluo-catalog";
import { Gallery } from "./gallery";
import { isWardrobeExhibit } from "./avatar";
import { hairAtlas, outfitAtlas, type HairId, type OutfitId } from "../../web/src/avatar/hero-parts";
import type { RuntimeLab } from "./runtime";
import "./style.css";

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const query = byId<HTMLInputElement>("query"), categories = byId<HTMLSelectElement>("category");
const library = byId("library"), list = byId("assets"), count = byId("count");
const canvas = byId<HTMLCanvasElement>("view"), runtimeHost = byId("runtime"), labels = byId("labels");
const title = byId("selection"), kind = byId("kind"), summary = byId("summary"), controls = byId("controls");
const galleryTab = byId<HTMLButtonElement>("gallery-tab"), sceneTab = byId<HTMLButtonElement>("runtime-tab");
const playButton = byId<HTMLButtonElement>("play"), focusButton = byId<HTMLButtonElement>("focus");
const notice = byId("notice"), diagnostics = byId("performance");
const timeline = byId<HTMLInputElement>("timeline");
const details = byId<HTMLDetailsElement>("details"), metrics = byId("metrics");
const assets = new Map(catalog.map((asset) => [asset.id, asset]));
const frames = new FrameSamples();
const parameters = new URLSearchParams(location.search);
const initial = parameters.get("asset") ?? "";
const first = assets.has(initial) ? initial : catalog[0].id;
type View = "gallery" | "scene";
let gallery: Gallery<DouluoShared>, runtime: RuntimeLab | undefined;
let runtimeModule: typeof import("./runtime") | undefined;
let effectKey: keyof typeof import("./runtime").effectLabels = "treeShadows";
let view: View = "gallery", selected = first, latestSwitch = 0;
let playing = true, seconds = 0, lastFrame: number | undefined, animationFrame = 0;
let noticeTimer = 0;
const bindings = new Map<string, (value: Values[string]) => void>();

function showNotice(message: string, duration = 0) {
  clearTimeout(noticeTimer);
  notice.textContent = message;
  if (duration > 0) noticeTimer = window.setTimeout(() => { notice.textContent = ""; }, duration);
}

function renderList() {
  const search = query.value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const matches = catalog.filter((item) => {
    const haystack = [item.id, item.name, item.category, item.description, ...item.tags].join(" ").toLocaleLowerCase();
    return (!categories.value || categories.value === item.category) && search.every((token) => haystack.includes(token));
  });
  const rows = document.createDocumentFragment();
  for (const item of matches) {
    const row = document.createElement("button"), label = document.createElement("span"), group = document.createElement("small");
    row.type = "button";
    row.dataset.id = item.id;
    row.setAttribute("aria-current", String(item.id === selected));
    label.textContent = item.name;
    group.textContent = item.category;
    row.append(label, group);
    rows.append(row);
  }
  if (!matches.length) {
    const empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent = "没有匹配的资产";
    rows.append(empty);
  }
  list.replaceChildren(rows);
  count.textContent = `${matches.length} / ${catalog.length}`;
}

function wireField(field: Control, initial: Values[string], apply: (value: Values[string]) => void) {
  const row = document.createElement("label");
  row.className = "property";
  const label = document.createElement("span");
  label.textContent = field.label;
  let update: (value: Values[string]) => void;
  if (field.type === "select") {
    const select = document.createElement("select");
    for (const [id, name] of Object.entries(field.options)) select.add(new Option(name, id));
    select.addEventListener("change", () => apply(select.value));
    row.append(label, select);
    update = (value) => { select.value = String(value); };
  } else {
    const input = document.createElement("input");
    input.type = field.type === "toggle" ? "checkbox" : field.type;
    row.append(label, input);
    if (field.type === "range") {
      const readout = document.createElement("output");
      readout.setAttribute("aria-hidden", "true");
      row.append(readout);
      input.min = String(field.min);
      input.max = String(field.max);
      input.step = String(field.step);
      input.addEventListener("input", () => apply(input.valueAsNumber));
      const decimals = String(field.step).split(".")[1]?.length ?? 0;
      update = (value) => {
        input.value = String(value);
        readout.textContent = Number(value).toFixed(decimals);
      };
    } else if (field.type === "toggle") {
      input.addEventListener("change", () => apply(input.checked));
      update = (value) => { input.checked = value === true; };
    } else {
      input.addEventListener("input", () => apply(input.value));
      update = (value) => { input.value = String(value); };
    }
  }
  const input = row.querySelector("input, select")!;
  input.setAttribute("aria-label", field.label);
  input.setAttribute("data-key", field.key);
  controls.append(row);
  bindings.set(field.key, update);
  update(initial);
}

function button(name: string, action: () => void) {
  const result = document.createElement("button");
  result.type = "button";
  result.textContent = name;
  result.onclick = action;
  return result;
}

function wardrobeTools(id: string) {
  const actions = document.createElement("div");
  actions.className = "action-row wardrobe-tools";
  const file = document.createElement("input");
  file.type = "file";
  file.accept = "image/png,.png";
  file.hidden = true;
  const pick = document.createElement("select");
  pick.setAttribute("aria-label", "图集目标");
  pick.append(new Option("服装图集", "outfit"), new Option("发型图集", "hair"));
  const currentAtlas = () => {
    const { values } = gallery.info(id);
    return pick.value === "hair" ? hairAtlas[values.hair as HairId] : outfitAtlas[values.outfit as OutfitId];
  };
  async function replace(atlas: string, png: File | null) {
    try {
      const changed = await gallery.replaceAtlas(id, atlas, png);
      if (changed) showNotice(png ? "预览图集已替换" : "已恢复内置图集", 2200);
    } catch (error) {
      showNotice(error instanceof Error ? error.message : "图集读取失败", 4000);
    }
  }
  let pendingAtlas: string | undefined;
  file.onchange = () => {
    const png = file.files?.[0];
    if (pendingAtlas && png) void replace(pendingAtlas, png);
    file.value = "";
  };
  actions.append(button("看头脸", () => gallery.focus(id, "portrait")), button("看全身", () => gallery.focus(id)),
    pick, button("导入 PNG", () => {
    pendingAtlas = currentAtlas();
    if (pendingAtlas) file.click();
    else showNotice("先选择有图集的服装或发型", 3000);
  }), button("恢复", () => {
    const atlas = currentAtlas();
    if (atlas) void replace(atlas, null);
    else showNotice("当前部件使用内置颜色", 3000);
  }), file);
  return actions;
}

function renderInspector() {
  controls.replaceChildren();
  bindings.clear();
  if (view === "gallery") {
    const item = assets.get(selected)!;
    title.textContent = item.name;
    kind.textContent = item.id;
    summary.textContent = item.description;
    const { values } = gallery.info(selected);
    for (const field of item.controls ?? []) wireField(field, values[field.key], (value) => configure(item.id, { [field.key]: value }));
    if (isWardrobeExhibit(selected)) controls.append(wardrobeTools(selected));
    renderMetrics();
    return;
  }
  if (!runtime || !runtimeModule) return;
  title.textContent = "运行时渲染";
  kind.textContent = "HDRenderer";
  summary.textContent = "在实际地图中检验光照、天气、水面和粒子效果。拖动环视，缩放检查细节。";
  const snapshot = runtime.snapshot();
  for (const field of runtimeModule.sceneOptions) {
    const value = field.key === "preset" ? snapshot.preset : field.key === "hour" ? snapshot.clock.hour : snapshot.clock.rate;
    wireField(field, value, (next) => setScene({ [field.key]: next }));
  }
  wireField(choice("effect", "环境效果", effectKey, runtimeModule.effectLabels), effectKey, (next) => {
    effectKey = next as typeof effectKey;
    const { effects } = runtime!.snapshot();
    bindings.get("strength")?.(effects[effectKey]);
  });
  wireField(range("strength", "效果强度", 1, 0, 2, 0.05), snapshot.effects[effectKey], (value) => setEffect(effectKey, Number(value)));
  const actions = document.createElement("div");
  actions.className = "action-row";
  actions.append(button("触发火焰", () => trigger("flame")), button("触发涟漪", () => trigger("ripple")));
  controls.append(actions);

  const game = new URL(import.meta.env.VITE_ASSET_LAB_GAME_URL || "https://douluo.mryunqi.com/", location.href);
  const trials = document.createElement("div");
  trials.className = "action-row trials";
  for (const [mode, name] of [["training", "单人试炼"], ["online", "多人试炼"]] as const) {
    const link = document.createElement("a");
    game.searchParams.set("mode", mode);
    link.href = game.href;
    link.textContent = name;
    link.target = "_blank";
    link.rel = "noopener";
    trials.append(link);
  }
  controls.append(trials);
  renderMetrics();
}

const metricNames: Record<string, string> = {
  canvasWidth: "渲染宽度 px", canvasHeight: "渲染高度 px", width: "素材宽度", height: "高度",
  drawCalls: "绘制批次", triangles: "展品三角形", galleryTriangles: "展台三角形", mountainTriangles: "远山三角形",
  geometries: "几何缓冲", textures: "纹理", programs: "着色器程序", splats: "高斯实例",
  splatBytes: "高斯属性 B", gaussianBytes: "高斯属性 B", fireflies: "萤火虫", flameSprites: "火焰精灵",
  ripples: "活跃涟漪", shadowCaptures: "阴影采样次数", shaftGain: "光束增益", frame: "帧编号",
  frames: "图集帧数", sprites: "图集素材数", bones: "关节", segments: "骨段", phase: "步态相位",
  opaqueDraws: "角色不透明批次", assemblies: "外观装配次数", faceVertices: "脸部顶点", blink: "闭眼权重", smile: "微笑权重",
  contacts: "足底接触位掩码", chains: "柔性链", nodes: "链节点", instances: "实例",
  instanceBytes: "实例属性 B", progress: "跳跃进度", y: "离地高度", lights: "发光点",
};

function renderMetrics() {
  if (!details.open) return;
  const values = view === "gallery" ? (() => {
    const { width, height, triangles, ...gpu } = gallery.stats();
    return { ...gpu, canvasWidth: width, canvasHeight: height, galleryTriangles: triangles, ...gallery.info(selected).metrics };
  })() : (() => {
    const s = runtime!.snapshot();
    return {
      ...s.gpu, canvasWidth: s.size[0], canvasHeight: s.size[1], mountainTriangles: s.mountainTriangles,
      splats: s.splats, gaussianBytes: s.gaussianBytes, fireflies: s.fireflies,
      flameSprites: s.flameSprites, ripples: s.ripples, shadowCaptures: s.light.captures, shaftGain: s.light.shaftGain,
    };
  })();
  const rows = document.createDocumentFragment();
  for (const [key, value] of Object.entries(values)) {
    const term = metricNames[key];
    if (!term) continue;
    const dt = document.createElement("dt"), dd = document.createElement("dd");
    dt.textContent = term;
    dd.textContent = typeof value === "number" && !Number.isInteger(value) ? String(+value.toFixed(3)) : String(value);
    rows.append(dt, dd);
  }
  metrics.replaceChildren(rows);
}

function select(id: string, focus = false) {
  gallery.select(id);
  const previous = selected;
  selected = id;
  if (focus) gallery.focus(id);
  if (previous === id) return;
  for (const row of list.querySelectorAll<HTMLButtonElement>("button[data-id]"))
    row.setAttribute("aria-current", String(row.dataset.id === id));
  if (view === "gallery") renderInspector();
}

function configure(id: string, patch: Values, materialOnly = false) {
  gallery.configure(id, patch, seconds, playing, materialOnly);
  const result = gallery.info(id);
  if (view === "gallery" && id === selected)
    for (const [key, value] of Object.entries(result.values)) bindings.get(key)?.(value);
  renderMetrics();
  return result;
}

function onTap(id: string) {
  select(id);
  const item = assets.get(id)!;
  if (!item.material) return;
  const field = item.controls?.find((entry) => entry.key === "preset");
  if (field?.type !== "select") return;
  const order = Object.keys(field.options);
  const index = order.indexOf(String(gallery.info(id).values.preset));
  const preset = order[(index + 1) % order.length];
  configure(id, { preset });
  showNotice(field.options[preset], 1000);
}

function setPlaying(value: boolean) {
  if (typeof value !== "boolean") throw new TypeError("Expected a boolean playback value");
  if (playing !== value) frames.resetRate();
  playing = value;
  playButton.textContent = playing ? "暂停" : "播放";
  playButton.setAttribute("aria-pressed", String(playing));
  if (!playing) diagnostics.textContent = "已暂停时间";
  return playing;
}

function seek(value: number) {
  if (!Number.isFinite(value) || value < 0 || value > 86400) throw new RangeError("Time must be between 0 and 86400 seconds");
  seconds = value;
  timeline.value = String(+seconds.toFixed(2));
  const sample = { seconds, dt: 0, reset: true };
  gallery.draw(sample);
  if (view === "scene") runtime?.draw(sample, 0, true);
  if (view === "scene") bindings.get("hour")?.(runtime!.snapshot().clock.hour);
  renderMetrics();
  return seconds;
}

function updateView() {
  const scene = view === "scene";
  galleryTab.setAttribute("aria-pressed", String(!scene));
  sceneTab.setAttribute("aria-pressed", String(scene));
  canvas.hidden = labels.hidden = library.hidden = scene;
  runtimeHost.hidden = !scene;
  byId("stage").classList.toggle("scene-active", scene);
  byId("stage").setAttribute("aria-label", scene ? "3D 场景实验视口" : "3D 资产视口");
  focusButton.hidden = scene;
  byId("overview").textContent = scene ? "重置镜头" : "全景";
  byId("gesture").textContent = scene ? "拖动环视 · 滚轮或双指缩放" : "拖动旋转 · 滚轮或双指缩放 · 点材质球切换";
  byId("backend").textContent = scene ? "HD 2.5D · WebGL2" : "资产展台 · WebGL2";
  byId("properties").classList.toggle("scene-properties", scene);
  byId("properties").parentElement?.classList.toggle("scene-inspector", scene);
  renderInspector();
}

async function setView(next: View) {
  if (next !== "gallery" && next !== "scene") throw new RangeError(`Unknown view: ${String(next)}`);
  const request = ++latestSwitch;
  if (next === "scene" && !runtime) {
    showNotice("正在加载场景实验");
    try {
      runtimeModule ??= await import("./runtime");
      if (request !== latestSwitch) return view;
      runtime ??= new runtimeModule.RuntimeLab(runtimeHost);
    } catch (error) {
      if (request === latestSwitch) showNotice(error instanceof Error ? error.message : String(error));
      throw error;
    }
  }
  if (request !== latestSwitch) return view;
  view = next;
  frames.resetRate();
  diagnostics.textContent = playing ? "—" : "已暂停时间";
  updateView();
  showNotice("");
  if (view === "scene") {
    runtime!.draw({ seconds, dt: 0, reset: false }, 1 / 30, true);
    renderInspector();
  } else gallery.draw({ seconds, dt: 0, reset: true }, true);
  return view;
}

function scene() {
  if (view !== "scene" || !runtime) throw new Error('Call await assetLab.setView("scene") first');
  return runtime;
}

function setScene(patch: Values) {
  const lab = scene();
  lab.configure(patch, seconds);
  lab.draw({ seconds, dt: 0, reset: false }, 1 / 30, true);
  const state = lab.snapshot();
  bindings.get("preset")?.(state.preset);
  bindings.get("hour")?.(state.clock.hour);
  bindings.get("rate")?.(state.clock.rate);
  renderMetrics();
  return state;
}

function setEffect(key: keyof typeof import("./runtime").effectLabels, value: number) {
  const lab = scene();
  lab.effect(key, value);
  if (effectKey === key) bindings.get("strength")?.(value);
}

function trigger(event: "flame" | "ripple") {
  const lab = scene();
  lab.trigger(event);
  lab.draw({ seconds, dt: 0, reset: false }, 1 / 30, true);
  renderMetrics();
  return lab.snapshot();
}

function reset() {
  gallery.reset();
  select(catalog[0].id);
  runtime?.reset();
  setPlaying(true);
  seek(0);
  renderInspector();
  return snapshot();
}

function capture() {
  const sample = { seconds, dt: 0, reset: false };
  if (view === "scene") {
    const lab = scene();
    lab.draw(sample, 0, true);
    return lab.canvas.toDataURL("image/png");
  }
  gallery.draw(sample, true);
  return canvas.toDataURL("image/png");
}

function snapshot() {
  return {
    version: 1, view, selected, playing, seconds, performance: frames.report(),
    gallery: gallery.stats(), exhibit: gallery.info(selected),
    scene: view === "scene" ? runtime!.snapshot() : null,
  };
}

function frame(now: number) {
  const wall = lastFrame === undefined ? 0 : (now - lastFrame) / 1000;
  lastFrame = now;
  const dt = playing ? Math.min(wall, 0.06) : 0;
  seconds += dt;
  const sample: Sample = { seconds, dt, reset: false };
  const start = performance.now();
  const drawn = view === "gallery" ? gallery.draw(sample) : runtime!.draw(sample, Math.min(wall, 0.06));
  if (playing && frames.push(wall * 1000, performance.now() - start, drawn)) {
    if (document.activeElement !== timeline) timeline.value = seconds.toFixed(1);
    diagnostics.textContent = view === "gallery" ? `${frames.fps} FPS · ${gallery.stats().drawCalls} 绘制` : `${frames.fps} FPS`;
    if (view === "scene" && !controls.contains(document.activeElement)) bindings.get("hour")?.(runtime!.snapshot().clock.hour);
    renderMetrics();
  }
  animationFrame = requestAnimationFrame(frame);
}

const api = {
  version: 1,
  catalog: () => catalog.map(metadata),
  inspect: (id = selected) => gallery.info(id),
  snapshot, select, setView, setPlaying, seek, reset, capture,
  overview: () => gallery.overview(),
  focus: (id = selected, framing: "full" | "portrait" = "full") => gallery.focus(id, framing),
  project: (id = selected) => gallery.project(id),
  configure: (id: string, patch: Values) => configure(id, patch),
  replaceAvatarAtlas: (id: string, atlas: string, image: Blob | null) => gallery.replaceAtlas(id, atlas, image),
  setMaterial: (id: string, patch: Values) => configure(id, patch, true),
  sceneControls() {
    scene();
    return structuredClone({ controls: runtimeModule!.sceneOptions, effects: runtimeModule!.effectLabels });
  },
  setScene, setEffect, trigger,
};

declare global { interface Window { readonly assetLab: typeof api; } }

async function init() {
  const context = canvas.getContext("webgl2", { alpha: false, antialias: true, powerPreference: "high-performance" });
  if (!context) throw Error("资产展台需要支持 WebGL2 的浏览器或显卡");
  await prepareCatalog();
  gallery = new Gallery(canvas, context, labels, catalog, douluoShared, finishCatalog, onTap);
  if (isWardrobeExhibit(selected)) {
    const look: Values = {};
    for (const field of assets.get(selected)!.controls ?? []) {
      if (field.type !== "select" || !["outfit", "hair", "face"].includes(field.key)) continue;
      const id = parameters.get(field.key);
      if (id && Object.hasOwn(field.options, id)) look[field.key] = id;
    }
    if (Object.keys(look).length) gallery.configure(selected, look, 0, false);
  }
  gallery.select(selected);
  if (initial && assets.has(initial)) gallery.focus(initial,
    isWardrobeExhibit(initial) && parameters.get("view") === "portrait" ? "portrait" : "full");
  categories.add(new Option("全部类别", ""));
  for (const category of new Set(catalog.map((asset) => asset.category))) categories.add(new Option(category, category));
  query.addEventListener("input", renderList);
  categories.addEventListener("change", renderList);
  list.addEventListener("click", (event) => {
    const row = (event.target as HTMLElement).closest<HTMLButtonElement>("button[data-id]");
    if (row?.dataset.id) select(row.dataset.id, true);
  });
  byId("overview").onclick = () => view === "gallery" ? gallery.overview() : scene().home();
  focusButton.onclick = () => gallery.focus(selected);
  galleryTab.onclick = () => { void setView("gallery"); };
  sceneTab.onclick = () => { void setView("scene").catch(() => {}); };
  playButton.onclick = () => setPlaying(!playing);
  details.addEventListener("toggle", renderMetrics);
  timeline.addEventListener("change", () => {
    if (!timeline.validity.badInput && Number.isFinite(timeline.valueAsNumber) && timeline.valueAsNumber >= 0 && timeline.valueAsNumber <= 86400) {
      setPlaying(false);
      seek(timeline.valueAsNumber);
    } else timeline.value = seconds.toFixed(1);
  });
  byId("copy").onclick = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(snapshot(), null, 2));
      showNotice("诊断已复制", 1500);
    } catch {
      showNotice("无法访问剪贴板，可用 assetLab.snapshot() 读取诊断", 3500);
    }
  };
  canvas.addEventListener("webglcontextlost", () => showNotice("WebGL 上下文已丢失，请刷新页面"));
  renderList();
  updateView();
  seek(0);
  showNotice("");
  Object.defineProperty(window, "assetLab", { value: Object.freeze(api) });
  document.addEventListener("visibilitychange", () => {
    lastFrame = undefined;
    if (document.hidden) cancelAnimationFrame(animationFrame);
    else animationFrame = requestAnimationFrame(frame);
  });
  window.addEventListener("pagehide", (event) => {
    if (event.persisted) return;
    cancelAnimationFrame(animationFrame);
    gallery.dispose();
  });
  if (!document.hidden) animationFrame = requestAnimationFrame(frame);
  if (parameters.get("view") === "scene") void setView("scene").catch(() => {});
}

void init().catch((error: unknown) => {
  byId("backend").textContent = "初始化失败";
  showNotice(error instanceof Error ? error.message : String(error));
  console.error(error);
});
