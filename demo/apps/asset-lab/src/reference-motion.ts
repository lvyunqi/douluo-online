import {
  AnimationClip, AnimationMixer, Box3, Group, LoopOnce, LoopRepeat, MeshToonMaterial,
  SkeletonHelper, Vector3, type AnimationAction, type Object3D, type SkinnedMesh,
} from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { choice, defaults, range, toggle, type Exhibit, type Sample } from "./contracts";
import type { DouluoShared } from "./douluo-catalog";
import valleyBody from "./assets/motion/painted-valley-body.glb?url";
import robot from "./assets/motion/robot-expressive.glb?url";
import { loadValleyClips, valleyClipLabels } from "./valley-assets";
const robotClipLabels = {
  Dance: "跳舞",
  Death: "死亡倒地",
  Idle: "待机",
  Jump: "跳跃",
  No: "摇头",
  Punch: "出拳",
  Running: "奔跑",
  Sitting: "坐下",
  Standing: "起身",
  ThumbsUp: "竖拇指",
  Walking: "行走",
  WalkJump: "行进中跳跃",
  Wave: "挥手",
  Yes: "点头",
};
const valleyPalette = ["#593b2e", "#432b2b", "#44312b", "#a79d7f", "#c68a63", "#543726", "#50392c"];
const fadeSeconds = 0.18;

type Reference = {
  id: string;
  name: string;
  description: string;
  body: string;
  sourceClips?: () => Promise<GLTF>;
  clipLabels: Record<string, string>;
};

function disposeScene(root: Object3D) {
  const resources = new Set<{ dispose(): void }>();
  root.traverse((node) => {
    const mesh = node as SkinnedMesh;
    if (!mesh.isMesh) return;
    resources.add(mesh.geometry);
    if (mesh.isSkinnedMesh) resources.add(mesh.skeleton);
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) resources.add(material);
  });
  for (const resource of resources) resource.dispose();
}

