import { BufferAttribute, BufferGeometry, DynamicDrawUsage, LineBasicMaterial, LineSegments, SRGBColorSpace, Texture } from "three";
import type { ResourceScope } from "@worldforge/web";
import eyeArt from "../../web/src/assets/avatar-eyes.png";
import { AvatarCloth } from "../../web/src/avatar/cloth";
import { femaleAvatarBindPoint, femaleSoleY, fitFemaleAvatar } from "../../web/src/avatar/female-profile";
import { avatarBoneCount, avatarBoneSegmentCount, avatarJoints } from "../../web/src/avatar/motion";
import { AvatarSurface } from "../../web/src/avatar/render";
import { unit } from "../../web/src/hero-motion";
import { type DouluoShared } from "./douluo-catalog";
import { AvatarAtlases } from "./avatar-atlas";
import { valleyBoneCount, valleyClipLabels, loadValleyClips } from "./valley-assets";
import type { ValleyAvatarRig } from "../../web/src/avatar/valley-rig";
import { buildTurnaroundMeshes, turnaroundDefaults, type TurnaroundShape } from "../../web/src/avatar/turnaround-surface";
import { choice, defaults, range, toggle, type Exhibit, type Sample, type Values } from "./contracts";

const eyes = new Image();
eyes.src = eyeArt;

const sculptKeys = ["jaw", "eyes", "cheeks", "chin", "nose", "shoulders", "bust", "waist", "hips", "limbs"] as const;
type SculptKey = typeof sculptKeys[number];
const controls = [
  range("jaw", "下颌宽度", 0, -1, 1, 0.01),
  range("eyes", "眼距", 0, -1, 1, 0.01),
  range("cheeks", "脸颊宽度", 0, -1, 1, 0.01),
  range("chin", "下巴高度", 0, -1, 1, 0.01),
  range("nose", "鼻梁高度", 0, -1, 1, 0.01),
  range("height", "身高", 0, -1, 1, 0.01),
  range("shoulders", "肩宽", 0, -1, 1, 0.01),
  range("bust", "胸围", 0, -1, 1, 0.01),
  range("waist", "腰围", 0, -1, 1, 0.01),
  range("hips", "胯宽", 0, -1, 1, 0.01),
  range("limbs", "四肢围度", 0, -1, 1, 0.01),
  choice("surface", "模型表面", "gaussian", { gaussian: "高斯泼溅", hybrid: "网格与高斯", mesh: "网格对照" }),
  choice("clip", "动作", "Idle", valleyClipLabels),
  range("speed", "播放倍率", 1, 0.25, 2, 0.05),
  toggle("loop", "循环播放", true),
  range("heading", "朝向", 0, -180, 180, 1),
  toggle("bones", "显示关节", false),
];

function sculptValues(values: Values): TurnaroundShape {
  return Object.fromEntries(sculptKeys.map((key) => [key, Number(values[key] ?? 0)])) as TurnaroundShape;
}

