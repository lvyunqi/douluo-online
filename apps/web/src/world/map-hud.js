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
