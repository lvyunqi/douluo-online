import { createShrekDecoration } from "../../../../apps/web/src/world/planet/shrek-decoration.js";
import { choice, toggle, type Exhibit } from "./contracts";
import type { DouluoShared } from "./douluo-catalog";

const samples = {
  street: [
    { kind: "tree", x: -8, z: -1.7, theme: "market" },
    { kind: "lamp", x: -5, z: 0.7, theme: "market" },
    { kind: "bench", x: -1.8, z: 0.9, theme: "market" },
    { kind: "planter", x: 1.6, z: 0.7, theme: "market" },
    { kind: "green", x: 5.45, z: 0.3, theme: "market" },
    { kind: "tree", x: 8.5, z: -3, theme: "academy" },
  ],
  shore: [
    ...[-6, -2, 2, 6].map(x => ({ kind: "rail", x, z: -2.7, yaw: 0, length: 4, height: 1.22, endPost: x === 6, theme: "shore" })),
    { kind: "lamp", x: -4.5, z: 0.5, theme: "shore" },
    { kind: "bench", x: 0, z: 0.5, theme: "shore" },
    { kind: "planter", x: 3.8, z: 0.5, theme: "shore" },
  ],
  plaza: [
    { kind: "column", x: -5.7, z: -1.4, height: 8.3, theme: "plaza" },
    { kind: "column", x: 5.7, z: -1.4, height: 9.15, theme: "plaza" },
    { kind: "bench", x: -2.6, z: 1, theme: "plaza" },
    { kind: "planter", x: 0.5, z: 1, theme: "plaza", scale: 1.25 },
    { kind: "lamp", x: 3.4, z: 1.15, theme: "plaza" },
  ],
};
type SampleId = keyof typeof samples;
type Detail = "near" | "far";

export const shrekDecorationExhibit: Exhibit<DouluoShared> = {
  id: "shrek-decoration",
  name: "史莱克城街景",
  category: "建筑",
  description: "查看正式地图使用的市集街角、海神湖栏杆和广场藤柱，切换几何细节与灯光。",
  tags: ["史莱克城", "街景", "合批", "LOD"],
  height: 9.5,
  width: 22,
  viewElevation: 14,
  controls: [
    choice("scene", "场景", "street", { street: "市集街角", shore: "湖岸护栏", plaza: "广场藤柱" }),
    choice("detail", "细节", "near", { near: "近景", far: "远景" }),
    toggle("night", "点亮路灯", false),
  ],
  mount({ scope, scene, beforeDraw, redraw }, x, z) {
    let group: ReturnType<typeof createShrekDecoration> | undefined;
    let sample: SampleId = "street";
    let detail: Detail = "near";
    let night = false;
    function dispose() {
      group?.userData.dispose();
      group?.removeFromParent();
      group = undefined;
    }
    function build() {
      dispose();
      group = createShrekDecoration(samples[sample].map(prop => ({ ...prop, x: x + prop.x, z: z + prop.z })), () => 0);
      scene.add(group);
      redraw();
    }
    beforeDraw(camera => group?.userData.update(camera, Number(night), detail));
    scope.defer(dispose);
    return {
      select() { if (!group) build(); },
      apply(values) {
        const nextSample = values.scene as SampleId;
        detail = values.detail as Detail;
        night = Boolean(values.night);
        if (sample !== nextSample) {
          sample = nextSample;
          if (group) build();
        }
      },
      inspect: () => ({ sample, detail, night, ...group?.userData.stats() }),
    };
  },
};
