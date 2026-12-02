import { avatarSkinTones } from "../../../demo/apps/asset-lab/src/avatar";
import wardrobe from "../../../demo/content/avatar-wardrobe.json";
import { appearanceControls, appearanceSections, characterAppearance } from "./character-appearance.js";
import { mountCharacterPreview } from "./character-preview.js";
import { mountAppearanceFields } from "./appearance-fields.js";
import { bindRotatedScroll } from "./rotated-scroll.js";

const defaults = Object.fromEntries(Object.values(appearanceControls).map(({ key, value }) => [key, value]));
const outfitColors = Object.fromEntries(Object.entries(wardrobe).map(([key, { coat }]) => [key, coat]));
const sectionNames = { face: "面容", eyes: "眼睛", hair: "发型", outfit: "衣装" };

function mountEditor(screen, prefix, rotationRoot) {
  const form = screen.querySelector(".creator-form");
  const keys = Object.keys(appearanceSections);
  form.insertAdjacentHTML("beforebegin", `
    <div class="creator-stage">
      <div id="${prefix}-model" class="creator-model" aria-label="3D 角色预览"></div>
      <p id="${prefix}-preview-message" class="creator-preview-message" role="status">正在准备角色预览…</p>
      <button id="${prefix}-preview-retry" class="creator-text creator-preview-retry" type="button" hidden>重新加载预览</button>
      <div class="creator-view" role="group" aria-label="预览镜头">
        <button type="button" data-view="face" aria-pressed="true">面部</button>
        <button type="button" data-view="full" aria-pressed="false">全身</button>
        <button type="button" id="${prefix}-turn" aria-label="旋转角色" title="旋转角色">
          <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 8A8 8 0 1 0 20 16M20 4v4h-4"/></svg>
        </button>
      </div>
    </div>`);
  form.insertAdjacentHTML("afterbegin", `
    <div class="creator-tabs" role="tablist" aria-label="外观分类">
      ${keys.map(key => `<button type="button" role="tab" id="${prefix}-tab-${key}" data-section="${key}" aria-controls="${prefix}-${key}">${sectionNames[key]}</button>`).join("")}
    </div>
    <div class="creator-options" id="${prefix}-options">
      ${keys.map(key => `<div id="${prefix}-${key}" role="tabpanel" aria-labelledby="${prefix}-tab-${key}"></div>`).join("")}
    </div>`);

  const options = form.querySelector(".creator-options");
  const tabs = [...form.querySelectorAll('[role="tab"]')];
  const views = [...screen.querySelectorAll("[data-view]")];
  const stage = screen.querySelector(".creator-model");
  const message = screen.querySelector(".creator-preview-message");
  const retry = screen.querySelector(".creator-preview-retry");
  const syncFields = [];
  let initial;
  let settings;
  let preview;
  let controller;
  let view;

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
      screen.querySelector(`#${button.getAttribute("aria-controls")}`).hidden = !active;
    }
    options.scrollTop = 0;
    selectView(tab.dataset.section === "outfit" ? "full" : "face");
  }

  function rotatedSlider(event) {
    const input = event.target;
    if (!rotationRoot.classList.contains("landscape-fallback") || event.pointerType !== "touch" ||
        !(input instanceof HTMLInputElement) || input.type !== "range") return;
    if (event.type === "pointerdown") input.setPointerCapture(event.pointerId);
    else if (!input.hasPointerCapture(event.pointerId)) return;
    event.preventDefault();
    const { top, height } = input.getBoundingClientRect();
    input.value = +input.min + (event.clientY - top) / height * (+input.max - +input.min);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }

  for (const [section, fieldKeys] of Object.entries(appearanceSections)) {
    const fields = fieldKeys.map((key) => key === "face"
      ? { ...appearanceControls[key], label: "眉眼预设" } : appearanceControls[key]);
    syncFields.push(mountAppearanceFields(screen.querySelector(`#${prefix}-${section}`), fields, {
      swatches: { skin: avatarSkinTones, outfit: outfitColors },
      onChange(key, value) {
        settings[key] = value;
        preview?.apply(settings);
      },
    }));
  }

  function resetAppearance() {
    settings = { ...initial };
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
      const model = await mountCharacterPreview(stage, { signal: request.signal });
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

  screen.querySelector(`#${prefix}-reset`).addEventListener("click", resetAppearance);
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
  screen.querySelector(`#${prefix}-turn`).addEventListener("click", () => preview?.turn());
  retry.addEventListener("click", loadPreview);
  options.addEventListener("pointerdown", rotatedSlider);
  options.addEventListener("pointermove", rotatedSlider);
  bindRotatedScroll(rotationRoot, options, 'input[type="range"]');

  return {
    open(appearance) {
      initial = { ...defaults, ...characterAppearance(appearance) };
      screen.hidden = false;
      resetAppearance();
      selectTab(tabs[0]);
      void loadPreview();
    },
    close() {
      screen.hidden = true;
      controller?.abort();
      controller = undefined;
      preview?.dispose();
      preview = undefined;
      form.reset();
      settings = { ...defaults };
    },
    getAppearance() { return { ...settings }; },
  };
}

let startupEditor;

export function openCreator() {
  const screen = document.getElementById("startup-creator");
  startupEditor ??= mountEditor(screen, "creator", screen);
  startupEditor.open();
  screen.querySelector("#creator-submit").disabled = false;
  screen.querySelector("#creator-title").focus({ preventScroll: true });
}

export function closeCreator() {
  startupEditor?.close();
}

export function getAppearance() {
  return startupEditor?.getAppearance() ?? { ...defaults };
}

export function createAppearanceEditor(host, { onSave, onCancel }) {
  host.classList.add("player-appearance-editor");
  host.innerHTML = `
    <form class="creator-form" aria-label="编辑角色外观">
      <div class="creator-footer">
        <p class="creator-save-error" role="alert" hidden></p>
        <div class="creator-actions">
          <button id="player-creator-reset" class="creator-text" data-action="reset" type="button">恢复原貌</button>
          <button class="creator-text" data-action="cancel" type="button">取消</button>
          <button class="creator-confirm" data-action="save" type="submit">保存外观</button>
        </div>
      </div>
    </form>`;
  const editor = mountEditor(host, "player-creator", host.closest("#game"));
  const form = host.querySelector("form");
  const save = form.querySelector('[data-action="save"]');
  const errorMessage = form.querySelector(".creator-save-error");

  function setError(message) {
    errorMessage.textContent = message;
    errorMessage.hidden = !message;
  }

  function setSaving(busy) {
    form.inert = busy;
    form.setAttribute("aria-busy", String(busy));
    save.disabled = busy;
    save.textContent = busy ? "保存中…" : "保存外观";
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!form.inert) onSave(editor.getAppearance());
  });
  form.querySelector('[data-action="cancel"]').addEventListener("click", onCancel);

  return {
    open(appearance) {
      setSaving(false);
      setError("");
      editor.open(appearance);
      host.querySelector('[role="tab"][aria-selected="true"]').focus({ preventScroll: true });
    },
    close: editor.close,
    setSaving,
    setError,
  };
}