function referenceExhibit(ref: Reference): Exhibit<DouluoShared> {
  const controls = [
    choice("clip", "原版动作", "Idle", ref.clipLabels),
    range("speed", "播放倍率", 1, 0.25, 2, 0.05),
    range("heading", "朝向", 12, -180, 180, 1),
    toggle("bones", "显示骨骼", false),
    ...(ref.sourceClips ? [toggle("inPlace", "固定地面位置", true)] : []),
    toggle("loop", "循环播放", true),
  ];
  return {
    id: ref.id, name: ref.name, category: "角色", description: ref.description,
    tags: ["原版动作", "骨架", "GLB"], height: 21, width: 23, viewElevation: 15,
    controls, liveControls: true,
    mount({ scene, scope, redraw }, x, z) {
      const group = new Group();
      group.position.set(x, 0, z);
      scene.add(group);
      let status = "未加载";
      let disposed = false;
      let values = defaults(controls);
      let lastTime = 0;
      let model: GLTF | undefined;
      let helper: SkeletonHelper | undefined;
      let mixer: AnimationMixer | undefined;
      let sourceBones = 0;
      const clips = new Map<string, [AnimationClip, AnimationClip]>();
      let playing: AnimationAction | undefined;
      let outgoing: AnimationAction | undefined;
      let fadeLeft = 0;
      scope.defer(() => {
        disposed = true;
        mixer?.stopAllAction();
        if (model) {
          mixer?.uncacheRoot(model.scene);
          disposeScene(model.scene);
        }
        helper?.dispose();
      });

      function sample({ seconds, dt, reset, paused }: Sample) {
        lastTime = seconds;
        if (!mixer) return;
        const variants = clips.get(String(values.clip))!;
        const animation = variants[values.inPlace ? 1 : 0];
        const speed = Number(values.speed);
        const changed = animation !== playing?.getClip();
        const loop = values.loop as boolean;
        if (reset || (paused && changed)) {
          mixer.stopAllAction();
          outgoing = undefined;
          playing = undefined;
        }
        if (!playing || changed) {
          const previous = playing;
          if (outgoing) outgoing.stop();
          outgoing = previous;
          playing = mixer.clipAction(animation).reset().play();
          if (previous) {
            // Match cycle phase for locomotion clips of different durations.
            const moves = /^(Walk(?:_|ing|$)|Jog(?:_|$)|Run(?:ning|$)|Sprint$)/;
            const old = previous.getClip();
            if (moves.test(old.name) && moves.test(animation.name)) playing.time = previous.time / old.duration * animation.duration;
            previous.fadeOut(fadeSeconds);
            playing.fadeIn(fadeSeconds);
            fadeLeft = fadeSeconds;
          } else playing.time = loop ? (seconds * speed) % animation.duration : Math.min(seconds * speed, animation.duration);
        }
        playing.setLoop(loop ? LoopRepeat : LoopOnce, Infinity);
        playing.clampWhenFinished = true;
        playing.setEffectiveTimeScale(speed);
        if (outgoing && dt > 0 && (fadeLeft -= dt) <= 0) {
          outgoing.stop();
          outgoing = undefined;
        }
        mixer.update(dt);
      }

      async function load() {
        status = "加载中";
        let body: GLTF | undefined;
        try {
          const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
          const loader = new GLTFLoader();
          const files = await Promise.allSettled([
            loader.loadAsync(ref.body),
            ref.sourceClips?.(),
          ]);
          if (files[0].status === "fulfilled") body = files[0].value;
          if (!body || files[1].status === "rejected") throw new Error("参考模型或动作文件加载失败");
          if (disposed) { disposeScene(body.scene); return; }
          const animations = files[1].value?.animations ?? body.animations;
          const bounds = new Box3().setFromObject(body.scene);
          const scale = 19 / bounds.getSize(new Vector3()).y;
          const base = new Group();
          base.scale.setScalar(scale);
          base.position.y = -bounds.min.y * scale;
          base.add(body.scene);
          const palette = new Map<string, MeshToonMaterial>();
          const original = new Set<{ dispose(): void }>();
          const bones = new Set<Object3D>();
          body.scene.traverse((node) => {
            const mesh = node as SkinnedMesh;
            if (!mesh.isSkinnedMesh) return;
            mesh.frustumCulled = false;
            for (const bone of mesh.skeleton.bones) bones.add(bone);
            if (!ref.sourceClips || Array.isArray(mesh.material)) return;
            const prior = mesh.material;
            let paint = palette.get(prior.name);
            if (!paint) {
              paint = new MeshToonMaterial({ color: valleyPalette[palette.size % valleyPalette.length] });
              palette.set(prior.name, paint);
            }
            original.add(prior);
            mesh.material = paint;
          });
          for (const material of original) material.dispose();
          sourceBones = bones.size;
          for (const clip of animations) {
            const stationary = ref.sourceClips
              ? new AnimationClip(clip.name, clip.duration, clip.tracks.filter((track) => track.name !== "root.position"))
              : clip;
            clips.set(clip.name, [clip, stationary]);
          }
          if (Object.keys(ref.clipLabels).some((name) => !clips.has(name))) throw new Error("原版动作清单不完整");
          mixer = new AnimationMixer(body.scene);
          helper = new SkeletonHelper(body.scene);
          helper.frustumCulled = false;
          for (const material of Array.isArray(helper.material) ? helper.material : [helper.material]) {
            material.depthTest = false;
          }
          helper.renderOrder = 6;
          // SkeletonHelper uses the root's world matrix, so it belongs to the scene.
          scene.add(helper);
          helper.visible = values.bones === true;
          group.add(base);
          model = body;
          status = "就绪";
          sample({ seconds: lastTime, dt: 0, reset: true });
        } catch (error) {
          if (body && !model) disposeScene(body.scene);
          if (!disposed) status = error instanceof Error ? error.message : "加载失败";
        } finally {
          if (!disposed) redraw();
        }
      }

      return {
        select() { if (!model && status !== "加载中") void load(); },
        apply(settings) {
          values = settings;
          group.rotation.y = Number(values.heading) * Math.PI / 180;
          if (helper) helper.visible = values.bones === true;
        },
        sample,
        inspect: () => ({
          status, clips: clips.size, bones: sourceBones, clip: playing?.getClip().name ?? String(values.clip),
          clipTime: playing?.time ?? 0, duration: playing?.getClip().duration ?? 0,
        }),
      };
    },
  };
}

export const paintedValleyRig = referenceExhibit({
  id: "painted-valley-rig", name: "Painted Valley · 原版骨骼", body: valleyBody, sourceClips: loadValleyClips, clipLabels: valleyClipLabels,
  description: "65 个原版关节，33 段动作。",
});
export const raeaRobotRig = referenceExhibit({
  id: "raea-robot-rig", name: "Raea · RobotExpressive", body: robot, clipLabels: robotClipLabels,
  description: "Raea 动画示例，43 个关节，14 段动作。",
});
