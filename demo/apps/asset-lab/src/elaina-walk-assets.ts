import type { AnimationClip } from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import walkUrl from "./assets/motion/elaina-motion-room-walk.glb?url";
import { elainaMotion, loadElainaActionFile } from "./elaina-assets";

export const elainaWalkClipLabels = {
  Female_Start_Walking: "起步",
  Female_Walk: "循环行走",
  Female_Stop_Walking: "停步",
  Female_Stop_And_Start_Walking: "停后再起步",
};

type ReadBytes = (url: string) => Promise<ArrayBuffer>;
let loading: Promise<GLTF> | undefined;
export function loadElainaWalkActions(readBytes?: ReadBytes) {
  return loading ??= loadElainaActionFile(walkUrl, readBytes).catch((error: unknown) => {
    loading = undefined;
    throw error;
  });
}

const libraries = new WeakMap<GLTF, Promise<ReadonlyMap<string, AnimationClip>>>();
export const elainaWalkMotion = {
  labels: elainaWalkClipLabels,
  load(valley: GLTF, readBytes?: ReadBytes) {
    let result = libraries.get(valley);
    if (!result) {
      result = Promise.all([elainaMotion.load(valley, readBytes), loadElainaWalkActions(readBytes), import("./elaina-retarget")])
        .then(([original, walks, { retargetElaina }]) => new Map([
          ...original, ...retargetElaina(valley, walks.animations, Object.keys(elainaWalkClipLabels)),
        ]))
        .catch((error: unknown) => {
          libraries.delete(valley);
          throw error;
        });
      libraries.set(valley, result);
    }
    return result;
  },
};
