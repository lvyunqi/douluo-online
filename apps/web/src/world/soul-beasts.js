import { createSplatCreature } from "./fantasy/splat-creature.js";
import { splatShapes } from "./fantasy/splat-shapes.js";
import { makeManFacedSpider } from "./soul-beasts/man-faced-spider.js";
import { makePhoenixTailSerpent } from "./soul-beasts/phoenix-tail-serpent.js";
import { makeTitanGiantApe } from "./soul-beasts/titan-giant-ape.js";
import { makeAzureBullPython } from "./soul-beasts/azure-bull-python.js";
import { makeMandalaSnake } from "./soul-beasts/mandala-snake.js";
import { makeSoftBonedRabbit } from "./soul-beasts/soft-boned-rabbit.js";
import { makeDarkDevilgodTiger } from "./soul-beasts/dark-devilgod-tiger.js";
import { makeDarkgoldTerrorclawBear } from "./soul-beasts/darkgold-terrorclaw-bear.js";
import { makeCryptDemonSpider } from "./soul-beasts/crypt-demon-spider.js";
import { makeEarthKingScorpion } from "./soul-beasts/earth-king-scorpion.js";
import { makePinkEmpressScorpion } from "./soul-beasts/pink-empress-scorpion.js";
import { makeIceJadeEmperorScorpion } from "./soul-beasts/ice-jade-emperor-scorpion.js";
import { makeSkydreamIceworm } from "./soul-beasts/skydream-iceworm.js";
import { makeGaleWolf } from "./soul-beasts/gale-wolf.js";
import { createGaleWolfRig } from "./soul-beasts/gale-wolf-rig.js";
import { createGaleWolfSkills } from "./soul-beasts/gale-wolf-skills.js";
import { createGaleWolfWind } from "./soul-beasts/gale-wolf-wind.js";

export const SOUL_BEASTS = {
  "gale-wolf": {
    name: "疾风狼", description: "青色风息沿银灰鬃毛向后流动，压低的头颈、露出的獠牙和绷紧的四肢保持猎食警戒。",
  },
  "man-faced-spider": {
    name: "人面魔蛛", description: "黑紫甲壳、八条分节长腿，腹下的白纹像一张人脸。转到背面可看清腹纹。",
  },
  "phoenix-tail-serpent": {
    name: "凤尾鸡冠蛇", description: "蛇头顶着鲜红肉冠，身后拖着扇面凤尾，两侧的淡红肉翼会随抬身摆动。",
  },
  "titan-giant-ape": {
    name: "泰坦巨猿", description: "黄晶色双眼藏在低眉骨下，粗长前臂和宽厚胸背撑起四足站姿。",
  },
  "azure-bull-python": {
    name: "天青牛蟒", description: "龙头结合宽厚牛鼻，后掠双角和青色魂纹衬出凶相，粗壮蟒身盘绕巡视。",
  },
  "mandala-snake": {
    name: "曼陀罗蛇", description: "细密墨绿鳞片泛着淡黄光泽，三角蛇头有红宝石般的眼睛，低伏蛇身轻摆。",
  },
  "soft-boned-rabbit": {
    name: "柔骨兔", description: "晶莹白毛、长耳和厚实后足，蹲伏时轻轻呼吸、转头并抖动双耳。",
  },
  "dark-devilgod-tiger": {
    name: "暗魔邪神虎", description: "黑虎血瞳、额上王纹，肩背展开黑翼，骨节长尾高高翘起邪神钩。",
  },
  "darkgold-terrorclaw-bear": {
    name: "暗金恐爪熊", description: "黑色厚毛泛着暗金光泽，巨大的前掌垂下五道长爪，宽肩随呼吸起伏。",
  },
  "crypt-demon-spider": {
    name: "地穴魔蛛", description: "灰色瘦长身躯贴近地面，最前方的一对粗壮利肢用于掘土，八足保持警戒。",
  },
  "earth-king-scorpion": {
    name: "大地之王", description: "雪白重甲和巨钳贴地展开，九节尾骨竖起火红毒钩，待机时尾钩轻摆。",
  },
  "pink-empress-scorpion": {
    name: "粉红娘娘", description: "半透明粉色蝎体覆着细鳞，六只暗红小眼藏在前甲下，周围漂浮淡粉毒雾。",
  },
  "ice-jade-emperor-scorpion": {
    name: "冰碧帝皇蝎", description: "六足撑起钻石般的冰甲，黄钻双眼和银白钳尖映着寒光，五节翡翠长尾高悬。",
  },
  "skydream-iceworm": {
    name: "天梦冰蚕", description: "白玉般的饱满蚕身带有十道金纹，宽圆头部嵌着小金眼，体节缓慢蠕动。",
  },
};

const builders = {
  "man-faced-spider": makeManFacedSpider,
  "phoenix-tail-serpent": makePhoenixTailSerpent,
  "titan-giant-ape": makeTitanGiantApe,
  "azure-bull-python": makeAzureBullPython,
  "mandala-snake": makeMandalaSnake,
  "soft-boned-rabbit": makeSoftBonedRabbit,
  "dark-devilgod-tiger": makeDarkDevilgodTiger,
  "darkgold-terrorclaw-bear": makeDarkgoldTerrorclawBear,
  "crypt-demon-spider": makeCryptDemonSpider,
  "earth-king-scorpion": makeEarthKingScorpion,
  "pink-empress-scorpion": makePinkEmpressScorpion,
  "ice-jade-emperor-scorpion": makeIceJadeEmperorScorpion,
  "skydream-iceworm": makeSkydreamIceworm,
};

export function createSoulBeast(kind, scope, { density = 1 } = {}) {
  if (kind !== "gale-wolf") {
    return createSplatCreature(`soul-beast-${kind}`, builders[kind](splatShapes(density)), scope);
  }
  const actor = createGaleWolfRig(makeGaleWolf(splatShapes(density)), scope);
  const wind = createGaleWolfWind(scope, { density });
  actor.windAnchor.add(wind.object);
  const skills = createGaleWolfSkills(actor, scope, { density });
  let defaultMotion = "walk", defaultLoop = false;
  return {
    ...actor,
    get count() { return actor.count + wind.count + skills.count; },
    setMotion(motion, options) {
      actor.setMotion(motion, options);
      skills.setSkill("none");
      defaultMotion = motion;
      defaultLoop = !!options?.loop;
    },
    setSoulSkill(kind = "none", options) {
      skills.setSkill(kind, options);
      if (kind === "none") actor.setMotion(defaultMotion, { loop: defaultLoop });
    },
    configureSoulSkill: skills.configure,
    inspect() { return { ...actor.inspect(), soulSkill: skills.inspect() }; },
    pose(seconds, moving = true) {
      const motion = skills.pose(seconds, moving);
      wind.pose(seconds, motion !== "rest");
    },
    draw(camera, seconds) {
      actor.draw(camera, seconds);
      wind.draw(camera);
      skills.draw(camera);
    },
  };
}
