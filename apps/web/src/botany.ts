import sites from "../../../content/tree-sites.json";
import growthProfile from "../../../content/tree-growth.json";
export const rootShoulder = growthProfile.rootShoulder;

export const treeSpecies = {
  oak: {
    name: "山栎",
    form: "round",
    crown: 0.38,
    trunk: growthProfile.trunk.oak,
    lean: 0.045,
    bark: "#5d4536",
    wood: "#927455",
    leaf: ["#39594b", "#516f53", "#76925d", "#a2ad75", "#cfca94"],
  },
  blossom: {
    name: "绯樱",
    form: "round",
    crown: 0.36,
    trunk: growthProfile.trunk.blossom,
    lean: 0.09,
    bark: "#70534c",
    wood: "#ad8774",
    leaf: ["#946578", "#ae798b", "#d599a1", "#eeb6ad", "#ffdcc2"],
  },
  camphor: {
    name: "青樟",
    form: "round",
    crown: 0.46,
    trunk: growthProfile.trunk.camphor,
    lean: 0.035,
    bark: "#4d5042",
    wood: "#8e8965",
    leaf: ["#294d46", "#406951", "#5f8561", "#91ab72", "#b4c58b"],
  },
  maple: {
    name: "枫香",
    form: "round",
    crown: 0.3,
    trunk: growthProfile.trunk.maple,
    lean: 0.065,
    bark: "#655344",
    wood: "#a18a67",
    leaf: ["#7d4e3d", "#a0633e", "#c9844a", "#dda359", "#eec37e"],
  },
  birch: {
    name: "白桦",
    form: "round",
    crown: 0.23,
    trunk: growthProfile.trunk.birch,
    lean: 0.085,
    bark: "#a8a18a",
    wood: "#ded6ae",
    leaf: ["#65754b", "#869758", "#a6b968", "#c7ca80", "#e1dda3"],
  },
  fir: {
    name: "冷杉",
    form: "spire",
    crown: 0.2,
    trunk: growthProfile.trunk.fir,
    lean: 0.015,
    bark: "#625545",
    wood: "#9a795d",
    leaf: ["#2d4a46", "#395d51", "#4e7661", "#709377", "#92a689"],
  },
  cedar: {
    name: "苍松",
    form: "tier",
    crown: 0.32,
    trunk: growthProfile.trunk.cedar,
    lean: 0.075,
    bark: "#635044",
    wood: "#97775b",
    leaf: ["#334b49", "#456262", "#5b807b", "#72978b", "#abc0a1"],
  },
} as const;
export type TreeId = keyof typeof treeSpecies;
export const treeIds = Object.keys(treeSpecies) as TreeId[];
export type TreeSpecies = (typeof treeSpecies)[TreeId];
export const treeSites = sites as [number, number, number, TreeId, number][][];
export const herbs = {
  sedge: { name: "细叶野草", leaf: "#82985f", tip: "#b1bb79", height: 3.8 },
  fern: { name: "羽叶蕨", leaf: "#517b5b", tip: "#88a975", height: 4.6 },
  daisy: { name: "白瓣野菊", leaf: "#748c5d", tip: "#ffe6b2", height: 3.8 },
  bells: { name: "紫穗花", leaf: "#607e68", tip: "#b296d2", height: 5.3 },
  reed: { name: "水岸香蒲", leaf: "#7e955e", tip: "#a37850", height: 7.6 },
} as const;
export type HerbId = keyof typeof herbs;
export function treeSize(
  baseHeight: number,
  growth: number,
  species: TreeSpecies,
) {
  const age = growth / 100,
    height = baseHeight * age;
  return {
    height,
    radius: height * species.trunk * (1 + (age - 1) * growthProfile.maturity),
    crown: height * species.crown * (1 + (age - 1) * 0.12),
  };
}
