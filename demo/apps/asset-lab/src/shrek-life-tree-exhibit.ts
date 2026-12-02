import { InstancedMesh, Mesh, type Object3D } from "three";
import {
  createShrekLifeTree, SHREK_TREE_HEIGHT, SHREK_TREE_RADIUS,
} from "../../../../apps/web/src/world/planet/shrek-life-tree.js";
import { choice, type Exhibit } from "./contracts";
import type { DouluoShared } from "./douluo-catalog";

const scale = 0.16;

export const shrekLifeTreeExhibit: Exhibit<DouluoShared> = {
  id: "shrek-life-tree", name: "海神岛 · 黄金古树", category: "植被",
  description: "缩尺展示海神岛的榕树。拖动查看伞形树冠与垂落气根，切换画质比较高斯树冠的点数。",
  tags: ["史莱克城", "榕树", "气根", "高斯泼溅", "LOD"],
  height: SHREK_TREE_HEIGHT * scale, width: SHREK_TREE_RADIUS * 2 * scale, viewElevation: 15,
  controls: [choice("quality", "树冠画质", "auto", { auto: "跟随设备", desktop: "桌面", mobile: "移动" })],
  mount({ scope, scene, beforeDraw }, x, z) {
    const coarse = matchMedia("(pointer: coarse)").matches;
    let tree: ReturnType<typeof createShrekLifeTree> | undefined;
    let mobile = coarse;
    let seconds = 0;

    function releaseTree() {
      tree?.traverse((node: Object3D) => {
        if (!(node instanceof Mesh)) return;
        node.geometry.dispose();
        for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
          if (!material.userData.shared) material.dispose();
        }
        if (node instanceof InstancedMesh) node.dispose();
      });
      tree?.removeFromParent();
      tree = undefined;
    }

    function buildTree() {
      tree = createShrekLifeTree({ mobile });
      tree.position.set(x, 0, z);
      tree.scale.setScalar(scale);
      scene.add(tree);
    }

    scope.defer(releaseTree);
    beforeDraw((camera) => tree?.userData.update(camera, seconds, 1));
    return {
      select() { if (!tree) buildTree(); },
      apply({ quality }) {
        const next = quality === "mobile" || (quality === "auto" && coarse);
        if (next === mobile) return;
        mobile = next;
        if (tree) {
          releaseTree();
          buildTree();
        }
      },
      sample(sample) { seconds = sample.seconds; },
      inspect() {
        const stats = tree?.userData.stats();
        return { quality: stats?.quality, splats: stats?.canopy.points ?? 0,
          gaussianBytes: stats?.canopy.bytes ?? 0, gaussianVisible: stats?.canopy.visible ?? false };
      },
    };
  },
};
