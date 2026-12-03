import { BoxGeometry, Color, InstancedMesh, Matrix4, MeshStandardMaterial } from "three";
import { createWeatherPrecipitation } from "../../../../apps/web/src/world/planet/weather-precipitation.js";
import { choice, range, toggle, type Exhibit } from "./contracts";
import type { DouluoShared } from "./douluo-catalog";

export const weatherPrecipitationExhibit: Exhibit<DouluoShared> = {
  id: "weather-precipitation",
  name: "拟态天气 · 局部雨雪",
  category: "场景",
  description: "使用正式地图的降水工厂检视雨丝、飘雪、夜色和画质降档。",
  tags: ["天气", "雨雪"],
  height: 6,
  width: 32,
  viewWidth: 14,
  viewElevation: 24,
  controls: [
    choice("mode", "降水", "rain", { clear: "晴", rain: "雨", snow: "雪" }),
    range("intensity", "强度", 0.85, 0, 1, 0.05),
    range("wind", "风力", 1.5, 0, 2, 0.1),
    toggle("mobile", "移动端细节", false),
    toggle("night", "夜间", false),
    toggle("sheltered", "镜头在遮蔽物下", false),
  ],
  mount({ scope, scene, beforeDraw, redraw }, x, z) {
    let mobile = false, seconds = 0;
    let effect: ReturnType<typeof createWeatherPrecipitation> | undefined;
    let pavilion: InstancedMesh | undefined;
    const weather = { rain: 0, snow: 0, wind: 1, night: 0, sheltered: false };

    function dispose() {
      effect?.dispose();
      effect = undefined;
      if (!pavilion) return;
      pavilion.removeFromParent();
      pavilion.geometry.dispose();
      (pavilion.material as MeshStandardMaterial).dispose();
      pavilion.dispose();
      pavilion = undefined;
    }

    function build() {
      if (effect) return;
      effect = createWeatherPrecipitation(scene, { mobile });
      const stone = new MeshStandardMaterial({ roughness: 0.86 });
      const masonry = [
        [0, 0.06, 0, 28, 0.2, 23, 0x46514f],
        [0, 0.24, 1, 15, 0.22, 13, 0x586560],
        [0, 0.43, 0, 9.5, 0.24, 8.2, 0x59635c],
        [0, 4.62, 0, 10, 0.38, 8.7, 0x404a53],
        [0, 4.89, 0, 9.4, 0.20, 8.1, 0x36424c],
        ...[-4, 4].flatMap((u) => [-3.3, 3.3].flatMap((v) => [
          [u, 0.76, v, 1.28, 0.42, 1.28, 0x666b60],
          [u, 2.62, v, 0.93, 3.6, 0.93, 0x929282],
          [u, 4.27, v, 1.24, 0.35, 1.24, 0x777b6e],
        ])),
      ];
      pavilion = new InstancedMesh(new BoxGeometry(1, 1, 1), stone, masonry.length);
      const transform = new Matrix4(), color = new Color();
      for (const [i, [u, y, v, width, height, length, tint]] of masonry.entries()) {
        pavilion.setMatrixAt(i, transform.makeScale(width, height, length).setPosition(x + u, y, z + v));
        pavilion.setColorAt(i, color.setHex(tint));
      }
      scene.add(pavilion);
      redraw();
    }

    beforeDraw((camera) => effect?.update(seconds, camera, weather));
    scope.defer(dispose);
    return {
      select: build,
      deselect: dispose,
      apply(values) {
        weather.rain = values.mode === "rain" ? Number(values.intensity) : 0;
        weather.snow = values.mode === "snow" ? Number(values.intensity) : 0;
        weather.wind = Number(values.wind);
        weather.night = Number(values.night);
        weather.sheltered = Boolean(values.sheltered);
        const previousMobile = mobile;
        mobile = Boolean(values.mobile);
        if (effect && mobile !== previousMobile) {
          effect.dispose();
          effect = createWeatherPrecipitation(scene, { mobile });
        }
        redraw();
      },
      sample({ seconds: elapsed }) { seconds = elapsed; },
      inspect: () => ({
        particles: 0, draws: 0, ...effect?.stats(), mounted: Boolean(effect), mobile, seconds, ...weather,
      }),
    };
  },
};
