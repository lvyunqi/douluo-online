import { defaultVideoSettings, videoGroups } from "./video-settings.js";
import { bindRotatedScroll } from "./rotated-scroll.js";
import { keyboardGroups, keyLabel } from "./key-bindings.js";

function videoSetting([id, title, options]) {
  const row = document.createElement("div");
  row.className = "settings-row";
  const name = document.createElement("span");
  name.className = "settings-label";
  name.id = `video-${id}-label`;
  name.textContent = title;
  const choices = document.createElement("div");
  choices.className = "settings-choices";
  choices.setAttribute("role", "radiogroup");
  choices.setAttribute("aria-labelledby", name.id);
  for (const [value, option] of options) {
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.type = "radio";
    input.name = `video-${id}`;
    input.value = value;
    input.checked = value === "auto";
    const text = document.createElement("span");
    text.textContent = option;
    label.append(input, text);
    choices.append(label);
  }
  row.append(name, choices);
  return row;
}

const keyboardHelp = "键位保存在当前浏览器。";
const recorderNavigationKeys = ["Enter", "Backspace", "Home", "End", "PageUp", "PageDown"];

function createKeyboardSettings(root, status, bindings) {
  const groups = root.querySelector(".settings-keyboard-groups");
  const reset = root.querySelector("#settings-reset-keys");
  const rows = [];
  let recording, pendingShift;

  function feedback(text = keyboardHelp, state = "") {
    status.textContent = text;
    status.dataset.state = state;
  }

  function render(row) {
    const [primary, ...alternates] = bindings.codes(row.id).map(keyLabel);
    const active = row === recording;
    row.primary.textContent = active ? "请按键" : primary;
    row.button.setAttribute("aria-pressed", String(active));
    row.button.setAttribute("aria-label", active ? `${row.label}，等待按键，按 Esc 取消`
      : `${row.label}，当前 ${[primary, ...alternates].join("、")}，修改键位`);
    row.alternates.replaceChildren(...alternates.map((label) => {
      const key = document.createElement("kbd");
      key.textContent = label;
      return key;
    }));
  }

  function cancel(message) {
    if (!recording) return;
    const row = recording;
    recording = undefined;
    pendingShift = undefined;
    render(row);
    feedback(message);
  }

  function applyKey(event) {
    const { id, label } = recording;
    const result = bindings.bind(id, event.code);
    if (!result.ok && result.reason === "invalid") {
      feedback("这个键无法绑定，请换一个键。", "warning");
      return;
    }
    event.preventDefault();
    const key = keyLabel(event.code);
    if (!result.ok) {
      feedback(`${key} 已绑定到${result.conflict}，请换一个键。`, "warning");
      return;
    }
    cancel();
    feedback(result.saved ? `已将${label}绑定到 ${key}。`
      : "新键位已生效，浏览器无法保存。", result.saved ? "" : "warning");
  }

  for (const [index, [group, entries]] of Object.entries(keyboardGroups).entries()) {
    const section = document.createElement("section");
    section.className = "settings-group settings-keyboard-group";
    const heading = document.createElement("h2");
    heading.id = `keyboard-group-${index}`;
    heading.textContent = group;
    section.setAttribute("aria-labelledby", heading.id);
    section.append(heading);
    for (const [id, label] of entries) {
      const line = document.createElement("div");
      line.className = "settings-binding-row";
      const name = document.createElement("span");
      name.textContent = label;
      const keyset = document.createElement("span");
      keyset.className = "settings-binding-keys";
      const button = document.createElement("button");
      button.type = "button";
      const primary = document.createElement("kbd");
      const alternates = document.createElement("span");
      alternates.className = "settings-binding-alternates";
      alternates.setAttribute("aria-hidden", "true");
      const row = { id, label, button, primary, alternates };
      button.append(primary);
      keyset.append(button, alternates);
      line.append(name, keyset);
      section.append(line);
      rows.push(row);
      render(row);
      button.addEventListener("click", () => {
        if (recording === row) {
          cancel("已取消改绑。");
          return;
        }
        cancel();
        button.focus({ preventScroll: true });
        recording = row;
        render(row);
        feedback(`为${label}按下新键，按 Esc 取消。`);
      });
      button.addEventListener("blur", () => {
        if (recording === row) cancel();
      });
    }
    groups.append(section);
  }

  reset.addEventListener("click", () => {
    cancel();
    const saved = bindings.reset();
    rows.forEach(render);
    feedback(saved ? "已恢复默认键位。" : "已恢复默认，浏览器无法保存键位。", saved ? "" : "warning");
  });
  addEventListener("blur", () => cancel());
  root.addEventListener("keyup", (event) => {
    if (recording && event.code === pendingShift) {
      pendingShift = undefined;
      applyKey(event);
    }
  });

  return {
    cancel,
    record(event) {
      if (!recording) return false;
      if (event.ctrlKey || event.altKey || event.metaKey) {
        pendingShift = undefined;
        return true;
      }
      if (recorderNavigationKeys.includes(event.key)) event.preventDefault();
      if (event.repeat) {
        if (event.key === "Escape") event.preventDefault();
        return true;
      }
      pendingShift = undefined;
      if (event.key === "Tab") {
        cancel();
        return false;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        cancel("已取消改绑。");
        return true;
      }
      if (event.key === "Shift") {
        // Wait for release so Shift+Tab and browser shortcuts keep working.
        pendingShift = event.code;
      } else if (!event.shiftKey) {
        applyKey(event);
      }
      return true;
    },
  };
}

