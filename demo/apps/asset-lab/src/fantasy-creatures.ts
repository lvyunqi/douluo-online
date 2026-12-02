import { SceneSlot } from "@worldforge/web";
import { Object3D } from "three";
import { createFantasyCreature, FANTASY_CREATURES } from "../../../../apps/web/src/world/fantasy-creatures.js";
import { choice, type Exhibit } from "./contracts";
import type { DouluoShared } from "./douluo-catalog";

type Kind = keyof typeof FANTASY_CREATURES;

interface Display {
  activity: string;
  scale: number;
  altitude: number;
  height: number;
  width: number;
  yaw: number;
  elevation: number;
}

function creature(kind: Kind, display: Display): Exhibit<DouluoShared> {
  const { name, description } = FANTASY_CREATURES[kind];
  const { activity, scale, altitude, height, width, yaw, elevation } = display;
  return {
    id: `fantasy-${kind}`, name, description, height, width, viewElevation: elevation,
    category: "生物", tags: ["异世界生物", "高斯泼溅", "飞行"],
    controls: [choice("motion", "动作", "active", { active: activity, rest: "静息姿态" })],
    mount({ scope, scene, beforeDraw }, x, z) {
      const slot = new SceneSlot<Kind>();
      const contactAnchor = new Object3D();
      contactAnchor.position.set(x, 0, z);
      contactAnchor.visible = false;
      let actor: ReturnType<typeof createFantasyCreature> | undefined;
      let moving = true, seconds = 0;
      scope.defer(() => slot.clear());
      beforeDraw((camera) => actor?.draw(camera, seconds));
      return {
        contactAnchor,
        select() {
          slot.enter(kind, (assetScope) => {
            const density = matchMedia("(pointer: coarse)").matches ? 0.72 : 1;
            const next = createFantasyCreature(kind, assetScope, { density });
            next.object.position.set(x, altitude, z);
            next.object.rotation.y = yaw;
            next.object.scale.setScalar(scale);
            next.pose(seconds, moving);
            scene.add(next.object);
            actor = next;
            contactAnchor.visible = true;
            assetScope.defer(() => {
              actor = undefined;
              contactAnchor.visible = false;
            });
          });
        },
        deselect() { slot.clear(); },
        apply(values) {
          moving = values.motion === "active";
          actor?.pose(seconds, moving);
        },
        sample(frame) {
          seconds = frame.seconds;
          actor?.pose(seconds, moving);
        },
        inspect() {
          const joints = actor?.joints as Record<string, Object3D> | undefined;
          const jointPose = Object.fromEntries(Object.entries(joints ?? {}).map(([name, joint]) => [name, [
            ...joint.position.toArray(), ...joint.quaternion.toArray(), ...joint.scale.toArray(),
          ]]));
          return { seconds, moving, splats: actor?.count ?? 0, allocated: !!actor, jointPose };
        },
      };
    },
  };
}

export const fantasyCreatureExhibits = [
  creature("earwing", {
    activity: "拍耳飞行",
    scale: 20, altitude: 9, height: 21, width: 21, yaw: 2.73, elevation: 22,
  }),
  creature("moon-jelly", {
    activity: "脉动悬浮",
    scale: 29, altitude: 18, height: 25, width: 16, yaw: 2.88, elevation: 13,
  }),
  creature("cloud-ray", {
    activity: "摆鳍滑翔",
    scale: 21, altitude: 10, height: 19, width: 25, yaw: 2.75, elevation: 33,
  }),
];
