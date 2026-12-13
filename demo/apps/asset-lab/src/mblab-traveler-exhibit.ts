import { Group, MathUtils } from "three";
import { ResourceScope } from "@worldforge/web";
import { AvatarGaitPreview, gaitControls } from "./avatar-gait";
import { choice, defaults, range, type Exhibit, type Sample } from "./contracts";
import type { DouluoShared } from "./douluo-catalog";
import { ValleyLocomotion } from "../../web/src/avatar/valley-gait";
import { characterHeight, createCharacter, prepareCharacter } from "../../../../apps/web/src/character/avatar.js";
import { footwear, skinTones } from "../../../../apps/web/src/character/appearance.js";
import { loadW630Hair, w630Options } from "./w630-hair";

const height = 19;
const units = characterHeight / height;
const controls = [
  choice("skin", "肤色", "peach", Object.fromEntries(Object.entries(skinTones).map(([id, tone]) => [id, tone.name]))),
  choice("shoes", "鞋履", "o6106", Object.fromEntries(Object.entries(footwear).map(([id, style]) => [id, style.name]))),
  choice("hair", "发型", "original", w630Options),
  ...gaitControls.map(control => control.key === "movement" && control.type === "select"
    ? { ...control, options: { ...control.options, motionRoom: "走跑、起停与左右转" } } : control),
  range("heading", "朝向", 12, -180, 180, 1),
];

// Hold the character at the centre of the exhibit while driving the same mixer
// with the sequence of inputs used by the game.
const route = [
  { until: .35, strength: 0, heading: 0 },
  { until: 1.62, strength: .49, heading: 0 },
  { until: 2.08, strength: .49, heading: 54 },
  { until: 2.55, strength: .49, heading: 27 },
  { until: 2.85, strength: 0, heading: 27 },
  { until: 3.95, strength: .49, heading: 27 },
  { until: 4.88, strength: 0, heading: 27 },
  { until: 5.61, strength: 0, heading: -63 },
  { until: 6.34, strength: 0, heading: 27 },
  { until: 7.52, strength: 1, heading: 27 },
  { until: 8.5, strength: 0, heading: 27 },
];

export const mblabTravelerExhibit: Exhibit<DouluoShared> = {
  id: "mblab-traveler", name: "游戏主角 · 日漫素体", category: "角色",
  description: "东门本地主角的日漫女体与 O7218 制服。可切换肤色、鞋履并检查走跑、起停、转向和跳跃。",
  tags: ["MB-Lab", "主角", "走跑", "跳跃"], height, width: 18, viewElevation: 8, portraitHeight: height * .85,
  controls, liveControls: true,
  mount(context, x, z) {
    const { scene, scope, redraw } = context;
    const preview = new AvatarGaitPreview(context, x, z, units);
    const display = new Group();
    scene.add(display);
    let status = "待加载", removed = false;
    let avatar: ReturnType<typeof createCharacter> | undefined;
    let settings = defaults(controls);
    let hairScope: ResourceScope | undefined;
    let hairRequest = 0, hairTriangles = 0, hairStatus = "就绪";
    let frame: Sample = { seconds: 0, dt: 0, reset: true };
    const routeGait = new ValleyLocomotion();
    let routeTime = 0, routeYaw = 0, routeReset = true;

    function sample(next: Sample) {
      frame = next;
      if (!avatar) return;
      if (settings.movement === "motionRoom") {
        routeTime += next.dt;
        const reset = routeReset || next.reset || routeTime >= route.at(-1)!.until;
        const start = MathUtils.degToRad(Number(settings.heading));
        if (reset) {
          routeReset = false;
          routeTime = 0;
          routeYaw = start;
        }
        const { strength, heading } = route.find(cue => routeTime < cue.until)!;
        const target = start + MathUtils.degToRad(heading);
        const turn = avatar.turnInPlace(routeYaw, target, next.dt, !reset && strength === 0, true);
        routeYaw = turn ?? MathUtils.damp(routeYaw, target, 12, next.dt);
        const pose = routeGait.update(next.dt, routeGait.movementPace(strength) * 5 * next.dt, strength, reset);
        pose.yaw = routeYaw;
        display.position.set(x, 0, z);
        display.rotation.y = routeYaw;
        avatar.sample({ ...next, reset, locomotionPose: pose });
        return;
      }
      const pose = preview.sample(next);
      display.position.set(pose.rootX / units, pose.rootY / units, pose.rootZ / units);
      display.rotation.y = pose.yaw;
      avatar.sample({ ...next, locomotionPose: pose });
    }

    const appearance = () => ({ skin: settings.skin, shoes: settings.shoes });

    async function updateHair(style: string) {
      if (!avatar) return;
      const request = ++hairRequest;
      if (style === "original") {
        avatar.setHair("original", null, undefined);
        hairScope?.dispose();
        hairScope = undefined;
        hairTriangles = 0;
        hairStatus = "就绪";
        redraw();
        return;
      }
      hairStatus = "加载中";
      const next = new ResourceScope();
      try {
        const { scene, triangles, rootColor } = await loadW630Hair(style, next);
        if (removed || request !== hairRequest) return;
        avatar.setHair(style, scene, rootColor);
        hairScope?.dispose();
        hairScope = next;
        hairTriangles = triangles;
        hairStatus = "就绪";
      } catch {
        if (!removed && request === hairRequest) hairStatus = "发型加载失败，请确认已导入 W630 文件";
      } finally {
        if (hairScope !== next) next.dispose();
        if (!removed && request === hairRequest) redraw();
      }
    }

    scope.defer(() => { removed = true; hairScope?.dispose(); display.removeFromParent(); });
    return {
      contactAnchor: display,
      async select() {
        if (avatar || status === "加载中") return;
        status = "加载中";
        try {
          const asset = await prepareCharacter();
          if (removed) return;
          avatar = createCharacter(asset, scope, appearance());
          display.add(avatar.model);
          display.scale.setScalar(1 / units);
          if (settings.movement !== "motionRoom") preview.apply(settings);
          sample({ ...frame, dt: 0, reset: true });
          if (settings.hair && settings.hair !== "original") void updateHair(String(settings.hair));
        } catch (error) {
          if (!avatar) status = error instanceof Error ? error.message : "主角加载失败";
        } finally {
          if (!removed) redraw();
        }
      },
      apply(values) {
        const hairChanged = values.hair !== settings.hair;
        routeReset ||= values.movement !== settings.movement || values.heading !== settings.heading;
        settings = { ...values };
        if (values.movement !== "motionRoom") preview.apply(values);
        avatar?.apply(appearance());
        if (hairChanged) void updateHair(String(values.hair));
      },
      sample,
      inspect() {
        const gait = settings.movement === "motionRoom"
          ? { gaitMode: routeGait.pose.mode, gaitHeading: MathUtils.radToDeg(routeYaw), gaitSeconds: routeTime }
          : preview.inspect();
        return { status, ...gait, ...avatar?.inspect(),
          ...(import.meta.env.DEV ? { hairStatus, hairTriangles } : {}) };
      },
    };
  },
};
