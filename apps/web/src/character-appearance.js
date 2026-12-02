import { valleyAvatar } from "../../../demo/apps/asset-lab/src/avatar";

export const appearanceSections = {
  face: ["skin", "cheeks", "jaw", "chin", "nose"],
  eyes: ["face", "eyes"],
  hair: ["hair"],
  outfit: ["outfit"],
};

export const appearanceControls = Object.fromEntries(
  Object.values(appearanceSections).flat().map((key) => [
    key, valleyAvatar.controls.find((control) => control.key === key),
  ]),
);

export function characterAppearance(value) {
  if (!value || typeof value !== "object") return null;
  const settings = {};
  for (const [key, control] of Object.entries(appearanceControls)) {
    const entry = value[key];
    const valid = control.type === "select"
      ? typeof entry === "string" && Object.hasOwn(control.options, entry)
      : Number.isFinite(entry) && entry >= control.min && entry <= control.max;
    if (valid) settings[key] = entry;
  }
  return Object.keys(settings).length > 0 ? settings : null;
}
