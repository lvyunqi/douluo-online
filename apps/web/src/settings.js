const QUALITY = ["自动", "低", "中", "高"];
const EFFECT = ["自动", "关闭", "开启"];

const videoGroups = {
  preset: [["preset", "画质预设", ["自动", "流畅", "均衡", "高清"]]],
  display: [
    ["resolution", "渲染分辨率", ["自动", "50%", "75%", "100%"]],
    ["antialiasing", "抗锯齿", ["自动", "关闭", "FXAA", "MSAA", "SMAA"]],
    ["sharpening", "画面锐化", ["自动", "关闭", "低", "高"]],
  ],
  world: [
    ["shadows", "阴影质量", QUALITY],
    ["terrain", "地表细节", QUALITY],
    ["vegetation", "植被密度", QUALITY],
    ["distance", "远景距离", QUALITY],
    ["reflection", "水面反射", ["自动", "关闭", "低", "高"]],
    ["refraction", "水面折射", EFFECT],
  ],
  light: [
    ["clouds", "云影", EFFECT],
    ["shafts", "体积光", EFFECT],
    ["bloom", "泛光", EFFECT],
    ["ao", "环境光遮蔽", EFFECT],
  ],
};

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
  for (const [index, option] of options.entries()) {
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.type = "radio";
    input.name = `video-${id}`;
    input.value = option;
    input.checked = index === 0;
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

export function createGameSettings(game, resetInput) {
  const menu = game.querySelector("#game-menu");
  const toggle = menu.querySelector("#game-menu-toggle");
  const actions = menu.querySelector("#game-menu-actions");
  const panel = game.querySelector("#game-settings");
  const video = panel.querySelector("#settings-video");
  const close = panel.querySelector("#close-settings");
  for (const [group, settings] of Object.entries(videoGroups)) {
    panel.querySelector(`#video-${group}`).append(...settings.map(videoSetting));
  }
  scrollInRotatedGame(game, video);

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
      const focusable = panel.querySelectorAll("button:not(:disabled), input:checked");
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
    get open() { return !panel.hidden; },
  };
}
