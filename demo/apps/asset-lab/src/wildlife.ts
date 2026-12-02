import { SceneSlot } from "@worldforge/web";
import type { Object3D } from "three";
import { butterflyVariants, createWildlifeModels, rabbitLift } from "../../../../apps/web/src/world/wildlife-models.js";
import { choice, type Exhibit, type MountContext } from "./contracts";
import type { DouluoShared } from "./douluo-catalog";
import { createGaussianButterfly } from "./wildlife-gaussian";

type Kind = "butterfly" | "bird" | "rabbit";
const modelLibraries = new WeakMap<MountContext<DouluoShared>["scope"], ReturnType<typeof createWildlifeModels>>();
const butterflyColors = Object.fromEntries(butterflyVariants.map(({ id, name }) => [id, name]));

function animal(kind: Kind, name: string, description: string, activity: string, scale: number,
  floor: number, height: number, width: number): Exhibit<DouluoShared> {
  return {
    id: `wildlife-${kind}`, name, description, height, width, viewElevation: kind === "butterfly" ? 42 : height * 0.85,
    category: "生物", tags: ["程序化模型", "场景小动物"],
    controls: [
      choice("motion", "动作", "active", { active: activity, rest: "静息姿态" }),
      ...(kind === "butterfly" ? [
        choice("palette", "蝶翼配色", butterflyVariants[0].id, butterflyColors),
        choice("surface", "渲染", "mesh", { mesh: "轻量网格", splats: "高斯泼溅" }),
      ] : []),
    ],
    mount({ scene, scope, beforeDraw }, x, z) {
      const make = modelLibraries.get(scope) ?? createWildlifeModels(scope);
      modelLibraries.set(scope, make);
      function mountAnimal(variant: number) {
        const { object, pose } = make(kind, variant);
        object.position.set(x, floor, z);
        object.rotation.y = Math.PI * 0.68;
        object.scale.setScalar(scale);
        const parts: Object3D[] = [];
        object.traverse((part: Object3D) => parts.push(part));
        scene.add(object);
        return { object, pose, parts };
      }
      let variant = 0;
      let actor = mountAnimal(variant);
      const gaussianSlot = kind === "butterfly" ? new SceneSlot<number>() : undefined;
      let gaussian: ReturnType<typeof createGaussianButterfly> | undefined;
      let useSplats = false;
      let moving = true, seconds = 0;
      scope.defer(() => {
        gaussianSlot?.clear();
        actor.object.removeFromParent();
      });
      if (gaussianSlot) beforeDraw((camera) => gaussian?.update(camera, seconds));
      function applyPose() {
        actor.object.position.y = floor + (kind === "rabbit" && moving ? rabbitLift(seconds) * scale : 0);
        actor.pose(seconds, moving);
      }
      return {
        apply(values) {
          moving = values.motion === "active";
          if (gaussianSlot) {
            const next = butterflyVariants.findIndex(({ id }) => id === values.palette);
            if (next !== variant) {
              gaussianSlot.clear();
              actor.object.removeFromParent();
              actor = mountAnimal(next);
              variant = next;
            }
            useSplats = values.surface === "splats";
            if (useSplats) gaussianSlot.enter(variant, (splatScope) => {
              const batch = createGaussianButterfly(actor.object, splatScope);
              gaussian = batch;
              splatScope.defer(() => {
                batch.setVisible(false);
                gaussian = undefined;
              });
            });
            gaussian?.setVisible(useSplats);
          }
          applyPose();
        },
        sample(frame) { seconds = frame.seconds; applyPose(); },
        inspect() {
          const angles = actor.parts.map(({ rotation }) => [rotation.x, rotation.y, rotation.z]);
          return {
            seconds, moving, height: actor.object.position.y, angles, splats: useSplats ? gaussian?.count : 0,
            ...(kind === "butterfly" ? { palette: butterflyVariants[variant].id } : {}),
          };
        },
      };
    },
  };
}

export const wildlifeExhibits = [
  animal("butterfly", "林蝶", "切换蝶翼配色，逐帧对比轻量网格和高斯泼溅。", "振翅", 49, 7, 14, 21),
  animal("bird", "山燕", "查看燕尾、翼尖和身体的拍翅姿态。", "拍翅与滑翔", 25, 9, 16, 22),
  animal("rabbit", "野兔", "查看野兔落地、蹬腿和收拢后腿的姿态。", "跳跃", 31, 0.3, 14, 21),
];
