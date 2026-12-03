import { createExplorationModel, explorationKinds } from "../../../../apps/web/src/world/planet/exploration-models.js";
import type { Group, Mesh } from "three";
import { choice, toggle, type Exhibit } from "./contracts";
import type { DouluoShared } from "./douluo-catalog";

const themes = { auto: "地点默认", field: "田野", coast: "海滨", forest: "森林", snow: "雪原", desert: "沙地" };
const widths: Record<string, number> = { town: 91, village: 88, harbor: 80, ruins: 34, observatory: 34, caravan: 34, shrine: 34 };

export const explorationExhibit: Exhibit<DouluoShared> = {
  id: "planet-exploration",
  name: "村镇与野外探索点",
  category: "建筑",
  description: "查看村落、城镇和野外地标的布局及移动端细节。",
  tags: ["大地图", "村镇", "探索"],
  height: 18,
  width: 96,
  viewElevation: 30,
  viewFraming: ({ kind }) => ({ width: widths[String(kind)] ?? widths.village, offsetX: 0, offsetZ: 2 }),
  controls: [choice("kind", "地点", "village", explorationKinds), choice("theme", "地貌", "auto", themes),
    toggle("mobile", "移动端细节", false)],
  mount({ scope, scene, redraw }, x, z) {
    let kind = "village", theme = "auto", mobile = false;
    let group: Group | undefined;
    function dispose() {
      group?.removeFromParent();
      group?.children.forEach((child) => (child as Mesh).geometry.dispose());
      group = undefined;
    }
    function build() {
      dispose();
      const next: Group = createExplorationModel({ kind, seed: 1, theme: theme === "auto" ? undefined : theme }, { mobile });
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
        const nextMobile = Boolean(values.mobile);
        if (kind === values.kind && theme === values.theme && mobile === nextMobile) return;
        kind = String(values.kind);
        theme = String(values.theme);
        mobile = nextMobile;
        if (group) build();
      },
      inspect: () => ({ kind, theme, mobile, meshes: group?.children.length ?? 0,
        triangles: group?.children.reduce((sum, child) => sum + (child as Mesh).geometry.attributes.position.count / 3, 0) ?? 0,
        solids: group?.userData.solids.length ?? 0,
        farm: group?.userData.farm }),
    };
  },
};
