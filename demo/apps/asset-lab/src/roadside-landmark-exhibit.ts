import { buildRoadsideLandmark, roadsideKinds } from "../../../../apps/web/src/world/planet/roadside-landmark-model.js";
import type { Group, Mesh } from "three";
import { choice, type Exhibit } from "./contracts";
import type { DouluoShared } from "./douluo-catalog";

export const roadsideLandmarkExhibit: Exhibit<DouluoShared> = {
  id: "roadside-landmark",
  name: "大陆驿道地标",
  category: "建筑",
  description: "切换野外驿道上的歇脚亭、界碑、望楼和雪原引路石。",
  tags: ["大陆", "驿道", "地标"],
  height: 7,
  width: 13,
  viewElevation: 8,
  controls: [choice("kind", "地标", "shelter", roadsideKinds)],
  mount({ scope, scene, redraw }, x, z) {
    let kind = "shelter";
    let group: Group | undefined;
    function dispose() {
      if (!group) return;
      group.removeFromParent();
      for (const child of group.children) (child as Mesh).geometry.dispose();
      group = undefined;
    }
    function build() {
      dispose();
      const next: Group = buildRoadsideLandmark(kind);
      next.position.set(x, 0, z);
      scene.add(next);
      group = next;
      redraw();
    }
    scope.defer(dispose);
    return {
      select() { if (!group) build(); },
      deselect: dispose,
      apply(values) {
        if (kind === values.kind) return;
        kind = String(values.kind);
        if (group) build();
      },
      inspect: () => ({ kind, meshes: group?.children.length ?? 0,
        triangles: group?.children.reduce((sum, child) => sum + (child as Mesh).geometry.attributes.position.count / 3, 0) ?? 0 }),
    };
  },
};
