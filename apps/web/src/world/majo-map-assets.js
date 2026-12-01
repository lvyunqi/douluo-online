import { Box3, SRGBColorSpace, TextureLoader, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import manifest from "../reference/majo-world/manifest.json";
import bounds from "./majo-asset-bounds.json";
import { downloadAsset } from "./asset-download.js";
import { isStartupMajoAsset, rowingBoatId } from "./majo-asset-policy.js";

export async function loadMapAssets(onRetry) {
  const loader = new GLTFLoader();
  const textures = new TextureLoader();
  const models = new Map(), maps = new Map();
  const base = `${import.meta.env.BASE_URL}majo-world/`;
  const startup = Object.entries(manifest).filter(([id, { type }]) => isStartupMajoAsset(id, type, bounds));
  let next = 0;
  let retries = 0;
  let optionalState = "waiting";

  async function load(id, { file, type }, onRetry) {
    const url = new URL(base + file, location.href);
    const bytes = await downloadAsset(url, () => {
      retries++;
      onRetry?.();
    });
    if (type === "model") {
      const { scene } = await loader.parseAsync(bytes, new URL(".", url).href);
      models.set(id, scene);
    } else {
      const objectUrl = URL.createObjectURL(new Blob([bytes]));
      try {
        const texture = await textures.loadAsync(objectUrl);
        texture.colorSpace = SRGBColorSpace;
        maps.set(id, texture);
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    }
  }

  async function worker() {
    for (let i; (i = next++) < startup.length;)
      await load(...startup[i], onRetry);
  }

  await Promise.all(Array.from({ length: 6 }, worker));

  let resolveDecorations;
  const decorations = new Promise((resolve) => { resolveDecorations = resolve; });
  const model = (id) => models.get(id)?.clone(true);
  return {
    raw: (id) => models.get(id),
    ready: (id) => models.has(id),
    model,
    texture: (id) => maps.get(id),
    info: (id) => manifest[id],
    bounds(id) {
      const box = bounds[id];
      if (box) return new Box3(new Vector3(...box.slice(0, 3)), new Vector3(...box.slice(3)));
    },
    rowingBoat() { return decorations.then(() => model(rowingBoatId)); },
    startDecorations() {
      if (optionalState !== "waiting") return;
      optionalState = "loading";
      void load(rowingBoatId, manifest[rowingBoatId]).then(() => {
        models.get(rowingBoatId).traverse((object) => {
          if (object.geometry) object.geometry.userData.shared = true;
        });
        optionalState = "ready";
      }, () => { optionalState = "unavailable"; }).finally(resolveDecorations);
    },
    stats: () => ({ startup: startup.length, bounds: Object.keys(bounds).length, retries, rowingBoat: optionalState }),
  };
}
