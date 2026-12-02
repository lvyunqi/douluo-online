import { shrekMonuments } from "../../../../apps/web/src/world/planet/shrek-plaza-layout.js";
import {
  createShrekStatues, shrekHasGaussianSculpture, shrekHasSculpture, shrekStatueNames,
} from "../../../../apps/web/src/world/planet/shrek-statues.js";
import { choice, type Exhibit } from "./contracts";
import type { DouluoShared } from "./douluo-catalog";

export const shrekStatuesExhibit: Exhibit<DouluoShared> = {
  id: "shrek-statues", name: "史莱克广场 · 初代七怪雕像", category: "模型",
  description: "环视七尊纪念像，在同一机位比较原版、精雕版和手工雕像的纯高斯造型。",
  tags: ["史莱克城", "史莱克广场", "雕像", "高斯泼溅", "LOD"],
  height: 31, width: 29, viewElevation: 10,
  controls: [
    choice("character", "雕像", "tang-san", shrekStatueNames),
    choice("version", "雕像版本", "sculpted", { original: "原版", sculpted: "精雕版", gaussian: "纯高斯（手工雕像）" }),
    choice("quality", "画质", "auto", { auto: "跟随设备", desktop: "桌面", mobile: "移动" }),
  ],
  mount({ scope, scene, beforeDraw, redraw }, x, z) {
    const coarse = matchMedia("(pointer: coarse)").matches;
    let monument: ReturnType<typeof createShrekStatues> | undefined;
    let character = "tang-san", mobile = coarse, version = "sculpted";

    function buildMonument() {
      const placement = shrekMonuments.find(({ id }) => id === character)!;
      const height = 24, radius = placement.radius * height / Number(placement.height);
      monument?.userData.dispose();
      monument = createShrekStatues([{ id: character, x, z, yaw: 0, height, radius }], () => 0,
        { mobile, version, onSculptureReady: redraw });
      scene.add(monument);
    }

    scope.defer(() => monument?.userData.dispose());
    beforeDraw(camera => monument?.userData.update(camera));
    return {
      select() { if (!monument) buildMonument(); },
      apply({ character: nextCharacter, quality, version: nextVersion }) {
        const nextMobile = quality === "mobile" || (quality === "auto" && coarse);
        if (String(nextCharacter) === character && nextMobile === mobile && nextVersion === version) return;
        character = String(nextCharacter);
        mobile = nextMobile;
        version = String(nextVersion);
        if (monument) buildMonument();
      },
      inspect() {
        const stats = monument?.userData.stats();
        return { character, profile: mobile ? "mobile" : "desktop", quality: stats?.statues[0]?.quality,
          model: stats?.statues[0]?.model, hasSculpture: shrekHasSculpture(character, mobile),
          hasGaussian: shrekHasGaussianSculpture(character),
          triangles: stats?.triangles ?? 0, splats: stats?.splats ?? 0,
          visibleSplats: stats?.visibleSplats ?? 0, gaussianBytes: stats?.gaussianBytes ?? 0 };
      },
    };
  },
};
