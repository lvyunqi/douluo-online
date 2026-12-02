import { Object3D } from "three";
import { createShrekTrainingGround } from "../../../../apps/web/src/world/planet/shrek-training-ground.js";
import { choice, type Exhibit } from "./contracts";
import type { DouluoShared } from "./douluo-catalog";

const scale = 0.16;

export const shrekTrainingGroundExhibit: Exhibit<DouluoShared> = {
  id: "shrek-training-ground",
  name: "史莱克露天训练场",
  category: "建筑",
  description: "环视外院演武场、露天分区看台和四向入口。",
  tags: ["史莱克城", "训练场", "建筑"],
  height: 3,
  width: 36,
  viewElevation: 46,
  controls: [choice("quality", "画质", "auto", { auto: "跟随设备", desktop: "桌面", mobile: "移动" })],
  mount({ scope, scene, beforeDraw, redraw }, x, z) {
    const coarse = matchMedia("(pointer: coarse)").matches;
    const contactAnchor = new Object3D();
    contactAnchor.visible = false;
    let mobile = coarse;
    let training: ReturnType<typeof createShrekTrainingGround> | undefined;

    function build() {
      training?.userData.dispose();
      training = createShrekTrainingGround({ mobile });
      training.position.set(x, 0.02, z);
      training.scale.setScalar(scale);
      scene.add(training);
      redraw();
    }

    beforeDraw(camera => training?.userData.update(camera));
    scope.defer(() => training?.userData.dispose());
    return {
      contactAnchor,
      select() { if (!training) build(); },
      apply({ quality }) {
        const nextMobile = quality === "mobile" || (quality === "auto" && coarse);
        if (mobile === nextMobile) return;
        mobile = nextMobile;
        if (training) build();
      },
      inspect() {
        return { profile: mobile ? "mobile" : "desktop", ...training?.userData.stats() };
      },
    };
  },
};
