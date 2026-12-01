import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import actionsUrl from "./assets/motion/majo-elaina-actions.glb?url";

export const elainaPreviewClipLabels = {
  Idle_Loop: "待机",
  Walk_Loop: "行走",
  Jog_Fwd_Loop: "跑步",
  Sprint_Loop: "冲刺",
  Jump_Start: "起跳",
  Jump_Loop: "滞空",
  Jump_Land: "落地",
  Cast_Fire: "火魔法施法",
};

export const defaultElainaClip = "Idle_Loop";

let loading: Promise<GLTF> | undefined;
export function loadElainaActions() {
  return loading ??= import("three/addons/loaders/GLTFLoader.js")
    .then(({ GLTFLoader }) => new GLTFLoader().loadAsync(actionsUrl))
    .catch((error: unknown) => {
      loading = undefined;
      throw error;
    });
}
