import { BufferGeometry, InstancedMesh, type Object3D } from "three";
import { createSeaGodPavilion } from "../../../../apps/web/src/world/planet/shrek-pavilion.js";
import { toggle, type Exhibit } from "./contracts";
import type { DouluoShared } from "./douluo-catalog";

const scale = 0.26;

export const shrekPavilionExhibit: Exhibit<DouluoShared> = {
  id: "shrek-pavilion", name: "海神阁 · 议事殿与居所", category: "建筑",
  description: "海神岛上的议事大殿和南北居所。隐藏屋顶可查看议席、居室和门廊。",
  tags: ["史莱克城", "海神岛", "大殿", "建筑"],
  height: 6.1, width: 27, viewElevation: 32,
  controls: [toggle("roof", "显示屋顶", true)],
  mount({ scope, scene, beforeDraw }, x, z) {
    let pavilion: ReturnType<typeof createSeaGodPavilion> | undefined;
    let roofVisible = true;
    beforeDraw(camera => pavilion?.userData.update(camera));
    scope.defer(() => {
      if (!pavilion) return;
      pavilion.removeFromParent();
      const geometries = new Set<BufferGeometry>();
      pavilion.traverse((node: Object3D) => {
        if (!(node instanceof InstancedMesh)) return;
        geometries.add(node.geometry);
        node.dispose();
      });
      for (const geometry of geometries) geometry.dispose();
    });
    return {
      select() {
        if (pavilion) return;
        pavilion = createSeaGodPavilion({ mobile: matchMedia("(pointer: coarse)").matches });
        pavilion.position.set(x - 4, -10.7 * scale, z);
        pavilion.scale.setScalar(scale);
        pavilion.userData.setRoofVisible(roofVisible);
        scene.add(pavilion);
      },
      apply({ roof }) {
        roofVisible = Boolean(roof);
        pavilion?.userData.setRoofVisible(roofVisible);
      },
      inspect() { return pavilion?.userData.stats() ?? {}; },
    };
  },
};
