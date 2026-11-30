import { SRGBColorSpace, Texture, Vector3 } from "three";
import type { ResourceScope } from "@game-engine/web";
import ginkgo from "../../web/src/assets/avatar-ginkgo.png?url";
import hanfu from "../../web/src/assets/avatar-hanfu.png?url";
import academy from "../../web/src/assets/avatar-academy.png?url";
import { avatarAtlasIds, type AvatarAtlasId, type WardrobePaint } from "../../web/src/avatar/wardrobe-atlas";

const paths = { ginkgo, hanfu, academy };
const samplers = ["wardrobeMap0", "wardrobeMap1", "wardrobeMap2"] as const;
const dimensions = 256;

export class AvatarAtlases {
  readonly uniforms: WardrobePaint = {
    wardrobeMap0: { value: null }, wardrobeMap1: { value: null }, wardrobeMap2: { value: null },
    wardrobeReady: { value: new Vector3() },
  };
  private readonly pending = new Map<AvatarAtlasId, Promise<boolean>>();
  private readonly revision = new Uint32Array(samplers.length);
  private disposed = false;

  constructor(scope: ResourceScope) {
    scope.defer(() => {
      this.disposed = true;
      for (const name of samplers) this.uniforms[name].value?.dispose();
    });
  }

  ready(id: AvatarAtlasId) {
    return this.uniforms[samplers[avatarAtlasIds.indexOf(id)]].value !== null;
  }

  load(id: AvatarAtlasId) {
    const pending = this.pending.get(id);
    if (pending) return pending;
    if (this.ready(id)) return Promise.resolve(true);
    return this.start(id, paths[id]);
  }

  async replace(id: string, file: Blob | null) {
    const index = avatarAtlasIds.findIndex(pack => pack === id);
    if (index < 0) throw new RangeError(`Unknown avatar atlas: ${id}`);
    const pack = avatarAtlasIds[index];
    if (file === null) return this.start(pack, paths[pack]);
    if (!(file instanceof Blob) || file.size > 2_000_000 || file.type !== "image/png") {
      throw new TypeError("请使用 256 × 256 的 PNG 图集，文件不超过 2 MB");
    }
    const url = URL.createObjectURL(file);
    try {
      return await this.start(pack, url);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  private start(id: AvatarAtlasId, url: string) {
    const slot = avatarAtlasIds.indexOf(id);
    const revision = ++this.revision[slot];
    const task = this.decode(slot, revision, url).finally(() => {
      if (this.pending.get(id) === task) this.pending.delete(id);
    });
    this.pending.set(id, task);
    return task;
  }

  private async decode(slot: number, revision: number, src: string) {
    const image = new Image();
    image.src = src;
    await image.decode();
    if (image.naturalWidth !== dimensions || image.naturalHeight !== dimensions) {
      throw new RangeError("图集尺寸须为 256 × 256 像素");
    }
    if (this.disposed || this.revision[slot] !== revision) return false;
    const texture = new Texture(image);
    texture.colorSpace = SRGBColorSpace;
    texture.needsUpdate = true;
    const uniform = this.uniforms[samplers[slot]];
    uniform.value?.dispose();
    uniform.value = texture;
    this.uniforms.wardrobeReady.value.setComponent(slot, 1);
    return true;
  }
}
