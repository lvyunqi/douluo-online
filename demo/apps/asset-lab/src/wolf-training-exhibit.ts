import { createWolfTrainingPresentation } from "../../../../apps/web/src/world/soul-beasts/wolf-training-view.js";
import { WOLF_MOTIONS, WOLF_MOTION_LABELS, WOLF_SKILLS, wolfTrialSample } from "../../../../apps/web/src/world/soul-beasts/wolf-training-skills.js";
import { choice, toggle, type Exhibit } from "./contracts";
import type { DouluoShared } from "./douluo-catalog";

const skills = Object.fromEntries(WOLF_SKILLS.flatMap((skill, id) => skill ? [[id, skill.label]] : []));
const directions = Object.fromEntries([0, 45, 90, 135, 180, 225, 270, 315].map((angle) => [String(angle), `${angle}°`]));
export const wolfTrainingId = "shrek-wolf-trial";

export const wolfTrainingExhibit: Exhibit<DouluoShared> = {
  id: wolfTrainingId,
  name: "史莱克演武 · 疾风狼",
  category: "生物",
  description: "逐招检查正式演武的预警范围、命中时点、动作与风效。",
  tags: ["疾风狼", "魂技", "演武"],
  height: 8, width: 20, viewWidth: 22, viewElevation: 11, liveControls: true,
  controls: [
    choice("skill", "魂技", "5", skills),
    choice("direction", "风刃方向", "270", directions),
    choice("motion", "辅助动作", "auto", {
      auto: "随魂技建议",
      ...Object.fromEntries(Object.entries(WOLF_MOTION_LABELS)),
    }),
    toggle("loop", "循环回放", true),
  ],
  mount({ scene, scope, beforeDraw }, x, z) {
    const map = { ORIGIN_X: x - 5, ORIGIN_Z: z, combatGround: () => 0 };
    let preview: ReturnType<typeof createWolfTrainingPresentation> | undefined;
    let skill = 5, direction = 270, motion = "auto", loop = true, previousAge = Infinity;
    let lastState: ReturnType<typeof wolfTrialSample> | undefined;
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
        if (skill !== Number(values.skill) || direction !== Number(values.direction) ||
            motion !== String(values.motion)) previousAge = Infinity;
        skill = Number(values.skill);
        direction = Number(values.direction);
        motion = String(values.motion);
        duration = wolfTrialSample(skill, 0).wolf.action!.duration;
        loop = !!values.loop;
      },
      sample(frame) {
        if (!preview) return;
        const now = frame.seconds * 1000;
        const elapsed = loop ? now % (duration + 550) : now;
        const motionCode = motion === "auto" ? 0 : WOLF_MOTIONS.indexOf(motion);
        const state = wolfTrialSample(skill, elapsed, 0, 0, motionCode, direction);
        lastState = state;
        preview.update({ state, map, now, receivedAt: now,
          playerPosition: undefined, reset: frame.reset || elapsed < previousAge });
        previousAge = elapsed;
      },
      inspect: () => ({
        allocated: !!preview,
        instance: lastState?.wolf.attributes,
        shot: lastState?.wolf.action && {
          id: lastState.wolf.action.skill,
          motion: lastState.wolf.action.motion,
          directionDegrees: lastState.wolf.action.headingDegrees,
          rangeMeters: Math.hypot(lastState.wolf.action.toX - lastState.wolf.action.x,
            lastState.wolf.action.toZ - lastState.wolf.action.z) / 100,
        },
        ...preview?.inspect(),
      }),
    };
  },
};
