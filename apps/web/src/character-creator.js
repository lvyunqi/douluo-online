import { avatarSkinTones } from "../../../demo/apps/asset-lab/src/avatar";
import wardrobe from "../../../demo/content/avatar-wardrobe.json";
import { appearanceControls, appearanceSections } from "./character-appearance.js";
import { mountCharacterPreview } from "./character-preview.js";
import { mountAppearanceFields } from "./appearance-fields.js";
import { bindRotatedScroll } from "./rotated-scroll.js";

const $ = (id) => document.getElementById(id);
const form = $("character-create");
const screen = $("startup-creator");
const options = $("creator-options");
const submit = $("creator-submit");
const message = $("creator-preview-message");
const retry = $("creator-preview-retry");
const tabs = [...form.querySelectorAll('[role="tab"]')];
const views = [...screen.querySelectorAll("[data-view]")];
const controls = Object.values(appearanceControls);
const defaults = Object.fromEntries(controls.map(({ key, value }) => [key, value]));
const outfitColors = Object.fromEntries(Object.entries(wardrobe).map(([key, { coat }]) => [key, coat]));
const settings = { ...defaults };
const syncFields = [];
let preview;
let controller;
let view = "face";
let mounted = false;

function selectView(next) {
  view = next;
  for (const button of views) button.setAttribute("aria-pressed", String(button.dataset.view === view));
  preview?.setView(view);
}

function selectTab(tab) {
  for (const button of tabs) {
    const active = button === tab;
    button.setAttribute("aria-selected", String(active));
    button.tabIndex = active ? 0 : -1;
    $(button.getAttribute("aria-controls")).hidden = !active;
  }
  options.scrollTop = 0;
  selectView(tab.id === "creator-tab-outfit" ? "full" : "face");
}

function rotatedSlider(event) {
  const input = event.target;
  if (!screen.classList.contains("landscape-fallback") || event.pointerType !== "touch" ||
      !(input instanceof HTMLInputElement) || input.type !== "range") return;
  if (event.type === "pointerdown") input.setPointerCapture(event.pointerId);
  else if (!input.hasPointerCapture(event.pointerId)) return;
  event.preventDefault();
  const { top, height } = input.getBoundingClientRect();
  input.value = +input.min + (event.clientY - top) / height * (+input.max - +input.min);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

function mountControls() {
  for (const [section, keys] of Object.entries(appearanceSections)) {
    const panel = $(`creator-${section}`);
    const fields = keys.map((key) => key === "face"
      ? { ...appearanceControls[key], label: "眉眼预设" } : appearanceControls[key]);
    syncFields.push(mountAppearanceFields(panel, fields, {
      swatches: { skin: avatarSkinTones, outfit: outfitColors },
      onChange(key, value) {
        settings[key] = value;
        preview?.apply(settings);
      },
    }));
  }
  $("creator-reset").addEventListener("click", resetAppearance);
  for (const tab of tabs) tab.addEventListener("click", () => selectTab(tab));
  form.querySelector('[role="tablist"]').addEventListener("keydown", (event) => {
    const index = tabs.indexOf(event.target);
    if (index < 0) return;
    const next = {
      ArrowRight: (index + 1) % tabs.length,
      ArrowLeft: (index + tabs.length - 1) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    selectTab(tabs[next]);
    tabs[next].focus();
  });
  for (const button of views) button.addEventListener("click", () => selectView(button.dataset.view));
  $("creator-turn").addEventListener("click", () => preview?.turn());
  retry.addEventListener("click", loadPreview);
  options.addEventListener("pointerdown", rotatedSlider);
  options.addEventListener("pointermove", rotatedSlider);
  bindRotatedScroll(screen, options, 'input[type="range"]');
  mounted = true;
}

function resetAppearance() {
  Object.assign(settings, defaults);
  for (const sync of syncFields) sync(settings);
  preview?.apply(settings);
  preview?.resetView();
}

async function loadPreview() {
  if (controller || preview) return;
  const request = controller = new AbortController();
  message.textContent = "正在准备角色预览…";
  message.hidden = false;
  retry.hidden = true;
  try {
    const model = await mountCharacterPreview($("creator-model"), { signal: request.signal });
    if (request !== controller) {
      model.dispose();
      return;
    }
    preview = model;
    preview.apply(settings);
    preview.setView(view);
    message.hidden = true;
  } catch (error) {
    if (request !== controller) return;
    preview?.dispose();
    preview = undefined;
    console.error(error);
    message.textContent = "角色预览暂时无法显示。";
    retry.hidden = false;
  } finally {
    if (request === controller) controller = undefined;
  }
}

export function openCreator() {
  if (!mounted) mountControls();
  screen.hidden = false;
  submit.disabled = false;
  $("creator-title").focus({ preventScroll: true });
  void loadPreview();
}

export function closeCreator() {
  screen.hidden = true;
  controller?.abort();
  controller = undefined;
  preview?.dispose();
  preview = undefined;
  form.reset();
  if (mounted) {
    resetAppearance();
    selectTab(tabs[0]);
  }
}

export function getAppearance() {
  return { ...settings };
}
