import { FrameSamples, type FlightInput } from "@worldforge/web";
import { checked, choice, metadata, range, toggle, type Control, type Sample, type Values } from "./contracts";
import { catalog as allCatalog, douluoShared, finishCatalog, prepareCatalog, type DouluoShared } from "./douluo-catalog";
import { Gallery } from "./gallery";
import { isWardrobeExhibit, prepareAvatar } from "./avatar";
import { mblabTravelerExhibit } from "./mblab-traveler-exhibit";
import { elainaReference } from "./reference-motion";
import { createSoulRingSeed, createSoulRingSeeds, readSoulRingSeeds, soulRingId, soulRingSeedFields } from "./soul-ring-exhibit";
import { soulSkillId } from "./soul-skills";
import { wolfTrainingId } from "./wolf-training-exhibit";
import { hairAtlas, outfitAtlas, type HairId, type OutfitId } from "../../web/src/avatar/hero-parts";
import type { RuntimeLab } from "./runtime";
import type { FlightLab } from "./flight-lab";
import "./style.css";

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const query = byId<HTMLInputElement>("query"), categories = byId<HTMLSelectElement>("category");
const library = byId("library"), list = byId("assets"), count = byId("count");
const canvas = byId<HTMLCanvasElement>("view"), runtimeHost = byId("runtime"), labels = byId("labels");
const studioViews = byId<HTMLDivElement>("studio-views");
const studioToolbar = byId<HTMLDivElement>("studio-toolbar");
const studioSurface = byId<HTMLButtonElement>("studio-surface");
const studioAdjustments = byId<HTMLButtonElement>("studio-adjustments");
const flightHost = byId("flight");
const title = byId("selection"), kind = byId("kind"), summary = byId("summary"), controls = byId("controls");
const workspaceLink = byId<HTMLAnchorElement>("workspace-link");
const galleryTab = byId<HTMLButtonElement>("gallery-tab"), sceneTab = byId<HTMLButtonElement>("runtime-tab");
const flightTab = byId<HTMLButtonElement>("flight-tab");
const playButton = byId<HTMLButtonElement>("play"), focusButton = byId<HTMLButtonElement>("focus");
const notice = byId("notice"), diagnostics = byId("performance");
const timeline = byId<HTMLInputElement>("timeline");
const details = byId<HTMLDetailsElement>("details"), metrics = byId("metrics");
const galeWolfId = "soul-beast-gale-wolf";
const frames = new FrameSamples();
const parameters = new URLSearchParams(location.search);
const isolatedWorkspace = parameters.get("workspace") === "turnaround";
const catalog = isolatedWorkspace
  ? allCatalog.filter(({ id }) => id === "avatar-turnaround-gaussian")
  : allCatalog;
const assets = new Map(catalog.map((asset) => [asset.id, asset]));
if (isolatedWorkspace) {
  document.body.classList.add("isolated-avatar");
  document.title = "三视图素体建模空间 · 斗罗";
  studioToolbar.hidden = false;
}
const initial = isolatedWorkspace ? "avatar-turnaround-gaussian" : parameters.get("asset") ?? "";
const first = assets.has(initial) ? initial : catalog[0].id;
type View = "gallery" | "scene" | "flight";
let gallery: Gallery<DouluoShared>, runtime: RuntimeLab | undefined;
let flightLab: FlightLab | undefined;
let runtimeModule: typeof import("./runtime") | undefined;
let effectKey: keyof typeof import("./runtime").effectLabels = "treeShadows";
let view: View = "gallery", selected = first, latestSwitch = 0;
let playing = true, seconds = 0, lastFrame: number | undefined, animationFrame = 0;
let noticeTimer = 0;
const bindings = new Map<string, (value: Values[string]) => void>();
const flightFields = [
  toggle("assist", "触地预测辅助", true), toggle("motion", "动感镜头", true),
  toggle("effects", "尾流与环境交互", true), toggle("blur", "分层运动模糊", false),
  toggle("autoScale", "自适应分辨率", true), range("hour", "时间", 14, 0, 24, 0.25),
  range("targetHz", "刷新预算 Hz", 60, 30, 144, 1),
];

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

