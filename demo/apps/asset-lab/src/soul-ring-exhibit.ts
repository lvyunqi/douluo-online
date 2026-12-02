import { Scene } from "three";
import { SoulRingCeremony } from "../../../../apps/web/src/world/soul-ring-ceremony.js";
import { valleyAvatar } from "./avatar";
import { defaults, toggle, type Control, type Exhibit, type Values } from "./contracts";
import type { DouluoShared } from "./douluo-catalog";

export const soulRingId = "soul-ring-ceremony";

export { createSoulRingSeed, createSoulRingSeeds } from "../../../../apps/web/src/world/soul-ring-ceremony.js";

export const soulRingSeedFields = [42, 9318, 64502, 117, 2089, 7812, 130421, 5529, 993201].map(
  (value, index) => ({ key: `seed${index + 1}`, label: `第${index + 1}环`, type: "number", value, min: 0, max: 0xffffffff } as const),
) satisfies readonly Control[];

export function readSoulRingSeeds(values: Values) {
  return soulRingSeedFields.map(({ key }) => Number(values[key]));
}

export const soulRingExhibit: Exhibit<DouluoShared> = {
  id: soulRingId,
  name: "九环试演",
  category: "特效",
  description: "逐枚编辑或随机换纹样。暂停后输入秒数，可对照同一帧的组合。",
  tags: ["魂环", "数学线纹", "辉光", "角色"],
  height: 17, width: 40, viewElevation: 31, liveControls: true,
  controls: [...soulRingSeedFields, toggle("showRings", "显示魂环", true)],
  mount(context, x, z) {
    let avatar: ReturnType<typeof valleyAvatar.mount>;
    let seeds = readSoulRingSeeds(defaults(soulRingSeedFields));
    let showing = true;
    let ceremony: SoulRingCeremony | undefined;
    return {
      select() {
        if (!ceremony) {
          const preview = new Scene();
          preview.position.set(x, 0, z);
          preview.scale.setScalar(0.66);
          context.scene.add(preview);
          context.scope.defer(() => preview.removeFromParent());
          avatar = valleyAvatar.mount({ ...context, scene: preview }, 0, 0);
          avatar?.apply?.(defaults(valleyAvatar.controls), {});
          ceremony = context.scope.own(new SoulRingCeremony(preview, { previewLighting: true }));
          ceremony.root.scale.setScalar(valleyAvatar.height / 1.94);
          if (showing) ceremony.play(seeds, 0);
        }
        return avatar?.select?.();
      },
      apply(values) {
        const next = readSoulRingSeeds(values);
        const nextShowing = values.showRings === true;
        const replay = nextShowing && (!showing || next.some((seed, index) => seed !== seeds[index]));
        if (showing && !nextShowing) ceremony?.clearRings();
        showing = nextShowing;
        seeds = next;
        if (replay) ceremony?.play(seeds, 0);
      },
      sample(sample) {
        if (!ceremony) return;
        ceremony.update(sample.seconds * 1000);
        avatar?.sample?.(sample);
      },
      inspect: () => ceremony?.inspect() ?? { active: false, seeds: [...seeds], rings: [] },
    };
  },
};