export function createGameSettings(game, resetInput, onVideoChange, onPlayerPanel, onAmbienceChange, keyBindings, onAppearance) {
  const menu = game.querySelector("#game-menu");
  const toggle = menu.querySelector("#game-menu-toggle");
  const actions = menu.querySelector("#game-menu-actions");
  const panel = game.querySelector("#game-settings");
  const video = panel.querySelector("#settings-video");
  const diagnostics = panel.querySelector("#render-diagnostics");
  let diagnosticsKey;
  const keyboard = panel.querySelector("#settings-keyboard");
  const tabs = [...panel.querySelectorAll('[role="tab"]')];
  const close = panel.querySelector("#close-settings");
  const status = panel.querySelector("#settings-save-status");
  const keyboardStatus = panel.querySelector("#settings-keyboard-status");
  const volume = panel.querySelector("#ambience-volume");
  const value = panel.querySelector("#ambience-volume-value");
  const volumeKey = "douluo-ambience-volume";
  for (const [group, settings] of Object.entries(videoGroups)) {
    panel.querySelector(`#video-${group}`).append(...settings.map(videoSetting));
  }
  bindRotatedScroll(game, video, "#ambience-volume");
  bindRotatedScroll(game, keyboard);
  const keyboardSettings = createKeyboardSettings(keyboard, keyboardStatus, keyBindings);

  try { volume.value = localStorage.getItem(volumeKey) ?? volume.defaultValue; } catch { /* Optional device preference. */ }
  function updateVolume() {
    value.value = volume.value + "%";
    volume.setAttribute("aria-valuetext", volume.valueAsNumber ? value.value : "静音");
    onAmbienceChange(volume.valueAsNumber / 100);
  }
  updateVolume();
  volume.addEventListener("input", updateVolume);
  volume.addEventListener("change", () => {
    try { localStorage.setItem(volumeKey, volume.value); } catch { /* The session still uses the new volume. */ }
  });

  function selectTab(tab) {
    for (const button of tabs) {
      const selected = button === tab;
      button.setAttribute("aria-selected", String(selected));
      button.tabIndex = selected ? 0 : -1;
    }
    const showKeyboard = tab.id === "settings-keyboard-tab";
    if (!showKeyboard) keyboardSettings.cancel();
    video.hidden = status.hidden = showKeyboard;
    keyboard.hidden = keyboardStatus.hidden = !showKeyboard;
  }
  for (const tab of tabs) tab.addEventListener("click", () => selectTab(tab));
  panel.querySelector(".settings-tabs").addEventListener("keydown", (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return;
    const current = tabs.indexOf(event.target);
    const delta = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
    const next = event.key === "Home" ? tabs[0] : event.key === "End" ? tabs.at(-1)
      : delta && tabs[(current + delta + tabs.length) % tabs.length];
    if (!next) return;
    event.preventDefault();
    selectTab(next);
    next.focus();
  });

  let selected = { ...defaultVideoSettings };
  video.addEventListener("change", ({ target }) => {
    if (!target.matches("input:checked")) return;
    const key = target.name.slice("video-".length);
    selected = { ...selected, [key]: target.value };
    onVideoChange(selected);
  });

  let expanded = false;
  let suspended = [];
  function setExpanded(open) {
    expanded = open;
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-label", open ? "收起游戏菜单" : "展开游戏菜单");
    actions.inert = !open;
  }

  toggle.addEventListener("click", () => setExpanded(!expanded));
  menu.addEventListener("keydown", (event) => {
    if (event.code === "Space") event.stopPropagation();
  });
  document.addEventListener("pointerdown", (event) => {
    if (expanded && !menu.contains(event.target)) setExpanded(false);
  });
  for (const [id, tab] of [["open-player", "attributes"], ["open-inventory", "inventory"]]) {
    menu.querySelector(`#${id}`)?.addEventListener("click", () => {
      setExpanded(false);
      onPlayerPanel?.(tab);
    });
  }
  menu.querySelector("#open-appearance").addEventListener("click", () => {
    setExpanded(false);
    toggle.focus({ preventScroll: true });
    onAppearance();
  });
  menu.querySelector("#open-settings").addEventListener("click", () => {
    setExpanded(false);
    selectTab(tabs[0]);
    panel.hidden = false;
    video.scrollTop = keyboard.scrollTop = 0;
    suspended = [...game.children].filter((child) => child !== panel && !child.inert);
    for (const child of suspended) child.inert = true;
    resetInput();
    close.focus({ preventScroll: true });
  });

  function closeSettings() {
    keyboardSettings.cancel();
    panel.hidden = true;
    for (const child of suspended) child.inert = false;
    suspended = [];
    toggle.focus({ preventScroll: true });
  }

  close.addEventListener("click", closeSettings);
  document.addEventListener("keydown", (event) => {
    if (event.defaultPrevented || event.isComposing || event.keyCode === 229) return;
    if (!panel.hidden && keyboardSettings.record(event)) return;
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "Escape") {
      if (event.repeat) return;
      if (!panel.hidden) {
        event.preventDefault();
        closeSettings();
      } else if (expanded) {
        event.preventDefault();
        setExpanded(false);
        toggle.focus({ preventScroll: true });
      }
    } else if (event.key === "Tab" && !panel.hidden) {
      const focusable = [...panel.querySelectorAll('button:not(:disabled):not([tabindex="-1"]), input:checked, input[type=range]')]
        .filter((node) => !node.closest("[hidden]"));
      const first = focusable[0], last = focusable[focusable.length - 1];
      const next = event.shiftKey && document.activeElement === first ? last
        : !event.shiftKey && document.activeElement === last ? first : null;
      if (next) {
        event.preventDefault();
        next.focus();
      }
    }
  });

  return {
    show() { menu.hidden = false; },
    setVideo(preferences) {
      selected = { ...defaultVideoSettings, ...preferences };
      for (const input of video.querySelectorAll('input[type="radio"]')) {
        input.checked = selected[input.name.slice("video-".length)] === input.value;
      }
    },
    setSaveStatus(message) { status.textContent = message; },
    setDiagnostics(rows) {
      const key = JSON.stringify(rows);
      if (key === diagnosticsKey) return;
      diagnosticsKey = key;
      diagnostics.replaceChildren(...rows.flatMap(([name, value]) => {
        const term = document.createElement("dt");
        term.textContent = name;
        const detail = document.createElement("dd");
        detail.textContent = value;
        return [term, detail];
      }));
    },
    get open() { return !panel.hidden; },
  };
}