function wireField(field: Control, initial: Values[string], apply: (value: Values[string]) => void, parent: HTMLElement = controls) {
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
    update = (value) => {
      select.value = String(value);
      if (field.key === "motionSet") controls.dataset.motionSet = select.value;
    };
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
    } else if (field.type === "number") {
      input.required = true;
      input.min = String(field.min);
      input.max = String(field.max);
      input.step = "1";
      input.addEventListener("change", () => {
        if (input.reportValidity()) apply(input.valueAsNumber);
        else update(gallery.info(selected).values[field.key]);
      });
      update = (value) => { input.value = String(value); };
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
  parent.append(row);
  bindings.set(field.key, update);
  update(initial);
  return input;
}

function button(name: string, action: () => void) {
  const result = document.createElement("button");
  result.type = "button";
  result.textContent = name;
  result.onclick = action;
  return result;
}

function soulRingSeedTools(values: Values) {
  const actions = document.createElement("div");
  actions.className = "action-row soul-ring-actions";
  const replay = () => playSoulRings(readSoulRingSeeds(gallery.info(soulRingId).values));
  const visibility = button("显示魂环", () => {
    if (gallery.info(soulRingId).values.showRings) configure(soulRingId, { showRings: false });
    else replay();
  });
  const updateVisibility = (value: Values[string]) => visibility.setAttribute("aria-pressed", String(value === true));
  bindings.set("showRings", updateVisibility);
  updateVisibility(values.showRings);
  actions.append(visibility, button("全部随机", () => playSoulRings()), button("重播", replay));

  const fields = document.createElement("fieldset");
  fields.className = "soul-ring-seeds";
  const label = document.createElement("legend");
  label.textContent = "独立种子";
  fields.append(label);
  for (const [index, field] of soulRingSeedFields.entries()) {
    const cell = document.createElement("div");
    cell.className = "soul-ring-seed";
    const input = wireField(field, values[field.key], (value) => configure(soulRingId, { [field.key]: value }), cell);
    input.setAttribute("aria-label", `${field.label}种子`);
    const reroll = button("随机", () => {
      const seeds = readSoulRingSeeds(gallery.info(soulRingId).values);
      let next = createSoulRingSeed();
      while (seeds.includes(next)) next = createSoulRingSeed();
      configure(soulRingId, { [field.key]: next });
    });
    reroll.setAttribute("aria-label", `随机生成第${index + 1}环种子`);
    cell.append(reroll);
    fields.append(cell);
  }
  controls.append(actions, fields);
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

function elainaTools(id: string) {
  const actions = document.createElement("div");
  actions.className = "action-row wardrobe-tools";
  const file = document.createElement("input");
  file.type = "file";
  file.accept = "model/gltf-binary,.glb";
  file.setAttribute("aria-label", "伊蕾娜角色 GLB");
  file.hidden = true;
  const pick = button("导入本机 GLB", () => file.click());
  const source = document.createElement("a");
  source.href = "https://raw.githubusercontent.com/shoal-rat/majo-no-tabitabi/ac4066ca8b966129f6d16bb1227847d45d320c76/assets/models/journey/elaina.glb";
  source.target = "_blank";
  source.rel = "noopener noreferrer";
  source.textContent = "上游模型文件";
  file.onchange = async () => {
    const model = file.files?.[0];
    file.value = "";
    if (!model) return;
    pick.disabled = true;
    try {
      await gallery.importModel(id, model);
      showNotice("模型已载入，可切换动作", 2200);
    } catch (error) {
      showNotice(error instanceof Error ? error.message : "GLB 读取失败", 4000);
    } finally {
      pick.disabled = false;
      renderMetrics();
    }
  };
  actions.append(pick, source, file);
  return actions;
}

function renderInspector() {
  controls.replaceChildren();
  delete controls.dataset.motionSet;
  bindings.clear();
  if (view === "gallery") {
    const item = assets.get(selected)!;
    workspaceLink.hidden = isolatedWorkspace || item.id !== "avatar-turnaround-gaussian";
    title.textContent = item.name;
    kind.textContent = item.id;
    summary.textContent = item.description;
    const { values } = gallery.info(selected);
    if (selected === soulRingId) {
      soulRingSeedTools(values);
    } else {
      for (const field of item.controls ?? []) {
        wireField(field, values[field.key], (value) => configure(item.id, { [field.key]: value }));
        if (field.key === "motionSet") {
          const status = document.createElement("p");
          status.className = "motion-status";
          status.setAttribute("role", "status");
          status.hidden = true;
          controls.append(status);
        }
      }
    }
    if (isWardrobeExhibit(selected)) controls.append(wardrobeTools(selected));
    if (selected === mblabTravelerExhibit.id) {
      const actions = document.createElement("div");
      actions.className = "action-row wardrobe-tools";
      actions.append(button("看头脸", () => gallery.focus(item.id, "portrait")),
        button("看全身", () => gallery.focus(item.id)));
      controls.append(actions);
    }
    if (selected === elainaReference.id) controls.append(elainaTools(selected));
    renderMetrics();
    return;
  }
  workspaceLink.hidden = true;
  if (view === "flight") {
    title.textContent = "风谷飞行";
    kind.textContent = "Engine SDK";
    summary.textContent = matchMedia("(pointer: coarse)").matches
      ? "按住左侧操纵飞行，右侧拖动镜头。飞近金色停靠台后可降落。"
      : "WASD 操纵飞行，Shift 加速，空格减速，E 降落或起飞。";
    const lab = flight();
    const options = lab.snapshot().options;
    for (const field of flightFields)
      wireField(field, options[field.key as keyof typeof options], (value) => setFlight({ [field.key]: value }));
    controls.append(button("重新开始飞行", () => { lab.reset(); lab.draw(0, false, true); }));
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
  gaitMode: "步态", gaitPhase: "步态相位", gaitSpeed: "地面速度 m/s", gaitLift: "起跑提升 m",
  gaitRootHeight: "所处地面高程 m",
  instanceBytes: "实例属性 B", progress: "跳跃进度", y: "离地高度", lights: "发光点",
  tiles: "可见地形块", terrainTriangles: "地形三角形", heightBytes: "高度纹理 B",
  packedBytes: "静态模型块 B", wakeStations: "尾流截面", interactionBytes: "交互场 B",
  cloudProgress: "云层烘焙进度", renderPixels: "渲染像素数", droppedSteps: "丢弃模拟步", scale: "渲染比例",
  motionStatus: "动作加载状态", elainaClips: "伊蕾娜原版动作数", walkClips: "步行组合动作数",
  hairStatus: "发型加载状态", hairTriangles: "发型三角形",
};

function renderMotionStatus() {
  const status = controls.querySelector<HTMLElement>(".motion-status");
  if (!status) return;
  if (controls.dataset.motionSet === "valley") {
    status.hidden = true;
    return;
  }
  const { metrics: { motionStatus } } = gallery.info(selected);
  const text = motionStatus === "未加载" || motionStatus === "加载中"
    ? "正在载入所选动作组合。"
    : motionStatus === "就绪" ? "" : String(motionStatus);
  status.hidden = text === "";
  if (status.textContent !== text) status.textContent = text;
}

function renderMetrics() {
  if (view === "gallery") renderMotionStatus();
  if (!details.open) return;
  const values = view === "gallery" ? (() => {
    const { width, height, triangles, ...gpu } = gallery.stats();
    return { ...gpu, canvasWidth: width, canvasHeight: height, galleryTriangles: triangles, ...gallery.info(selected).metrics };
  })() : view === "flight" ? (() => {
    const s = flight().snapshot();
    return { ...s.metrics, renderPixels: s.renderPixels, droppedSteps: s.droppedSteps, scale: s.scale };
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
  if (view === "gallery") {
    renderInspector();
    if (id === soulRingId || id === galeWolfId || id === soulSkillId || id === wolfTrainingId) seek(0);
  }
}

function configure(id: string, patch: Values, materialOnly = false) {
  const wolfSkillChanged = view === "gallery" && id === selected && id === galeWolfId &&
    Object.hasOwn(patch, "soulSkill") && patch.soulSkill !== gallery.info(id).values.soulSkill;
  const restart = view === "gallery" && id === selected && (
    (id === galeWolfId && (Object.hasOwn(patch, "motion") || wolfSkillChanged)) ||
    (id === soulSkillId && (Object.hasOwn(patch, "skill") || Object.hasOwn(patch, "seed"))) ||
    (id === wolfTrainingId && Object.hasOwn(patch, "skill"))
  );
  gallery.configure(id, patch, restart ? 0 : seconds, playing, materialOnly);
  if (wolfSkillChanged) gallery.focus(id);
  if (restart) seek(0);
  const result = gallery.info(id);
  if (isolatedWorkspace && id === selected && Object.hasOwn(patch, "surface"))
    studioSurface.textContent = ({ gaussian: "高斯", hybrid: "混合", mesh: "网格" } as Record<string, string>)[String(result.values.surface)] ?? "高斯";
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

function playSoulRings(seeds: readonly number[] = createSoulRingSeeds()) {
  if (view !== "gallery") throw new Error("请在资产展台试演魂环。");
  if (!Array.isArray(seeds) || seeds.length !== soulRingSeedFields.length)
    throw new RangeError("请提供九个魂环种子。");
  const entries = soulRingSeedFields.map(({ key }, index) => [key, seeds[index]]);
  const patch = checked(soulRingSeedFields, Object.fromEntries(entries));
  if (selected === soulRingId) seek(0);
  select(soulRingId, true);
  const result = configure(soulRingId, { ...patch, showRings: true });
  setPlaying(true);
  return result;
}

function seek(value: number) {
  if (!Number.isFinite(value) || value < 0 || value > 86400) throw new RangeError("Time must be between 0 and 86400 seconds");
  seconds = value;
  timeline.value = String(+seconds.toFixed(2));
  const sample = { seconds, dt: 0, reset: true };
  if (view === "gallery") gallery.draw(sample);
  if (view === "scene") runtime?.draw(sample, 0, true);
  if (view === "flight") flight().draw(0, false, true);
  if (view === "scene") bindings.get("hour")?.(runtime!.snapshot().clock.hour);
  renderMetrics();
  return seconds;
}

function step(frames = 1) {
  if (view !== "gallery") throw new Error("请在资产展台步进。");
  if (!Number.isInteger(frames) || frames < 1 || frames > 240) throw new RangeError("步进帧数应在 1 到 240 之间。");
  setPlaying(false);
  const dt = 1 / 60;
  for (let index = 0; index < frames; index++) {
    seconds += dt;
    gallery.advance({ seconds, dt, reset: false });
  }
  timeline.value = String(+seconds.toFixed(2));
  gallery.draw({ seconds, dt: 0, reset: false }, true);
  renderMetrics();
  return snapshot();
}

function updateView() {
  const scene = view === "scene";
  const flying = view === "flight";
  galleryTab.setAttribute("aria-pressed", String(view === "gallery"));
  sceneTab.setAttribute("aria-pressed", String(scene));
  flightTab.setAttribute("aria-pressed", String(flying));
  canvas.hidden = labels.hidden = view !== "gallery";
  library.hidden = isolatedWorkspace || view !== "gallery";
  runtimeHost.hidden = !scene;
  flightHost.hidden = !flying;
  byId("stage").classList.toggle("scene-active", view !== "gallery");
  byId("stage").setAttribute("aria-label", flying ? "3D 飞行实验视口" : scene ? "3D 场景实验视口" : "3D 资产视口");
  focusButton.hidden = view !== "gallery";
  timeline.parentElement!.hidden = flying;
  byId("overview").textContent = view === "gallery" ? "全景" : "重置镜头";
  byId("gesture").hidden = flying;
  byId("gesture").textContent = scene ? "拖动环视 · 滚轮或双指缩放" : "拖动旋转 · 滚轮或双指缩放 · 点材质球切换";
  byId("backend").textContent = flying ? "60 Hz 模拟 · WebGL2" : scene ? "HD 2.5D · WebGL2" : "资产展台 · WebGL2";
  byId("properties").classList.toggle("scene-properties", view !== "gallery");
  byId("properties").parentElement?.classList.toggle("scene-inspector", view !== "gallery");
  renderInspector();
}

async function setView(next: View) {
  if (next !== "gallery" && next !== "scene" && next !== "flight") throw new RangeError(`Unknown view: ${String(next)}`);
  const request = ++latestSwitch;
  if (next === "flight" && !flightLab) {
    showNotice("正在加载飞行实验");
    try {
      const { FlightLab } = await import("./flight-lab");
      if (request !== latestSwitch) return view;
      const host = document.createElement("div");
      host.className = "flight-stage";
      const mounted = await FlightLab.create(host);
      if (request !== latestSwitch) {
        mounted.dispose();
        return view;
      }
      flightLab = mounted;
      flightHost.replaceChildren(host);
    } catch (error) {
      if (request === latestSwitch) showNotice(error instanceof Error ? error.message : String(error));
      throw error;
    }
  }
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
  if (next !== "flight" && flightLab) {
    flightLab.dispose();
    flightLab = undefined;
    flightHost.replaceChildren();
  }
  view = next;
  lastFrame = undefined;
  frames.resetRate();
  diagnostics.textContent = playing ? "—" : "已暂停时间";
  updateView();
  showNotice("");
  if (view === "scene") {
    runtime!.draw({ seconds, dt: 0, reset: false }, 1 / 30, true);
    renderInspector();
  } else if (view === "flight") {
    flight().draw(0, false, true);
    flight().canvas.focus({ preventScroll: true });
  } else gallery.draw({ seconds, dt: 0, reset: true }, true);
  return view;
}

function scene() {
  if (view !== "scene" || !runtime) throw new Error('Call await assetLab.setView("scene") first');
  return runtime;
}

function flight() {
  if (view !== "flight" || !flightLab) throw new Error('Call await assetLab.setView("flight") first');
  return flightLab;
}

function setFlight(patch: Values) {
  const lab = flight();
  lab.configure(checked(flightFields, patch));
  lab.draw(0, false, true);
  const result = lab.snapshot();
  for (const [key, value] of Object.entries(result.options)) bindings.get(key)?.(value);
  renderMetrics();
  return result;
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
  flightLab?.reset();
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
  if (view === "flight") return flight().capture();
  gallery.draw(sample, true);
  return canvas.toDataURL("image/png");
}

function snapshot() {
  return {
    version: 1, view, selected, playing, seconds, performance: frames.report(),
    gallery: gallery.stats(), exhibit: gallery.info(selected),
    scene: view === "scene" ? runtime!.snapshot() : null,
    flight: view === "flight" ? flight().snapshot() : null,
  };
}

function frame(now: number) {
  const wall = lastFrame === undefined ? 0 : (now - lastFrame) / 1000;
  lastFrame = now;
  const dt = playing ? Math.min(wall, 0.06) : 0;
  seconds += dt;
  const sample: Sample = { seconds, dt, reset: false };
  const start = performance.now();
  const drawn = view === "gallery" ? gallery.draw(sample)
    : view === "flight" ? flight().draw(wall, playing)
    : runtime!.draw(sample, Math.min(wall, 0.06));
  if (drawn && !playing && view === "gallery") renderMotionStatus();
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
  snapshot, select, setView, setPlaying, seek, step, reset, capture,
  playSoulRings,
  overview: () => gallery.overview(),
  focus: (id = selected, framing: "full" | "portrait" = "full") => gallery.focus(id, framing),
  project: (id = selected) => gallery.project(id),
  configure: (id: string, patch: Values) => configure(id, patch),
  importModel: (id: string, file: Blob) => gallery.importModel(id, file),
  replaceAvatarAtlas: (id: string, atlas: string, image: Blob | null) => gallery.replaceAtlas(id, atlas, image),
  setMaterial: (id: string, patch: Values) => configure(id, patch, true),
  sceneControls() {
    scene();
    return structuredClone({ controls: runtimeModule!.sceneOptions, effects: runtimeModule!.effectLabels });
  },
  setScene, setEffect, trigger,
  flightControls: () => structuredClone(flightFields),
  setFlight,
  setFlightInput: (input: FlightInput | null) => flight().setInput(input),
  flightStep: (ticks: number, input?: FlightInput) => { setPlaying(false); return flight().advance(ticks, input); },
  flightAction: () => flight().action(),
  resetFlight: (...args: Parameters<FlightLab["reset"]>) => {
    const lab = flight();
    lab.reset(...args);
    lab.draw(0, false, true);
    return lab.snapshot();
  },
};

declare global { interface Window { readonly assetLab: typeof api; } }

async function init() {
  const context = canvas.getContext("webgl2", { alpha: false, antialias: true, powerPreference: "high-performance" });
  if (!context) throw Error("资产展台需要支持 WebGL2 的浏览器或显卡");
  await (isolatedWorkspace ? prepareAvatar() : prepareCatalog());
  const finish = isolatedWorkspace ? () => (_seconds: number) => {} : finishCatalog;
  gallery = new Gallery(canvas, context, labels, catalog, douluoShared, finish, onTap,
    isolatedWorkspace ? "#b8b8b5" : undefined);
  if (isWardrobeExhibit(selected) || selected === mblabTravelerExhibit.id) {
    const look: Values = {};
    for (const field of assets.get(selected)!.controls ?? []) {
      if (field.type !== "select" || !["outfit", "hair", "face", "motionSet", "elainaClip", "walkClip", "movement", "skin", "shoes"].includes(field.key)) continue;
      const id = parameters.get(field.key);
      if (id && Object.hasOwn(field.options, id)) look[field.key] = id;
    }
    if (Object.keys(look).length) gallery.configure(selected, look, 0, false);
  }
  gallery.select(selected);
  if (isolatedWorkspace) studioSurface.textContent = "高斯";
  if (initial && assets.has(initial)) gallery.focus(initial,
    (isWardrobeExhibit(initial) || initial === mblabTravelerExhibit.id) && parameters.get("view") === "portrait" ? "portrait" : "full");
  categories.add(new Option("全部类别", ""));
  for (const category of new Set(catalog.map((asset) => asset.category))) categories.add(new Option(category, category));
  query.addEventListener("input", renderList);
  categories.addEventListener("change", renderList);
  list.addEventListener("click", (event) => {
    const row = (event.target as HTMLElement).closest<HTMLButtonElement>("button[data-id]");
    if (row?.dataset.id) select(row.dataset.id, true);
  });
  byId("overview").onclick = () => view === "gallery" ? gallery.overview() : view === "flight" ? flight().home() : scene().home();
  focusButton.onclick = () => gallery.focus(selected);
  studioViews.addEventListener("click", (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>("button[data-view]");
    if (button) gallery.viewFrom(selected, button.dataset.view as "front" | "side" | "back");
  });
  studioSurface.onclick = () => {
    const current = String(gallery.info(selected).values.surface ?? "gaussian");
    const next = current === "gaussian" ? "hybrid" : current === "hybrid" ? "mesh" : "gaussian";
    configure(selected, { surface: next });
  };
  studioAdjustments.onclick = () => {
    const open = document.body.classList.toggle("adjustments-open");
    studioAdjustments.setAttribute("aria-expanded", String(open));
  };
  galleryTab.onclick = () => { void setView("gallery"); };
  sceneTab.onclick = () => { void setView("scene").catch(() => {}); };
  flightTab.onclick = () => { void setView("flight").catch(() => {}); };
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
    flightLab?.releaseInput();
    if (document.hidden) cancelAnimationFrame(animationFrame);
    else animationFrame = requestAnimationFrame(frame);
  });
  window.addEventListener("pagehide", (event) => {
    if (event.persisted) return;
    cancelAnimationFrame(animationFrame);
    gallery.dispose();
    flightLab?.dispose();
  });
  if (!document.hidden) animationFrame = requestAnimationFrame(frame);
  if (parameters.get("view") === "scene") void setView("scene").catch(() => {});
  if (parameters.get("view") === "flight") void setView("flight").catch(() => {});
}

void init().catch((error: unknown) => {
  byId("backend").textContent = "初始化失败";
  showNotice(error instanceof Error ? error.message : String(error));
  console.error(error);
});
