import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import valleyClips from "./assets/motion/painted-valley-clips.glb?url";

export const valleyClipLabels = {
  TPose: "T 字姿势",
  Idle: "待机",
  Idle_LookAround: "环顾四周",
  Walk: "向前走",
  Walk_Fwd_L: "向左前走",
  Walk_Fwd_R: "向右前走",
  Walk_L: "向左横走",
  Walk_R: "向右横走",
  Walk_Bwd: "后退",
  Walk_Bwd_L: "向左后退",
  Walk_Bwd_R: "向右后退",
  Jog: "慢跑",
  Jog_Fwd_L: "向左前慢跑",
  Jog_Fwd_R: "向右前慢跑",
  Jog_L: "向左横跑",
  Jog_R: "向右横跑",
  Turn90_L: "左转 90°",
  Turn90_R: "右转 90°",
  Turn180_L: "左转 180°",
  Turn180_R: "右转 180°",
  Jump_Start: "起跳",
  Jump_Loop: "跳跃滞空",
  Jump_Land: "跳跃落地",
  AM_Idle: "直立待机",
  AM_Idle_To_Walk: "待机转行走",
  AM_Walk_To_Idle: "行走转待机",
  Run: "奔跑",
  Sprint: "冲刺",
  Idle_Tired: "疲惫待机",
  Idle_To_Run: "待机转奔跑",
  Idle_To_Sprint: "待机转冲刺",
  Run_To_Idle: "奔跑转待机",
  Sprint_To_Idle: "冲刺转待机",
};

export const valleyBoneCount = 65;
let loading: Promise<GLTF> | undefined;
export function loadValleyClips(readBytes?: (url: string) => Promise<ArrayBuffer>) {
  return loading ??= import("three/addons/loaders/GLTFLoader.js")
    .then(async ({ GLTFLoader }) => {
      const loader = new GLTFLoader();
      if (!readBytes) return loader.loadAsync(valleyClips);
      const url = new URL(valleyClips, location.href);
      return loader.parseAsync(await readBytes(url.href), new URL(".", url).href);
    })
    .catch((error: unknown) => {
      loading = undefined;
      throw error;
    });
}
