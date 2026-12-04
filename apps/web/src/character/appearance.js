import { mblabSections } from "../../../../demo/apps/asset-lab/src/mblab-shape-controls";

export const appearanceSections = mblabSections.female;
export const skinTones = {
  porcelain: { name: "浅瓷", color: "#f0c6b4" },
  peach: { name: "暖杏", color: "#e4b29d" },
  honey: { name: "蜜糖", color: "#c58b6a" },
  bronze: { name: "暖棕", color: "#a3694e" },
  umber: { name: "深棕", color: "#794a3b" },
};
export const footwear = {
  none: { name: "赤脚" },
  o6106: { name: "米白", upper: "#daccb7", sole: "#372f2b" },
  "o6106-black": { name: "墨黑", upper: "#25272b", sole: "#333035" },
  "o6106-brown": { name: "栗棕", upper: "#81553d", sole: "#43322a" },
  "o6106-wine": { name: "酒红", upper: "#783443", sole: "#362b30" },
  "o6106-blue": { name: "雾蓝", upper: "#536d80", sole: "#343b44" },
};

const controls = appearanceSections.flatMap(({ controls }) => controls);
const storageKey = id => `douluo.east-gate.appearance.v1.${id}`;
export const uniformId = "o7218";
export const defaultAppearance = Object.freeze({ skin: "peach", shoes: "o6106", shape: Object.freeze({}) });

export function normalizeAppearance(value) {
  const shape = {};
  for (const { key, min, max } of controls) {
    const amount = value?.shape?.[key];
    if (Number.isFinite(amount) && amount !== 0) shape[key] = Math.max(min, Math.min(max, amount));
  }
  return {
    skin: typeof value?.skin === "string" && Object.hasOwn(skinTones, value.skin) ? value.skin : defaultAppearance.skin,
    shoes: typeof value?.shoes === "string" && Object.hasOwn(footwear, value.shoes) ? value.shoes : defaultAppearance.shoes,
    shape,
  };
}

export function readAppearance(id) {
  try { return normalizeAppearance(JSON.parse(localStorage.getItem(storageKey(id)))); }
  catch { return normalizeAppearance(); }
}

export function saveAppearance(value, id) {
  localStorage.setItem(storageKey(id), JSON.stringify(normalizeAppearance(value)));
}
