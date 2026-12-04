import {
  ACESFilmicToneMapping, CircleGeometry, Color, DirectionalLight, Group, HemisphereLight, Mesh,
  MeshStandardMaterial, PerspectiveCamera, Scene, WebGLRenderer,
} from "three";
import { ResourceScope } from "@worldforge/web";
import { appearanceSections, defaultAppearance, footwear, normalizeAppearance, skinTones } from "./appearance.js";
import { createCharacter, prepareCharacter } from "./avatar.js";

function node(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}

function choices(key, title, values, current) {
  const group = node("fieldset", "character-group");
  group.dataset.field = key;
  group.append(node("legend", null, title));
  for (const [value, style] of Object.entries(values)) {
    const label = node("label", "character-chip");
    const input = node("input");
    Object.assign(input, { type: "radio", name: `character-${key}`, value, checked: value === current });
    const caption = node("span");
    const color = style.color ?? style.upper;
    if (color) {
      const swatch = node("i");
      swatch.setAttribute("aria-hidden", "true");
      swatch.style.setProperty("--swatch", color);
      caption.append(swatch);
    }
    caption.append(style.name);
    label.append(input, caption);
    group.append(label);
  }
  return group;
}

function signed(value) { return value > 0 ? `+${value}` : String(value); }

function createAppearanceEditor(dialog) {
  const find = selector => dialog.querySelector(selector);
  const fields = find(".character-fields"), canvas = find("canvas");
  const previewState = find(".character-preview-state"), saveState = find(".character-save-state");
  const submit = find(".character-submit"), reset = find(".character-reset");
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const cameraButtons = [...dialog.querySelectorAll("[data-character-view]")];
  let draft, session, dragging;
  let tab = "style", sectionIndex = 0, portrait = true;
  const sections = () => appearanceSections.filter(({ portrait }) => Boolean(portrait) === (tab === "face"));

  function setCamera(face) {
    portrait = face;
    for (const button of cameraButtons) {
      button.setAttribute("aria-pressed", String((button.dataset.characterView === "portrait") === face));
    }
  }

  function renderFields() {
    fields.replaceChildren();
    fields.scrollTop = 0;
    reset.textContent = tab === "style" ? "重置外观" : "重置本部位";
    if (tab === "style") {
      const uniform = node("div", "character-uniform");
      uniform.append(node("strong", null, "服装"), node("span", null, "O7218 白色制服（固定）"));
      fields.append(choices("skin", "肤色", skinTones, draft.skin), uniform, choices("shoes", "鞋履", footwear, draft.shoes));
      return;
    }
    const part = node("label", "character-part", "部位");
    const select = node("select");
    select.name = "character-part";
    const groups = sections();
    groups.forEach(({ label }, i) => {
      const option = node("option", null, label);
      option.value = String(i);
      option.selected = i === sectionIndex;
      select.append(option);
    });
    part.append(select);
    fields.append(part);
    for (const { key, label, min, max, step } of groups[sectionIndex].controls) {
      const row = node("label", "character-slider");
      const input = node("input");
      Object.assign(input, { name: key, type: "range", min, max, step, value: String(draft.shape[key] ?? 0) });
      input.setAttribute("aria-label", label);
      row.append(node("span", null, label), node("output", null, signed(input.valueAsNumber)), input);
      fields.append(row);
    }
  }

  function updateDraft() {
    session.dirty = true;
    saveState.textContent = "";
  }

  fields.addEventListener("input", ({ target }) => {
    if (target.type !== "range") return;
    draft.shape[target.name] = target.valueAsNumber;
    target.previousElementSibling.value = signed(target.valueAsNumber);
    updateDraft();
  });
  fields.addEventListener("change", ({ target }) => {
    if (target.name === "character-part") {
      sectionIndex = Number(target.value);
      renderFields();
      find(".character-part select").focus({ preventScroll: true });
    } else if (target.name === "character-skin" || target.name === "character-shoes") {
      const key = target.name.slice("character-".length);
      draft[key] = target.value;
      if (key === "shoes") setCamera(false);
      updateDraft();
    }
  });
  find(".character-tabs").addEventListener("change", ({ target }) => {
    tab = target.value;
    sectionIndex = 0;
    setCamera(tab !== "body");
    renderFields();
  });
  reset.addEventListener("click", () => {
    if (tab === "style") Object.assign(draft, { skin: defaultAppearance.skin, shoes: defaultAppearance.shoes });
    else for (const { key } of sections()[sectionIndex].controls) delete draft.shape[key];
    renderFields();
    updateDraft();
  });

  for (const button of cameraButtons) button.addEventListener("click", () => setCamera(button.dataset.characterView === "portrait"));
  canvas.addEventListener("pointerdown", event => {
    if (event.button !== 0 || !event.isPrimary || !session) return;
    canvas.setPointerCapture(event.pointerId);
    dragging = { id: event.pointerId, x: event.clientX };
  });
  canvas.addEventListener("pointermove", event => {
    if (dragging?.id !== event.pointerId) return;
    session.yaw += (event.clientX - dragging.x) * .009;
    dragging.x = event.clientX;
  });
  canvas.addEventListener("lostpointercapture", () => { dragging = undefined; });
  canvas.addEventListener("keydown", event => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    session.yaw += event.key === "ArrowLeft" ? -.18 : .18;
  });

  function close() {
    if (!session) return;
    const current = session;
    session = dragging = undefined;
    cancelAnimationFrame(current.frame);
    current.scope.dispose();
    dialog.close();
  }
  find("[data-character-close]").addEventListener("click", close);
  dialog.addEventListener("cancel", event => { event.preventDefault(); close(); });
  submit.addEventListener("click", () => {
    if (!session?.avatar) return;
    try {
      session.onSave(normalizeAppearance(draft));
      close();
    } catch (error) {
      console.error(error);
      saveState.textContent = "保存失败，请重试。";
    }
  });

  async function preview(current) {
    try {
      const asset = await prepareCharacter();
      if (session !== current) return;
      const { scope } = current;
      const renderer = scope.own(new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "low-power" }));
      renderer.toneMapping = ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.13;
      renderer.setClearColor(0, 0);
      const scene = new Scene(), stage = new Group();
      scene.add(stage, new HemisphereLight("#f5f1df", "#5e6e60", 2.25));
      const key = new DirectionalLight("#fff4e6", 1.9);
      key.position.set(-3, 6, 5);
      const fill = new DirectionalLight("#ecf5fa", .85);
      fill.position.set(3, 2, 6);
      const rim = new DirectionalLight("#badbd0", 2.0);
      rim.position.set(2, 4, -4);
      scene.add(key, fill, rim);
      const ground = new Mesh(scope.own(new CircleGeometry(1.03, 64)),
        scope.own(new MeshStandardMaterial({ color: new Color("#3b544d"), roughness: 1 })));
      ground.rotation.x = -Math.PI / 2;
      ground.position.y = -.014;
      scene.add(ground);
      const avatar = current.avatar = createCharacter(asset, scope, draft);
      stage.add(avatar.model);
      const camera = new PerspectiveCamera(32, 1, .025, 30);
      let time = 0, previous = performance.now(), width = 0, height = 0;
      previewState.hidden = true;
      submit.disabled = false;

      function frame(now) {
        if (session !== current) return;
        const dt = Math.max(0, Math.min(.033, (now - previous) / 1000));
        previous = now;
        if (!reducedMotion.matches) time += dt;
        if (current.dirty) {
          avatar.apply(draft);
          current.dirty = false;
        }
        const w = canvas.clientWidth, h = canvas.clientHeight;
        if (w !== width || h !== height) {
          width = w;
          height = h;
          renderer.setDrawingBufferSize(Math.max(1, w), Math.max(1, h), Math.min(devicePixelRatio, 1.5));
          camera.aspect = w / Math.max(1, h);
          camera.updateProjectionMatrix();
        }
        stage.rotation.y = current.yaw;
        const y = portrait ? avatar.portraitHeight - .04 : avatar.portraitHeight * .55;
        const distance = (portrait ? 1.04 : 4.23) / Math.min(1, camera.aspect / .70);
        camera.position.set(0, y + (portrait ? .025 : .24), distance);
        camera.lookAt(0, y, 0);
        avatar.sample({ seconds: time, dt, reset: false });
        renderer.render(scene, camera);
        current.frame = requestAnimationFrame(frame);
      }
      current.frame = requestAnimationFrame(frame);
    } catch (error) {
      if (session !== current) return;
      console.error(error);
      previewState.textContent = "角色预览加载失败，请关闭后重试。";
      previewState.hidden = false;
    }
  }

  return {
    get open() { return dialog.open; },
    show(value, onSave) {
      if (dialog.open) return;
      draft = normalizeAppearance(value);
      tab = "style";
      sectionIndex = 0;
      find('input[value="style"]').checked = true;
      setCamera(true);
      renderFields();
      submit.disabled = true;
      saveState.textContent = "";
      previewState.textContent = "正在准备角色预览…";
      previewState.hidden = false;
      dialog.showModal();
      find("h1").focus({ preventScroll: true });
      session = { scope: new ResourceScope(), yaw: -.10, onSave };
      void preview(session);
    },
  };
}

let editor;
export function openAppearanceEditor(value, onSave) {
  editor ??= createAppearanceEditor(document.getElementById("character-editor"));
  editor.show(value, onSave);
}
