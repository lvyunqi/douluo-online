import { createWolfTrainingPresentation } from "../../../../apps/web/src/world/soul-beasts/wolf-training-view.js";
import { WOLF_SKILLS, wolfTrialSample } from "../../../../apps/web/src/world/soul-beasts/wolf-training-skills.js";
import { choice, toggle, type Exhibit } from "./contracts";
import type { DouluoShared } from "./douluo-catalog";

const skills = Object.fromEntries(WOLF_SKILLS.flatMap((skill, id) => skill ? [[id, skill.label]] : []));
export const wolfTrainingId = "shrek-wolf-trial";

export const wolfTrainingExhibit: Exhibit<DouluoShared> = {
  id: wolfTrainingId,
  name: "史莱克演武 · 疾风狼",
  category: "生物",
  description: "逐招检查正式演武的预警范围、命中时点、动作与风效。",
  tags: ["疾风狼", "魂技", "演武"],
  height: 8, width: 20, viewWidth: 22, viewElevation: 11, liveControls: true,
  controls: [choice("skill", "魂技", "5", skills), toggle("loop", "循环回放", true)],
  mount({ scene, scope, beforeDraw }, x, z) {
    const map = { ORIGIN_X: x - 5, ORIGIN_Z: z, combatGround: () => 0 };
    let preview: ReturnType<typeof createWolfTrainingPresentation> | undefined;
    let skill = 5, loop = true, previousAge = Infinity;
    let duration = wolfTrialSample(skill, 0).wolf.action!.duration;
    const mobile = matchMedia("(pointer: coarse)").matches;
    const clear = () => {
      preview?.dispose();
      preview = undefined;
      previousAge = Infinity;
    };
    scope.defer(clear);
    beforeDraw((camera) => preview?.draw(camera));
    return {
      select() { preview ??= createWolfTrainingPresentation(scene, { mobile }); },
      deselect: clear,
      apply(values) {
        if (skill !== Number(values.skill)) previousAge = Infinity;
        skill = Number(values.skill);
        duration = wolfTrialSample(skill, 0).wolf.action!.duration;
        loop = !!values.loop;
      },
      sample(frame) {
        if (!preview) return;
        const now = frame.seconds * 1000;
        const elapsed = loop ? now % (duration + 550) : now;
        const state = wolfTrialSample(skill, elapsed);
        preview.update({ state, map, now, receivedAt: now,
          playerPosition: undefined, reset: frame.reset || elapsed < previousAge });
        previousAge = elapsed;
      },
      inspect: () => ({ allocated: !!preview, ...preview?.inspect() }),
    };
  },
};
