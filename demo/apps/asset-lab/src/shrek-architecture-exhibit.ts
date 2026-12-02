import { Group, Vector3 } from "three";
import { createShrekArchitecture, shrekHouseFamily } from "../../../../apps/web/src/world/planet/shrek-architecture.js";
import { shrekLayout } from "../../../../apps/web/src/world/planet/shrek-layout.js";
import { choice, type Exhibit } from "./contracts";
import type { DouluoShared } from "./douluo-catalog";

const streets = {
  west: { label: "西外城", district: "outer", x: 770, z: 332, yaw: Math.PI, count: 3 },
  south: { label: "南外城", district: "outer", x: 1570, z: 853, yaw: 0, count: 3 },
  east: { label: "东外城", district: "outer", x: 2100, z: 515, yaw: 0, count: 2 },
  old: { label: "老城", district: "old", x: 956, z: 264, yaw: Math.PI, count: 3 },
  market: { label: "市集", district: "market", x: 956, z: 442, yaw: 0, count: 3 },
  lake: { label: "南岸", district: "lakeside", x: 1451, z: 775, yaw: Math.PI, count: 3 },
  academy: { label: "学院", district: "academy", x: 2030, z: 283, yaw: Math.PI, count: 3 },
};
type StreetId = keyof typeof streets;
const displayWidth = 38;

export const shrekArchitectureExhibit: Exhibit<DouluoShared> = {
  id: "shrek-architecture",
  name: "史莱克城街屋",
  category: "建筑",
  description: "切换街区，对照正式地图的屋顶、石墙和沿街立面。",
  tags: ["史莱克城", "街区", "建筑"],
  height: 8.5,
  width: displayWidth,
  viewElevation: 20,
  controls: [
    choice("street", "街区", "west", Object.fromEntries(Object.entries(streets).map(([id, street]) => [id, street.label]))),
    choice("quality", "画质", "auto", { auto: "跟随设备", desktop: "桌面", mobile: "移动" }),
  ],
  mount({ scope, scene, redraw }, x, z) {
    const coarse = matchMedia("(pointer: coarse)").matches;
    const stand = new Group();
    stand.position.set(x, 0.035, z);
    scene.add(stand);
    let street: StreetId = "west", mobile = coarse;
    let buildings: typeof shrekLayout.buildings = [];
    let architecture: ReturnType<typeof createShrekArchitecture> | undefined;

    function dispose() {
      architecture?.userData.dispose();
      architecture = undefined;
    }

    function build() {
      dispose();
      const preset = streets[street];
      buildings = shrekLayout.buildings
        .filter(b => b.district === preset.district && b.yaw === preset.yaw && Math.abs(b.z - preset.z) < 7 &&
          b.style !== "tower" && b.style !== "gate")
        .sort((a, b) => Math.abs(a.x - preset.x) - Math.abs(b.x - preset.x))
        .slice(0, preset.count);
      if (buildings.length === 0) return;
      const left = Math.min(...buildings.map(b => b.x - b.w * .5));
      const right = Math.max(...buildings.map(b => b.x + b.w * .5));
      architecture = createShrekArchitecture({ buildings, wallSegments: [] }, () => 0, { mobile });
      const center = (left + right) / 2;
      stand.scale.setScalar(Math.min(.74, displayWidth / (right - left)));
      architecture.position.set(-center, 0, -preset.z);
      // Display the street-level details at the same scale for both device profiles.
      architecture.userData.update({ position: new Vector3(center, 0, preset.z) });
      stand.rotation.y = -preset.yaw;
      stand.add(architecture);
      redraw();
    }

    scope.defer(() => { dispose(); stand.removeFromParent(); });
    return {
      contactAnchor: stand,
      select() { if (!architecture) build(); },
      apply(values) {
        const nextStreet = values.street as StreetId;
        const nextMobile = values.quality === "mobile" || (values.quality === "auto" && coarse);
        if (street === nextStreet && mobile === nextMobile) return;
        street = nextStreet;
        mobile = nextMobile;
        if (architecture) build();
      },
      inspect() {
        return {
          street, profile: mobile ? "mobile" : "desktop",
          buildings: buildings.map(b => ({ x: b.x, z: b.z, family: shrekHouseFamily(b), height: b.height })),
          ...architecture?.userData.stats(),
        };
      },
    };
  },
};
