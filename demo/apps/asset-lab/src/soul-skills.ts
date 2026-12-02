import { SceneSlot } from "@worldforge/web";
import { Group, Object3D } from "three";
import { createSoulSkillEffect, SOUL_SKILL_EFFECTS } from "../../../../apps/web/src/world/effects/soul-skills.js";
import { choice, range, toggle, type Exhibit } from "./contracts";
import type { DouluoShared } from "./douluo-catalog";

export const soulSkillId = "fx-soul-skills";
export const soulSkillChoices = Object.fromEntries(Object.entries(SOUL_SKILL_EFFECTS).map(([key, skill]) => [key, skill.label]));
type Skill = keyof typeof SOUL_SKILL_EFFECTS;

export const soulSkillExhibit: Exhibit<DouluoShared> = {
  id: soulSkillId,
  name: "通用魂技 · 风属性",
  category: "特效",
  description: "切换魂技后可暂停并输入秒数，查看蓄力、释放和消散。",
  tags: ["魂技", "风属性", "高斯泼溅", "粒子"],
  height: 24, width: 44, viewWidth: 57, viewElevation: 15, liveControls: true,
  controls: [
    choice("skill", "魂技", "wind-blade", soulSkillChoices),
    range("intensity", "魂技亮度", 1, 0, 2.5, 0.05),
    { key: "color", label: "魂技颜色", type: "color", value: "#55dce1" },
    range("scale", "魂技大小", 1, 0.5, 1.5, 0.05),
    toggle("loop", "循环魂技", true),
    { key: "seed", label: "粒子种子", type: "number", value: 731, min: 0, max: 0xffffffff },
  ],
  mount({ scope, scene, beforeDraw }, x, z) {
    const slot = new SceneSlot<string>();
    const contactAnchor = new Object3D();
    contactAnchor.visible = false;
    let effect: ReturnType<typeof createSoulSkillEffect> | undefined;
    let selected = false, seconds = 0, loop = true, seed = 731, skill: Skill = "wind-blade";
    let style = { color: "#55dce1", intensity: 1, scale: 1 };
    const preview = new Group();
    preview.position.set(x, 0, z + 9);
    preview.rotation.y = 0.70;
    preview.scale.setScalar(8.5);
    scope.defer(() => {
      try { slot.clear(); }
      finally { preview.removeFromParent(); }
    });
    beforeDraw((camera) => effect?.draw(camera));

    function sampleEffect() {
      if (!effect) return;
      const { duration } = SOUL_SKILL_EFFECTS[skill];
      effect.pose(loop && seconds >= 0 ? seconds % duration : seconds);
    }

    function mountEffect() {
      slot.enter(`${skill}:${seed}`, (effectScope) => {
        const density = matchMedia("(pointer: coarse)").matches ? 0.72 : 1;
        const next = createSoulSkillEffect(effectScope, { kind: skill, density, seed, color: style.color });
        preview.add(next.object);
        effectScope.defer(() => {
          next.object.removeFromParent();
          effect = undefined;
        });
        effect = next;
      });
      effect?.configure(style);
    }

    return {
      contactAnchor,
      select() {
        mountEffect();
        selected = true;
        scene.add(preview);
        sampleEffect();
      },
      deselect() {
        selected = false;
        slot.clear();
        preview.removeFromParent();
      },
      apply(values) {
        skill = String(values.skill) as Skill;
        seed = Number(values.seed);
        loop = !!values.loop;
        style = { color: String(values.color), intensity: Number(values.intensity), scale: Number(values.scale) };
        if (selected) mountEffect();
      },
      sample(frame) {
        seconds = frame.seconds;
        sampleEffect();
      },
      inspect: () => ({ seconds, loop, allocated: !!effect, splats: effect?.count ?? 0, ...effect?.inspect() }),
    };
  },
};
