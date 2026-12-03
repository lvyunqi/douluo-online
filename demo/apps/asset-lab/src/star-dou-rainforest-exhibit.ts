import { Mesh, MeshStandardMaterial, type BufferGeometry } from "three";
import { buildStarDouTree } from "../../../../apps/web/src/world/planet/star-dou-tree.js";
import { toggle, type Exhibit } from "./contracts";
import type { DouluoShared } from "./douluo-catalog";

export const starDouRainforestExhibit: Exhibit<DouluoShared> = {
  id: "star-dou-rainforest",
  name: "星斗大森林 · 雨林冠层巨木",
  category: "植被",
  description: "检查星斗大森林高冠乔木的板根、分枝和垂藤，并切换移动端模型。",
  tags: ["星斗大森林", "雨林", "树冠", "板根"],
  height: 26,
  width: 22,
  viewElevation: 9,
  controls: [toggle("mobile", "移动端细节", false)],
  mount({ scope, scene, redraw }, x, z) {
    const meshes: Mesh<BufferGeometry, MeshStandardMaterial>[] = [];
    let mobile = false, height = 0, crownWidth = 0, triangles = 0;
    function dispose() {
      for (const mesh of meshes) {
        mesh.removeFromParent();
        mesh.geometry.dispose();
        mesh.material.map?.dispose();
        mesh.material.dispose();
      }
      meshes.length = 0;
    }
    function build() {
      dispose();
      const model = buildStarDouTree(mobile);
      height = model.height;
      crownWidth = Math.round(model.crown.rx * 20) / 10;
      triangles = 0;
      for (const { geo, map } of model.parts) {
        const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.96, map });
        const mesh = new Mesh(geo, material);
        mesh.position.set(x, 0, z);
        scene.add(mesh);
        meshes.push(mesh);
        triangles += (geo.index?.count ?? geo.attributes.position.count) / 3;
      }
      redraw();
    }
    scope.defer(dispose);
    return {
      select() { if (!meshes.length) build(); },
      deselect: dispose,
      apply(values) {
        const next = Boolean(values.mobile);
        if (mobile === next) return;
        mobile = next;
        if (meshes.length) build();
      },
      inspect: () => ({ mobile, meshes: meshes.length, height, crownWidth, triangles }),
    };
  },
};
