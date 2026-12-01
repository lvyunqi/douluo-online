import { AnimationClip, AnimationMixer, Quaternion, Vector3, type Object3D } from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { elainaPreviewClipLabels, loadElainaActions } from "./elaina-assets";

const vroidToValley = new Map([
  ["J_Bip_C_Hips", "pelvis"],
  ["J_Bip_C_Spine", "spine_01"],
  ["J_Bip_C_Chest", "spine_02"],
  ["J_Bip_C_UpperChest", "spine_03"],
  ["J_Bip_C_Neck", "neck_01"],
  ["J_Bip_C_Head", "Head"],
]);
const limbs = {
  Shoulder: "clavicle", UpperArm: "upperarm", LowerArm: "lowerarm", Hand: "hand",
  UpperLeg: "thigh", LowerLeg: "calf", Foot: "foot", ToeBase: "ball",
};
const fingers = { Index: "index", Middle: "middle", Ring: "ring", Little: "pinky", Thumb: "thumb" };
for (const side of ["L", "R"]) {
  const suffix = side.toLowerCase();
  for (const [source, target] of Object.entries(limbs)) {
    vroidToValley.set(`J_Bip_${side}_${source}`, `${target}_${suffix}`);
  }
  for (const [source, target] of Object.entries(fingers)) {
    for (let index = 1; index <= 3; index++) {
      vroidToValley.set(`J_Bip_${side}_${source}${index}`, `${target}_0${index}_${suffix}`);
    }
  }
}

// The bundled extract preserves animation samples but flattens its named nodes.
// In the pinned upstream anim_ual/anim_miko rigs these humanoid bind axes are
// identity (+Y up, +Z forward). The offsets are in the same source space.
const vroidHip = new Vector3(-0.000317650852, 0.887407, 0.00549083766);
const vroidThighToAnkle = Math.hypot(-0.028779285434, -0.7208233631, -0.025849508);

function requireJoint(root: Object3D, name: string) {
  const joint = root.getObjectByName(name);
  if (!joint) throw new Error(`Painted Valley 缺少关节 ${name}`);
  return joint;
}

export async function loadRetargetedElaina(valley: GLTF) {
  const { animations } = await loadElainaActions();
  const tPose = valley.animations.find(({ name }) => name === "TPose");
  if (!tPose) throw new Error("Painted Valley 缺少 T 字参考姿势");
  const reference = valley.scene.clone(true);
  const mixer = new AnimationMixer(reference);
  mixer.clipAction(tPose).play();
  mixer.update(0);
  reference.updateMatrixWorld(true);

  const frames = new Map([...vroidToValley].map(([source, target]) => {
    const joint = requireJoint(reference, target);
    return [source, {
      target,
      parentInverse: joint.parent!.getWorldQuaternion(new Quaternion()).invert(),
      bind: joint.getWorldQuaternion(new Quaternion()),
    }] as const;
  }));
  const hips = requireJoint(reference, "pelvis").position.clone();
  const hipParent = frames.get("J_Bip_C_Hips")!.parentInverse;
  const thigh = requireJoint(reference, "thigh_l").getWorldPosition(new Vector3());
  const ankle = requireJoint(reference, "foot_l").getWorldPosition(new Vector3());
  const scale = thigh.distanceTo(ankle) / vroidThighToAnkle;
  mixer.stopAllAction();
  mixer.uncacheRoot(reference);

  const rotation = new Quaternion();
  const position = new Vector3();
  const clips = new Map<string, AnimationClip>();
  for (const name of Object.keys(elainaPreviewClipLabels)) {
    const original = animations.find((clip) => clip.name === name);
    if (!original) throw new Error(`伊蕾娜动作缺失：${name}`);
    const tracks = original.tracks.flatMap((track) => {
      const [source, property] = track.name.split(".");
      const frame = frames.get(source);
      if (!frame) return [];
      const mapped = track.clone();
      mapped.name = `${frame.target}.${property}`;
      if (property === "quaternion" && mapped.getValueSize() === 4) {
        // Source samples rotate in a common bind frame. Express that rotation
        // between the target parent and joint, each with its own bind axes.
        for (let at = 0; at < mapped.values.length; at += 4) {
          rotation.fromArray(mapped.values, at).premultiply(frame.parentInverse)
            .multiply(frame.bind).normalize().toArray(mapped.values, at);
        }
      } else if (source === "J_Bip_C_Hips" && property === "position" && mapped.getValueSize() === 3) {
        for (let at = 0; at < mapped.values.length; at += 3) {
          position.fromArray(mapped.values, at).sub(vroidHip).multiplyScalar(scale)
            .applyQuaternion(hipParent).add(hips).toArray(mapped.values, at);
        }
      } else throw new Error(`伊蕾娜动作轨道格式不匹配：${track.name}`);
      return [mapped];
    });
    if (tracks.length !== frames.size + 1) throw new Error(`伊蕾娜动作缺少人体关节轨道：${name}`);
    clips.set(name, new AnimationClip(name, original.duration, tracks));
  }
  return clips;
}
