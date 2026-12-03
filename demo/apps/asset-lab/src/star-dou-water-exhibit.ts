import { Mesh, MeshStandardMaterial, PlaneGeometry } from "three";
import { buildStarDouWater } from "../../../../apps/web/src/world/planet/star-dou-water.js";
import { starDouLake as lake, starDouWaterGround } from "../../../../apps/web/src/world/planet/star-dou-hydrology.js";
import { toggle, type Exhibit } from "./contracts";
import type { DouluoShared } from "./douluo-catalog";

export const starDouWaterExhibit: Exhibit<DouluoShared> = {
  id: "star-dou-water",
  name: "生命之湖与林间溪流",
  category: "场景",
  description: "以正式地图的同一水面工厂查看不规则湖岸、两条入湖溪流及移动端细节。",
  tags: ["星斗大森林", "生命之湖", "水面"],
  height: 44,
  width: 330,
  viewWidth: 250,
  viewElevation: 51,
  controls: [toggle("mobile", "移动端细节", false), toggle("night", "夜间", false)],
  mount({ scope, scene, redraw }, x, z) {
    let mobile = false, night = false, seconds = 0;
    let asset: ReturnType<typeof buildStarDouWater> | undefined;
    let bank: Mesh<PlaneGeometry, MeshStandardMaterial> | undefined;
    function dispose() {
      asset?.dispose();
      asset = undefined;
      if (!bank) return;
      bank.removeFromParent();
      bank.geometry.dispose();
      bank.material.dispose();
      bank = undefined;
    }
    function build() {
      dispose();
      const next = buildStarDouWater({ mobile });
      next.group.position.set(x, 11, z);
      next.update(seconds, Number(night));
      scene.add(next.group);
      asset = next;

      const terrain = new PlaneGeometry(306, 286, 110, 102).rotateX(-Math.PI / 2).translate(36, 0, -62);
      const vertices = terrain.attributes.position;
      for (let i = 0; i < vertices.count; i++) {
        const u = vertices.getX(i), v = vertices.getZ(i);
        const hills = 631 + Math.max(0, -v - 33) * 0.087 + Math.max(0, u - 55) * 0.047;
        vertices.setY(i, starDouWaterGround(lake.x + u, lake.z + v, hills) - lake.level);
      }
      terrain.computeVertexNormals();
      bank = new Mesh(terrain, new MeshStandardMaterial({ color: night ? 0x25443b : 0x638054, roughness: 1 }));
      bank.position.copy(next.group.position);
      scene.add(bank);
      redraw();
    }
    scope.defer(dispose);
    return {
      select() { if (!asset) build(); },
      deselect: dispose,
      apply(values) {
        const lite = Boolean(values.mobile), dark = Boolean(values.night);
        if (mobile === lite && night === dark) return;
        mobile = lite;
        night = dark;
        if (asset) build();
      },
      sample({ seconds: elapsed }) {
        seconds = elapsed;
        asset?.update(seconds, Number(night));
      },
      inspect: () => ({ ...asset?.stats(), mobile, night, seconds }),
    };
  },
};
