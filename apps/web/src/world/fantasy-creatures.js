import { makeEarwing } from "./fantasy/earwing.js";
import { makeCloudRay, makeMoonJelly } from "./fantasy/other-creatures.js";
import { createSplatCreature } from "./fantasy/splat-creature.js";
import { splatShapes } from "./fantasy/splat-shapes.js";

export const FANTASY_CREATURES = {
  earwing: { name: "翔耳松鼠", description: "长耳像翅膀一样拍动，蓬尾随飞行动作摆动。" },
  "moon-jelly": { name: "月铃水母", description: "钟形伞盖在空中收缩舒张，尾下悬着流动的触丝。" },
  "cloud-ray": { name: "云鳐", description: "两侧宽翼起伏，把细长的尾巴拖在风里。" },
};

const builders = { earwing: makeEarwing, "moon-jelly": makeMoonJelly, "cloud-ray": makeCloudRay };

export function createFantasyCreature(kind, scope, { density = 1 } = {}) {
  return createSplatCreature(`fantasy-${kind}`, builders[kind](splatShapes(density)), scope);
}
