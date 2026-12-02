import { SceneSlot, type ResourceScope } from "@worldforge/web";
import { Object3D } from "three";
import { createFantasyCreature, FANTASY_CREATURES } from "../../../../apps/web/src/world/fantasy-creatures.js";
import { createSoulBeast, SOUL_BEASTS } from "../../../../apps/web/src/world/soul-beasts.js";
import { GALE_WOLF_ACTIONS } from "../../../../apps/web/src/world/soul-beasts/gale-wolf-actions.js";
import { choice, range, toggle, type Exhibit } from "./contracts";
import { soulSkillChoices } from "./soul-skills";
import type { DouluoShared } from "./douluo-catalog";

type Creature = ReturnType<typeof createFantasyCreature> & {
  setMotion?(motion: string, options?: { loop: boolean }): void;
  setSoulSkill?(kind: string, options?: { loop: boolean }): void;
  configureSoulSkill?(style: { color: string; intensity: number }): void;
  setSkeletonVisible?(visible: boolean): void;
  inspect?(): Record<string, unknown>;
};
type Factory = (scope: ResourceScope, options: { density: number }) => Creature;

interface Display {
  activity: string;
  scale: number;
  altitude: number;
  height: number;
  width: number;
  yaw: number;
  elevation: number;
}

// Use model-space centers for the three effects that extend beyond the body framing.
const galeWolfSkillViews: Partial<Record<string, readonly [width: number, x: number, z: number]>> = {
  "wind-blade": [110, -1.19, -2.62],
  pounce: [82, 0, -0.72],
  cyclone: [76, 0, 0.25],
};

