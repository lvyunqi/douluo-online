import { defaultVideoSettings, videoGroups } from "./video-settings.js";
import { bindRotatedScroll } from "./rotated-scroll.js";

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

export function createGameSettings(game, resetInput, onVideoChange, onPlayerPanel, onAmbienceChange) {
  const menu = game.querySelector("#game-menu");
  const toggle = menu.querySelector("#game-menu-toggle");
  const actions = menu.querySelector("#game-menu-actions");
  const panel = game.querySelector("#game-settings");
  const video = panel.querySelector("#settings-video");
  const close = panel.querySelector("#close-settings");
  const status = panel.querySelector("#settings-save-status");
  const volume = panel.querySelector("#ambience-volume");
  const value = panel.querySelector("#ambience-volume-value");
  const volumeKey = "douluo-ambience-volume";
  for (const [group, settings] of Object.entries(videoGroups)) {
    panel.querySelector(`#video-${group}`).append(...settings.map(videoSetting));
  }
  bindRotatedScroll(game, video, "#ambience-volume");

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
  menu.querySelector("#open-settings").addEventListener("click", () => {
    setExpanded(false);
    panel.hidden = false;
    video.scrollTop = 0;
    suspended = [...game.children].filter((child) => child !== panel && !child.inert);
    for (const child of suspended) child.inert = true;
    resetInput();
    close.focus({ preventScroll: true });
  });

  function closeSettings() {
    panel.hidden = true;
    for (const child of suspended) child.inert = false;
    suspended = [];
    toggle.focus({ preventScroll: true });
  }

  close.addEventListener("click", closeSettings);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      if (!panel.hidden) {
        event.preventDefault();
        closeSettings();
      } else if (expanded) {
        event.preventDefault();
        setExpanded(false);
        toggle.focus({ preventScroll: true });
      }
    } else if (event.key === "Tab" && !panel.hidden) {
      const focusable = panel.querySelectorAll("button:not(:disabled), input:checked, input[type=range]");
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
    get open() { return !panel.hidden; },
  };
}
