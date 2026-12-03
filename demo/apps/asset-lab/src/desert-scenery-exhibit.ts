import { Group, type Mesh } from "three";
import { buildDesertProp } from "../../../../apps/web/src/world/planet/desert-scenery.js";
import { choice, type Exhibit } from "./contracts";
import type { DouluoShared } from "./douluo-catalog";

const kinds = {
  overview: "砂岩坡地",
  arch: "风蚀石门",
  spire: "层状石柱",
  scree: "碎石",
  yucca: "剑叶",
  scrub: "耐旱灌丛",
  grass: "枯草",
};
const samples: [string, number, number, number, number][] = [
  ["arch", -2, 0, .2, 1], ["spire", 9.9, -2.1, -.9, .75],
  ["scree", -7.2, 3.4, 1.6, .85], ["scree", 5.6, 2.4, 2.6, .7],
  ["grass", 7, 4, .3, 1.4], ["grass", -3.9, 2.6, .9, 1.2], ["grass", -6.1, -2, .9, .8],
  ["scrub", 1.9, 4.9, -.3, 1.6], ["scrub", -10, .5, 1.8, 1.2], ["scrub", 11.2, 1.4, 1.5, 1],
  ["yucca", -4.9, 5.4, 1.6, 1.2], ["yucca", 8.2, 1.8, .2, 1.7],
];

export const desertSceneryExhibit: Exhibit<DouluoShared> = {
  id: "desert-scenery",
  name: "沙漠岩层与旱地植物",
  category: "地景",
  description: "检查风蚀石门、砂岩石柱和旱地植物的模型。",
  tags: ["沙漠", "地貌", "植物"],
  height: 8,
  width: 26,
  viewElevation: 14,
  controls: [choice("kind", "景物", "overview", kinds)],
  viewFraming(values) {
    const width = values.kind === "overview" ? 24 : values.kind === "arch" ? 15 : values.kind === "spire" ? 8 : 3.4;
    return { width, offsetX: 0, offsetZ: 0 };
  },
  mount({ scope, scene, redraw }, x, z) {
    let kind = "overview", group: Group | undefined;
    function dispose() {
      group?.removeFromParent();
      group?.children.forEach((mesh) => (mesh as Mesh).geometry.dispose());
      group = undefined;
    }
    function rebuild() {
      dispose();
      group = new Group();
      group.position.set(x, 0, z);
      const items = kind === "overview" ? samples : [[kind, 0, 0, 0, 1] as const];
      for (const [type, dx, dz, angle, scale] of items) {
        const mesh: Mesh = buildDesertProp(type);
        mesh.position.set(dx, 0, dz);
        mesh.rotation.y = angle;
        mesh.scale.setScalar(scale);
        group.add(mesh);
      }
      scene.add(group);
      redraw();
    }
    scope.defer(dispose);
    return {
      select() { if (!group) rebuild(); },
      deselect: dispose,
      apply(values) {
        if (kind === values.kind) return;
        kind = String(values.kind);
        if (group) rebuild();
      },
      inspect() {
        const triangles = group?.children.reduce((sum, mesh) => sum + (mesh as Mesh).geometry.attributes.position.count / 3, 0);
        return { kind, triangles: triangles ?? 0, models: group?.children.length ?? 0 };
      },
    };
  },
};
