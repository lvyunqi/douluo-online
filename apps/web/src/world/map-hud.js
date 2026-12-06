import { setText } from "../reference/majo-world/ui/dom.js";
import { iconSvg } from "../reference/majo-world/ui/icons.js";
import { createLocalMinimap } from "./local-minimap.js";

const cloud = '<path d="M6.4 16.5a4.2 4.2 0 0 1-.6-8.4A5.3 5.3 0 0 1 16 7.6a4.5 4.5 0 0 1 .7 8.9Z"/>';
const outline = (body) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const weather = {
  pending: ["天气同步中", outline(cloud)],
  clear: ["晴朗", iconSvg("sun")],
  night: ["晴夜", iconSvg("moon")],
  cloudy: ["多云", outline(cloud)],
  overcast: ["阴天", outline(cloud + '<path d="M7.5 20h9"/>')],
  showers: ["阵雨", outline(cloud + '<path d="m9 19-1 2m5-2-1 2m5-2-1 2"/>')],
  snow: ["降雪", outline(cloud + '<path d="M8 20h.1m4 1h.1m4-1h.1"/>')],
  mist: ["薄雾", outline('<path d="M4 8h12m-8 4h12M4 16h12m-7 4h9"/>')],
  dust: ["扬沙", outline('<path d="M3 9h13c4 0 4-5 1-5m-9 9h12M3 17h12c4 0 4 4 1 4"/>')],
};

export function createMapHud(root, navigation) {
  const get = (id) => document.getElementById(id);
  const title = navigation.querySelector(".tt");
  const subtitle = navigation.querySelector(".ob");
  const weatherIcon = root.querySelector(".weather-icon");
  const weatherLabel = get("weather-label");
  const weatherTemperature = get("weather-temperature");
  const timeLabel = get("world-time");
  const fpsValue = get("fps-value"), rttValue = get("rtt-value"), speedValue = get("speed-value");
  const softwareValue = get("software-value");
  const metrics = get("metrics");
  const minimap = createLocalMinimap(get("local-minimap"));
  let condition, displayedMinute;
  return {
    terrain: minimap.setTerrain,
    position: minimap.update,
    place(name, detail) {
      setText(title, name);
      setText(subtitle, detail);
    },
    weather(next, temperature) {
      if (next !== condition) {
        condition = next;
        const [label, symbol] = weather[next];
        weatherIcon.innerHTML = symbol;
        setText(weatherLabel, label);
      }
      setText(weatherTemperature, Number.isFinite(temperature) ? `${Math.round(temperature)}°C` : "—");
    },
    time(minute) {
      if (minute === displayedMinute) return;
      displayedMinute = minute;
      const hh = String(Math.floor(minute / 60)).padStart(2, "0");
      const mm = String(minute % 60).padStart(2, "0");
      timeLabel.dateTime = timeLabel.textContent = `${hh}:${mm}`;
    },
    speed(metresPerSecond) {
      setText(speedValue, metresPerSecond.toFixed(1));
    },
    metrics({ fps, rtt, online, software }) {
      setText(fpsValue, String(fps));
      setText(rttValue, rtt ? String(rtt) : "—");
      metrics.dataset.state = online ? "online" : "waiting";
      softwareValue.hidden = !software;
      setText(softwareValue, software || "");
    },
  };
}

export function createGameAtlas(game, onToggle, onTravel, getPlayer) {
  const panel = game.querySelector("#game-atlas");
  const link = game.querySelector("#planet-link");
  const back = panel.querySelector("#close-atlas");
  let frame;
  let traveling = false;

  function close() {
    if (!frame || traveling) return;
    frame.remove();
    frame = undefined;
    panel.hidden = true;
    for (const child of game.children) if (child !== panel) child.inert = false;
    link.setAttribute("aria-expanded", "false");
    onToggle();
    link.focus({ preventScroll: true });
  }

  function escape(event) {
    if (frame && event.key === "Escape") {
      event.preventDefault();
      close();
    }
  }

  link.addEventListener("click", (event) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    if (frame) return;
    const url = new URL(link.href);
    url.searchParams.set("embedded", "1");
    frame = document.createElement("iframe");
    frame.title = "斗罗星";
    frame.atlasPlayer = getPlayer();
    frame.src = url.href;
    frame.addEventListener("load", ({ currentTarget }) => {
      currentTarget.contentDocument?.addEventListener("keydown", escape);
    });
    panel.append(frame);
    panel.hidden = false;
    for (const child of game.children) if (child !== panel) child.inert = true;
    link.setAttribute("aria-expanded", "true");
    onToggle();
    back.focus({ preventScroll: true });
  });
  back.addEventListener("click", close);
  document.addEventListener("keydown", escape);
  window.addEventListener("message", async ({ data, origin, source }) => {
    if (!frame || traveling || origin !== location.origin || source !== frame.contentWindow ||
      data?.type !== "atlas-travel" || typeof data.destination !== "string") return;
    traveling = back.disabled = true;
    try {
      await onTravel(data.destination);
    } catch (error) {
      source.postMessage({ type: "atlas-travel-failed", message: error?.message }, origin);
      return;
    } finally {
      traveling = back.disabled = false;
    }
    close();
  });
  return { get open() { return Boolean(frame); } };
}
