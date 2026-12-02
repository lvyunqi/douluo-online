import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import type { AnimationClip } from "three";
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
type ReadBytes = (url: string) => Promise<ArrayBuffer>;
export async function loadElainaActionFile(assetUrl: string, readBytes?: ReadBytes) {
  const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
  const loader = new GLTFLoader();
  if (!readBytes) return loader.loadAsync(assetUrl);
  const url = new URL(assetUrl, location.href);
  return loader.parseAsync(await readBytes(url.href), new URL(".", url).href);
}

export function loadElainaActions(readBytes?: ReadBytes) {
  return loading ??= loadElainaActionFile(actionsUrl, readBytes)
    .catch((error: unknown) => {
      loading = undefined;
      throw error;
    });
}

const retargeted = new WeakMap<GLTF, Promise<ReadonlyMap<string, AnimationClip>>>();
export const elainaMotion = {
  labels: elainaPreviewClipLabels,
  defaultClip: defaultElainaClip,
  load(valley: GLTF, readBytes?: ReadBytes) {
    let result = retargeted.get(valley);
    if (!result) {
      result = Promise.all([import("./elaina-retarget"), loadElainaActions(readBytes)])
        .then(([{ retargetElaina }, { animations }]) => retargetElaina(valley, animations))
        .catch((error: unknown) => {
          retargeted.delete(valley);
          throw error;
        });
      retargeted.set(valley, result);
    }
    return result;
  },
};
