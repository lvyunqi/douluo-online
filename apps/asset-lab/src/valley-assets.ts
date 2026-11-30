import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import valleyClips from "./assets/motion/painted-valley-clips.glb?url";

export const valleyNames = [
  "TPose", "Idle", "Idle_LookAround", "Walk", "Walk_Fwd_L", "Walk_Fwd_R", "Walk_L", "Walk_R",
  "Walk_Bwd", "Walk_Bwd_L", "Walk_Bwd_R", "Jog", "Jog_Fwd_L", "Jog_Fwd_R", "Jog_L", "Jog_R",
  "Turn90_L", "Turn90_R", "Turn180_L", "Turn180_R", "Jump_Start", "Jump_Loop", "Jump_Land",
  "AM_Idle", "AM_Idle_To_Walk", "AM_Walk_To_Idle", "Run", "Sprint", "Idle_Tired", "Idle_To_Run",
  "Idle_To_Sprint", "Run_To_Idle", "Sprint_To_Idle",
];

export const valleyBoneCount = 65;
let loading: Promise<GLTF> | undefined;
export function loadValleyClips() {
  return loading ??= import("three/addons/loaders/GLTFLoader.js")
    .then(({ GLTFLoader }) => new GLTFLoader().loadAsync(valleyClips))
    .catch((error: unknown) => {
      loading = undefined;
      throw error;
    });
}