function creature(id: string, facts: { name: string; description: string }, tags: string[],
  display: Display, create: Factory): Exhibit<DouluoShared> {
  const { name, description } = facts;
  const { activity, scale, altitude, height, width, yaw, elevation } = display;
  const wolf = id === "soul-beast-gale-wolf";
  return {
    id, name, description, height, width, viewElevation: elevation,
    // The fixed camera includes forward pounce and reverse-bite travel.
    viewWidth: wolf ? 56 : undefined,
    viewFraming: wolf ? ({ soulSkill }) => {
      const view = galeWolfSkillViews[String(soulSkill)];
      if (!view) return;
      const [width, centerX, centerZ] = view;
      const cos = Math.cos(yaw), sin = Math.sin(yaw);
      return { width, offsetX: scale * (cos * centerX + sin * centerZ), offsetZ: scale * (cos * centerZ - sin * centerX) };
    } : undefined,
    category: "生物", tags,
    controls: [choice("motion", "动作", "active", {
      active: activity,
      ...(wolf ? {
        alert: "风息警戒",
        ...Object.fromEntries(Object.entries(GALE_WOLF_ACTIONS).map(([key, action]) => [key, action.label])),
      } : {}),
      rest: "静息姿态",
    }), ...(wolf ? [
      choice("soulSkill", "魂技", "none", { none: "无", ...soulSkillChoices }),
      range("skillIntensity", "魂技亮度", 1, 0, 2.5, 0.05),
      { key: "skillColor", label: "魂技颜色", type: "color" as const, value: "#55dce1" },
      toggle("loop", "循环动作", true), toggle("skeleton", "显示骨骼", false),
    ] : [])],
    mount({ scope, scene, beforeDraw }, x, z) {
      const slot = new SceneSlot<string>();
      const contactAnchor = new Object3D();
      contactAnchor.position.set(x, 0, z);
      contactAnchor.visible = false;
      let actor: Creature | undefined;
      let moving = true, seconds = 0, motion = "active", skeleton = false, loop = true;
      let soulSkill = "none", skillStyle = { color: "#55dce1", intensity: 1 };
      function applyPose(next: Creature) {
        next.configureSoulSkill?.(skillStyle);
        if (soulSkill === "none") next.setMotion?.(motion === "active" ? "walk" : motion, { loop });
        else next.setSoulSkill?.(soulSkill, { loop });
        next.setSkeletonVisible?.(skeleton);
        next.pose(seconds, moving);
      }
      scope.defer(() => slot.clear());
      beforeDraw((camera) => actor?.draw(camera, seconds));
      return {
        contactAnchor,
        select() {
          slot.enter(id, (assetScope) => {
            const density = matchMedia("(pointer: coarse)").matches ? 0.72 : 1;
            const next = create(assetScope, { density });
            next.object.position.set(x, altitude, z);
            next.object.rotation.y = yaw;
            next.object.scale.setScalar(scale);
            applyPose(next);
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
          motion = String(values.motion);
          if (wolf) {
            soulSkill = String(values.soulSkill);
            skillStyle = { color: String(values.skillColor), intensity: Number(values.skillIntensity) };
          }
          moving = soulSkill !== "none" || motion !== "rest";
          skeleton = !!values.skeleton;
          loop = !!values.loop;
          if (actor) applyPose(actor);
        },
        sample(frame) {
          seconds = frame.seconds;
          actor?.pose(seconds, moving);
          if (wolf && actor) {
            const body = (actor.joints as Record<string, Object3D>).body;
            contactAnchor.position.copy(body.position);
            contactAnchor.position.y = 0;
            actor.object.localToWorld(contactAnchor.position);
            contactAnchor.position.y = 0;
          }
        },
        inspect() {
          const joints = actor?.joints as Record<string, Object3D> | undefined;
          const jointPose = Object.fromEntries(Object.entries(joints ?? {}).map(([name, joint]) => [name, [
            ...joint.position.toArray(), ...joint.quaternion.toArray(), ...joint.scale.toArray(),
          ]]));
          const inspection = actor?.inspect?.();
          const { soulSkill: effect, ...gait } = inspection ?? {};
          return { seconds, moving, splats: actor?.count ?? 0, allocated: !!actor, jointPose,
            ...(inspection ? { gait, soulSkill: effect } : {}),
          };
        },
      };
    },
  };
}

function fantasy(kind: keyof typeof FANTASY_CREATURES, display: Display) {
  return creature(`fantasy-${kind}`, FANTASY_CREATURES[kind], ["异世界生物", "高斯泼溅", "飞行"], display,
    (scope, options) => createFantasyCreature(kind, scope, options));
}

function soulBeast(kind: keyof typeof SOUL_BEASTS, display: Display) {
  return creature(`soul-beast-${kind}`, SOUL_BEASTS[kind], ["魂兽", "高斯泼溅"], display,
    (scope, options) => createSoulBeast(kind, scope, options));
}

export const fantasyCreatureExhibits = [
  fantasy("earwing", {
    activity: "拍耳飞行",
    scale: 20, altitude: 9, height: 21, width: 21, yaw: 2.73, elevation: 22,
  }),
  fantasy("moon-jelly", {
    activity: "脉动悬浮",
    scale: 29, altitude: 18, height: 25, width: 16, yaw: 2.88, elevation: 13,
  }),
  fantasy("cloud-ray", {
    activity: "摆鳍滑翔",
    scale: 21, altitude: 10, height: 19, width: 25, yaw: 2.75, elevation: 33,
  }),
];

export const soulBeastExhibits = [
  soulBeast("man-faced-spider", {
    activity: "警戒待机", scale: 8.6, altitude: 0, height: 11, width: 26, yaw: 0.78, elevation: 10,
  }),
  soulBeast("phoenix-tail-serpent", {
    activity: "抬身摆翼", scale: 11.3, altitude: 0, height: 20, width: 28, yaw: 2.59, elevation: 17,
  }),
  soulBeast("titan-giant-ape", {
    activity: "呼吸巡视", scale: 14.5, altitude: 0, height: 26, width: 32, yaw: 2.78, elevation: 13,
  }),
  soulBeast("azure-bull-python", {
    activity: "抬首巡视", scale: 10, altitude: 0, height: 27, width: 32, yaw: 2.65, elevation: 15,
  }),
  soulBeast("mandala-snake", {
    activity: "吐信摆首", scale: 13, altitude: 0, height: 15, width: 31, yaw: 2.60, elevation: 17,
  }),
  soulBeast("soft-boned-rabbit", {
    activity: "转头抖耳", scale: 15, altitude: 0, height: 27, width: 23, yaw: 2.72, elevation: 13,
  }),
  soulBeast("dark-devilgod-tiger", {
    activity: "展翼甩尾", scale: 10, altitude: 0, height: 23, width: 31, yaw: 2.65, elevation: 14,
  }),
  soulBeast("darkgold-terrorclaw-bear", {
    activity: "呼吸巡视", scale: 11, altitude: 0, height: 28, width: 24, yaw: 2.78, elevation: 13,
  }),
  soulBeast("crypt-demon-spider", {
    activity: "伏地警戒", scale: 11, altitude: 0, height: 10, width: 27, yaw: 2.65, elevation: 16,
  }),
  soulBeast("earth-king-scorpion", {
    activity: "举钳摆尾", scale: 12, altitude: 0, height: 23, width: 32, yaw: 2.70, elevation: 15,
  }),
  soulBeast("pink-empress-scorpion", {
    activity: "毒雾漂浮", scale: 12, altitude: 0, height: 23, width: 32, yaw: 2.70, elevation: 15,
  }),
  soulBeast("ice-jade-emperor-scorpion", {
    activity: "冰钳警戒", scale: 12, altitude: 0, height: 23, width: 32, yaw: 2.70, elevation: 15,
  }),
  soulBeast("skydream-iceworm", {
    activity: "体节蠕动", scale: 13, altitude: 0, height: 13, width: 31, yaw: 2.55, elevation: 16,
  }),
  soulBeast("gale-wolf", {
    activity: "低身巡行", scale: 15, altitude: 0, height: 24, width: 35, yaw: -1.76, elevation: 7,
  }),
];
