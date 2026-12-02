import {
  BoxGeometry, Color, ExtrudeGeometry, Group, Mesh, MeshStandardMaterial, Shape, Vector3,
  type PerspectiveCamera,
} from "three";
import { createEastGateAmbient } from "../../../../apps/web/src/world/east-gate-ambient.js";
import { choice, type Exhibit } from "./contracts";
import type { DouluoShared } from "./douluo-catalog";

export const eastGateAmbient: Exhibit<DouluoShared> = {
  id: "fx-east-gate-ambient", name: "东门灯窗与炊烟", category: "特效",
  description: "在同一栋样屋上比较白天和黄昏。暂停并按秒定位可复看正式地图使用的炊烟动画。",
  tags: ["实例化", "窗灯", "炊烟"], height: 17, width: 18, viewElevation: 13,
  controls: [choice("lighting", "东门光照", "dusk", { day: "白天", dusk: "黄昏", off: "关闭特效" })],
  mount({ scope, scene, beforeDraw }, x, z) {
    const house = new Group();
    house.position.set(x, 0, z);
    scene.add(house);
    const finishes: { material: MeshStandardMaterial; day: Color; dusk: Color }[] = [];
    function finish(day: string, dusk: string) {
      const material = scope.own(new MeshStandardMaterial({ color: day, roughness: 0.84 }));
      finishes.push({ material, day: new Color(day), dusk: new Color(dusk) });
      return material;
    }
    function box(material: MeshStandardMaterial, width: number, height: number, depth: number,
      x: number, y: number, z: number) {
      const piece = new Mesh(scope.own(new BoxGeometry(width, height, depth)), material);
      piece.position.set(x, y, z);
      house.add(piece);
      return piece;
    }
    const plaster = finish("#d1b58b", "#88718a");
    const timber = finish("#624333", "#47313b");
    const tiles = finish("#764537", "#563847");
    const stone = finish("#7b7b70", "#524755");
    const glass = finish("#567078", "#313950");
    box(stone, 14.8, 0.8, 11, 0, 0.4, 0);
    box(plaster, 14, 7.2, 10, 0, 4.4, 0);
    box(timber, 14.2, 0.34, 10.2, 0, 7.88, 0);
    box(timber, 2.4, 4.8, 0.23, 0, 3.2, 5);
    box(stone, 3.1, 0.38, 1.4, 0, 0.2, 5.85);

    const gableShape = new Shape().moveTo(-7, 8).lineTo(0, 12).lineTo(7, 8).closePath();
    const gable = scope.own(new ExtrudeGeometry(gableShape, { depth: 10, bevelEnabled: false }));
    house.add(new Mesh(gable.translate(0, 0, -5), plaster));
    for (const side of [-1, 1]) {
      box(tiles, 8.8, 0.42, 11.2, side * 3.6, 10.06, 0).rotation.z = -side * Math.atan2(4, 7);
    }
    box(stone, 1.1, 3.3, 1.1, 3.2, 11.52, 0.7);
    box(stone, 1.45, 0.34, 1.45, 3.2, 13.25, 0.7);

    const windows = [-4.35, 4.35].map((offset) => {
      box(timber, 2.9, 2.5, 0.18, offset, 4.6, 5.01);
      box(glass, 2.43, 2.01, 0.16, offset, 4.6, 5.105);
      box(timber, 0.12, 2.02, 0.1, offset, 4.6, 5.19);
      box(timber, 2.44, 0.12, 0.1, offset, 4.6, 5.19);
      return { position: new Vector3(x + offset, 4.6, z + 5.19), width: 2.43, height: 2.01, yaw: 0 };
    });
    const chimneys = [new Vector3(x + 3.2, 13.48, z + 0.7)];
    const mobile = matchMedia("(pointer: coarse)").matches;
    const ambient = createEastGateAmbient(scene, { site: { x, z }, ambient: { windows, chimneys } }, mobile,
      (amount: number) => {
        for (const { material, day, dusk } of finishes) material.color.copy(day).lerp(dusk, amount);
      });
    let camera: PerspectiveCamera | undefined;
    let seconds = 0;
    function update() {
      if (camera) ambient.update(camera, seconds, 0.42);
    }
    beforeDraw((view) => { camera = view; update(); });
    scope.defer(() => {
      ambient.setLighting("off");
      update();
      house.removeFromParent();
    });
    return {
      apply(values) { ambient.setLighting(values.lighting); update(); },
      sample(sample) { seconds = sample.seconds; },
      inspect: () => ({ ...ambient.stats(), seconds }),
    };
  },
};