export const turnaroundAvatar: Exhibit<DouluoShared> = {
  id: "avatar-turnaround-gaussian",
  name: "三视图素体 · 高斯塑形",
  category: "角色",
  description: "依据正、侧、背三视图重新制作的独立二次元素体。身体轮廓和五官按绑定空间建模，可捏脸、调身材并预览 Painted Valley 骨骼动作。",
  tags: ["三视图重建", "高斯泼溅", "捏脸", "捏身材", "骨骼动画"],
  height: 20.4,
  width: 15,
  viewElevation: 8,
  controls,
  liveControls: true,

  mount({ scene, scope, assetScope = scope, clothProfile, redraw }, x, z) {
    const ink = assetScope.own(new Texture(eyes));
    ink.colorSpace = SRGBColorSpace;
    ink.needsUpdate = true;
    const atlases = new AvatarAtlases(assetScope);
    const matrices = new Float32Array(avatarBoneCount * 16);
    const cloth = scope.own(new AvatarCloth(matrices, femaleAvatarBindPoint, fitFemaleAvatar, clothProfile));
    const built = buildTurnaroundMeshes(turnaroundDefaults);
    let shell = built.shell;
    let face = built.face;
    const avatar = scope.own(new AvatarSurface(matrices, face, ink, atlases.uniforms, cloth, unit));
    avatar.setParts(shell, built.tips);
    avatar.group.position.set(x, 0, z);
    avatar.group.visible = false;

    const bonePoints = new Float32Array(avatarBoneSegmentCount * 6);
    const boneAttribute = new BufferAttribute(bonePoints, 3).setUsage(DynamicDrawUsage);
    const skeleton = new LineSegments(
      scope.own(new BufferGeometry().setAttribute("position", boneAttribute)),
      scope.own(new LineBasicMaterial({ color: "#f3ddac", depthTest: false, depthWrite: false })),
    );
    skeleton.frustumCulled = false;
    skeleton.visible = false;
    skeleton.renderOrder = 6;
    avatar.group.add(skeleton);
    scene.add(avatar.group);

    let settings = defaults(controls);
    let imported: ValleyAvatarRig | undefined;
    let status = "未加载";
    let disposed = false;
    let lastSample: Sample = { seconds: 0, dt: 0, reset: true };
    let rebuilds = 1;
    scope.defer(() => {
      disposed = true;
      imported?.dispose();
      shell.dispose();
      face.dispose();
    });

    function sample(next: Sample) {
      lastSample = next;
      if (!imported) return;
      imported.sample(
        String(settings.clip), next.seconds, next.dt, Number(settings.speed), Number(settings.heading) * Math.PI / 180,
        settings.loop === true, next.reset, 0.65,
      );
      avatar.group.rotation.y = imported.yaw;
      avatar.updatePose(matrices);
      cloth.sample(next.seconds, 0.65, next.dt, next.reset || next.paused === true, imported.yaw, 0);
      avatar.group.position.y = imported.floorCorrection + femaleSoleY * unit * (1 - avatar.group.scale.y);
      if (skeleton.visible) {
        imported.writeBoneSegments(bonePoints);
        boneAttribute.needsUpdate = true;
      }
    }

    return {
      select() {
        if (imported || status === "加载中") return;
        status = "加载中";
        return loadValleyClips().then(({ scene: source, animations }) => import("../../web/src/avatar/valley-rig")
          .then(({ ValleyAvatarRig }) => {
            if (disposed) return;
            imported = new ValleyAvatarRig(source, animations, matrices);
            if (imported.boneCount !== valleyBoneCount) throw new Error("Painted Valley 骨架关节数不匹配");
            sample({ ...lastSample, dt: 0, reset: true });
            avatar.group.visible = true;
            status = "就绪";
          }))
          .catch((error: unknown) => {
            status = error instanceof Error ? error.message : "骨骼加载失败";
          }).finally(() => { if (!disposed) redraw(); });
      },

      apply(values, patch = values) {
        settings = values;
        avatar.group.scale.y = 1 + Number(values.height) * 0.12;
        avatar.shell.visible = values.surface !== "gaussian";
        avatar.face.visible = values.surface !== "gaussian";
        avatar.accents.visible = values.surface !== "mesh";
        avatar.shape.set(0, 0);
        avatar.sculpt.set(0, 0, 0);
        skeleton.visible = values.bones === true;

        const shapeChanged = sculptKeys.some((key) => patch[key] !== undefined);
        if (shapeChanged) {
          const next = buildTurnaroundMeshes(sculptValues(values));
          const oldShell = shell, oldFace = face;
          shell = next.shell;
          face = next.face;
          avatar.face.geometry = face;
          avatar.setParts(shell, next.tips);
          oldShell.dispose();
          oldFace.dispose();
          rebuilds++;
          sample({ ...lastSample, dt: 0, reset: false });
        }
      },

      sample,
      inspect: () => ({
        status,
        bodyProfile: "three-view-anime",
        bones: imported?.boneCount ?? valleyBoneCount,
        joints: avatarBoneCount,
        skinning: "dual-quaternion",
        clip: imported?.clip ?? String(settings.clip),
        clipTime: imported?.time ?? 0,
        heightScale: avatar.group.scale.y,
        surface: String(settings.surface),
        rebuilds,
        triangles: ((avatar.shell.geometry.index?.count ?? 0) + (avatar.face.geometry.index?.count ?? 0)) / 3,
        splats: avatar.accents.visible ? avatar.accents.geometry.instanceCount : 0,
        faceVertices: avatar.face.geometry.attributes.position.count,
      }),
    };
  },
};
