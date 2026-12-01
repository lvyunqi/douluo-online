const quality = [["auto", "自动"], ["low", "低"], ["medium", "中"], ["high", "高"]];
const effect = [["auto", "自动"], ["off", "关闭"], ["on", "开启"]];

// This order and the option indices are shared with east-gate's video.rs.
export const videoGroups = {
  preset: [["preset", "画质预设", [["auto", "自动"], ["low", "流畅"], ["balanced", "均衡"], ["high", "高清"]]]],
  display: [
    ["resolution", "渲染分辨率", [["auto", "自动"], ["50", "50%"], ["75", "75%"], ["100", "100%"]]],
    ["antialiasing", "抗锯齿", [["auto", "自动"], ["off", "关闭"], ["fxaa", "FXAA"], ["msaa", "MSAA"], ["smaa", "SMAA"]]],
    ["sharpening", "画面锐化", [["auto", "自动"], ["off", "关闭"], ["low", "低"], ["high", "高"]]],
  ],
  world: [
    ["shadows", "阴影质量", quality],
    ["terrain", "地表细节", quality],
    ["vegetation", "植被密度", quality],
    ["distance", "远景距离", quality],
    ["reflection", "水面反射", [["auto", "自动"], ["off", "关闭"], ["low", "低"], ["high", "高"]]],
    ["refraction", "水面折射", effect],
  ],
  light: [
    ["clouds", "云影", effect],
    ["shafts", "体积光", effect],
    ["bloom", "泛光", effect],
    ["ao", "环境光遮蔽", effect],
  ],
};

const fields = Object.values(videoGroups).flat();
export const videoSettingsCount = fields.length;
export const defaultVideoSettings = Object.freeze(Object.fromEntries(fields.map(([id]) => [id, "auto"])));

export function encodeVideoSettings(settings) {
  return Uint8Array.from(fields, ([id, , choices]) => Math.max(0, choices.findIndex(([value]) => value === settings[id])));
}

export function decodeVideoSettings(bytes) {
  if (bytes.length !== videoSettingsCount) return null;
  const settings = {};
  for (const [index, [id, , choices]] of fields.entries()) {
    const choice = choices[bytes[index]];
    if (!choice) return null;
    settings[id] = choice[0];
  }
  return settings;
}
