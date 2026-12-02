import { syncSoulRingAction } from "./touch-actions.js";

export function createFlightHud(root, wheel, stick, notice) {
  const altitude = root.querySelector("#flight-altitude");
  const phase = root.querySelector("#flight-phase");
  const button = wheel.querySelector("#player-action");
  let previousMode = "", lastHeight = -1, lastPhase = "", nextSample = 0;
  let noticeTimer;
  return {
    notice(message) {
      clearTimeout(noticeTimer);
      notice.textContent = message;
      notice.hidden = false;
      noticeTimer = setTimeout(() => { notice.hidden = true; }, 2400);
    },
    update(now, pose, clearance, landable, boost) {
      const mode = pose.mode === 2 ? "landing" : landable ? "land" : pose.mode ? "flight" : "";
      if (mode !== previousMode) {
        previousMode = mode;
        root.hidden = !mode;
        if (mode) {
          wheel.dataset.airborne = mode;
          button.removeAttribute("aria-pressed");
          button.setAttribute("aria-label", mode === "land" ? "降落" : mode === "landing" ? "正在降落" : "飞行升降");
          button.setAttribute("aria-description", "向上拖动爬升，向下拖动下降。");
          button.setAttribute("aria-keyshortcuts", "Space Enter");
        } else {
          wheel.removeAttribute("data-airborne");
          const action = wheel.dataset.action;
          const flight = action === "flight";
          button.setAttribute("aria-label", flight ? "起飞" : action === "soul-rings" ? "魂环" : "跳跃");
          if (action === "soul-rings") syncSoulRingAction(wheel);
          else button.setAttribute("aria-description", flight
            ? "点按起飞，向上滑切回跳跃。"
            : "上滑切换魂环，下滑切换飞行。");
          const locked = flight && wheel.hasAttribute("data-flight-locked");
          button.setAttribute("aria-keyshortcuts", flight
            ? locked ? "Space Enter ArrowRight" : "Space Enter ArrowDown ArrowLeft"
            : action === "soul-rings" ? "Space Enter ArrowUp" : "Space Enter ArrowUp ArrowDown");
          if (flight) button.setAttribute("aria-pressed", String(locked));
          else if (action !== "soul-rings") button.removeAttribute("aria-pressed");
        }
        nextSample = 0;
      }
      if (stick.classList.contains("flight-boost") !== boost) stick.classList.toggle("flight-boost", boost);
      if (!mode || now < nextSample) return;
      nextSample = now + 100;
      const height = Math.max(0, Math.round(clearance));
      if (height !== lastHeight) altitude.textContent = lastHeight = height;
      const label = mode === "landing" ? "降落中" : mode === "land" ? "可降落"
        : pose.gust > .38 ? "加速" : pose.speed < 1 ? "悬停" : "";
      if (label !== lastPhase) phase.textContent = lastPhase = label;
    },
  };
}
