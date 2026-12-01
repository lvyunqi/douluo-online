import { registerLocale } from "../reference/majo-world/core/i18n.js";
import { createCompass } from "../reference/majo-world/ui/compass.js";
import { UI, el, setText } from "../reference/majo-world/ui/dom.js";
import { icon } from "../reference/majo-world/ui/icons.js";
import { applyScale, installStyle } from "../reference/majo-world/ui/style.js";

const headingFont = '"Douluo WenKai", "Songti SC", "STKaiti", "SimSun", serif';
registerLocale("zh-CN", "core", {
  title: "斗罗大陆",
  meta: { fontTitle: headingFont, fontDisplay: headingFont, fontBody: headingFont, fontSign: headingFont },
});
registerLocale("zh-CN", "ui", { compass: { n: "北", e: "东", s: "南", w: "西" } });

export function createMapHud(root, touch) {
  const compass = createCompass(root);
  icon("map", "", document.getElementById("planet-link"));
  el("div", "base", document.getElementById("stick"));
  el("i", "knob", document.getElementById("stick"));
  const card = el("header", "hud-tr", root);
  const paper = el("div", "hud-tracker on", card);
  const title = el("div", "tt", paper);
  const subtitle = el("div", "ob", paper);
  UI.touch = touch;
  installStyle(document.getElementById("game"));
  return {
    heading(yaw) { compass.updateCompass(((yaw * -180 / Math.PI % 360) + 360) % 360); },
    place(name, detail) {
      setText(title, name);
      setText(subtitle, detail);
    },
    resize() { applyScale(document.getElementById("game")); },
  };
}

export function createGameAtlas(game, onToggle, onTravel) {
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
    frame.title = "斗罗星舆图";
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
