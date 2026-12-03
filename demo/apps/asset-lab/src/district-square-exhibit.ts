import { bakeStatic } from "../../../../apps/web/src/reference/majo-world/core/geo.js";
import { buildDistrictSquare, districtSquareNames } from "../../../../apps/web/src/world/planet/district-square.js";
import type { Group, Mesh } from "three";
import { choice, toggle, type Exhibit } from "./contracts";
import type { DouluoShared } from "./douluo-catalog";

export const districtSquareExhibit: Exhibit<DouluoShared> = {
  id: "district-square",
  name: "大陆城市广场地标",
  category: "建筑",
  description: "并列检查天斗石泉、灵斗荷池、星罗纹章台和明都魂导仪的造型与移动端细节。",
  tags: ["大陆", "广场", "地标"],
  height: 4,
  width: 10,
  viewElevation: 14,
  controls: [choice("city", "城市", "tiandou", districtSquareNames), toggle("mobile", "移动端细节", false)],
  mount({ scope, scene, redraw }, x, z) {
    let city = "tiandou", mobile = false;
    let group: Group | undefined;
    function dispose() {
      group?.removeFromParent();
      group?.children.forEach((child) => (child as Mesh).geometry.dispose());
      group = undefined;
    }
    function build() {
      dispose();
      const source: Group = buildDistrictSquare(city, mobile);
      const next: Group = bakeStatic(source, { castShadow: false });
      source.traverse((node) => {
        const mesh = node as Mesh;
        if (mesh.isMesh && !mesh.geometry.userData.shared) mesh.geometry.dispose();
      });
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
        const light = Boolean(values.mobile);
        if (city === values.city && mobile === light) return;
        city = String(values.city);
        mobile = light;
        if (group) build();
      },
      inspect: () => ({ city, mobile, meshes: group?.children.length ?? 0,
        triangles: group?.children.reduce((sum, child) => sum + (child as Mesh).geometry.attributes.position.count / 3, 0) ?? 0 }),
    };
  },
};
