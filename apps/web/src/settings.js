import { defaultVideoSettings, videoGroups } from "./video-settings.js";

const motionKey = "douluo.east-gate.motion.v1";
const motionSetting = ["set", "动作来源", [["elaina", "伊蕾娜"], ["valley", "原版"]]];

function storedMotion() {
  try {
    if (localStorage.getItem(motionKey) === "valley") return "valley";
  } catch {
    /* storage can be disabled */
  }
  return "elaina";
}

function cacheMotion(motionSet) {
  try {
    localStorage.setItem(motionKey, motionSet);
    return true;
  } catch {
    return false;
  }
}

function settingRow(group, [id, title, options], selected) {
  const row = document.createElement("div");
  row.className = "settings-row";
  const name = document.createElement("span");
  name.className = "settings-label";
  name.id = `${group}-${id}-label`;
  name.textContent = title;
  const choices = document.createElement("div");
  choices.className = "settings-choices";
  choices.setAttribute("role", "radiogroup");
  choices.setAttribute("aria-labelledby", name.id);
  for (const [value, option] of options) {
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.type = "radio";
    input.name = `${group}-${id}`;
    input.value = value;
    input.checked = value === selected;
    const text = document.createElement("span");
    text.textContent = option;
    label.append(input, text);
    choices.append(label);
  }
  row.append(name, choices);
  return row;
}

function scrollInRotatedGame(game, video) {
  let gesture;
  video.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary || event.pointerType !== "touch" || !game.classList.contains("landscape-fallback")) return;
    gesture = { id: event.pointerId, x: event.clientX, top: video.scrollTop, dragging: false };
  });
  video.addEventListener("pointermove", (event) => {
    if (gesture?.id !== event.pointerId) return;
    // The 90° rotation maps a swipe toward the top of the panel to screen-right.
    const delta = event.clientX - gesture.x;
    if (!gesture.dragging) {
      if (Math.abs(delta) < 6) return;
      gesture.dragging = true;
      video.setPointerCapture(event.pointerId);
    }
    video.scrollTop = gesture.top + delta;
  });
  const end = (event) => { if (gesture?.id === event.pointerId) gesture = undefined; };
  video.addEventListener("pointerup", end);
  video.addEventListener("pointercancel", end);
}

export function createGameSettings(game, resetInput, onVideoChange, onMotionChange) {
  const menu = game.querySelector("#game-menu");
  const toggle = menu.querySelector("#game-menu-toggle");
  const actions = menu.querySelector("#game-menu-actions");
  const panel = game.querySelector("#game-settings");
  const video = panel.querySelector("#settings-video");
  const character = panel.querySelector("#settings-character");
  const tabs = [...panel.querySelectorAll('[role="tab"]')];
  const pages = [video, character];
  const close = panel.querySelector("#close-settings");
  const status = panel.querySelector("#settings-save-status");
  let videoStatus = status.textContent;
  let motionStatus = "";
  let activeTab = 0;
  function updateStatus() {
    status.textContent = activeTab === 0 ? videoStatus : motionStatus;
    status.hidden = !status.textContent;
  }
  function selectTab(index) {
    activeTab = index;
    for (const [i, tab] of tabs.entries()) {
      tab.setAttribute("aria-selected", String(i === index));
      tab.tabIndex = i === index ? 0 : -1;
      pages[i].hidden = i !== index;
    }
    updateStatus();
  }
  for (const [index, tab] of tabs.entries()) {
    tab.addEventListener("click", () => selectTab(index));
    tab.addEventListener("keydown", (event) => {
      const next = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 :
        ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key) ? (index + 1) % tabs.length : -1;
      if (next === -1) return;
      event.preventDefault();
      selectTab(next);
      tabs[next].focus();
    });
  }
  for (const [group, settings] of Object.entries(videoGroups)) {
    panel.querySelector(`#video-${group}`).append(...settings.map((setting) => settingRow("video", setting, "auto")));
  }
  scrollInRotatedGame(game, video);

  let motionSet = storedMotion();
  character.append(settingRow("motion", motionSetting, motionSet));
  character.addEventListener("change", ({ target }) => {
    if (!target.matches('input[name="motion-set"]:checked')) return;
    motionSet = target.value;
    motionStatus = cacheMotion(motionSet) ? "" : "此浏览器无法保存动作设置。";
    updateStatus();
    onMotionChange?.(motionSet);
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
      const focusable = panel.querySelectorAll('button:not(:disabled):not([tabindex="-1"]), [role="tabpanel"]:not([hidden]) input:checked');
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
      for (const input of video.querySelectorAll("input")) {
        input.checked = selected[input.name.slice("video-".length)] === input.value;
      }
    },
    setSaveStatus(message) {
      videoStatus = message;
      updateStatus();
    },
    setMotionSet(value) {
      motionSet = value;
      cacheMotion(value);
      for (const input of character.querySelectorAll("input")) input.checked = input.value === value;
    },
    setMotionSaveStatus(message) {
      motionStatus = message;
      updateStatus();
    },
    get motionSet() { return motionSet; },
    get open() { return !panel.hidden; },
  };
}
