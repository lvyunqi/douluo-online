import {
  CanvasTexture,
  NearestFilter,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
} from "three";
import { flameFrame, flameFrames, flameSheet } from "./flame";

// A campfire or a short spell can attach this sprite to any scene node.
export class FlameSprites {
  private readonly texture = new CanvasTexture(flameSheet());
  private readonly material = new SpriteMaterial({
    map: this.texture,
    depthWrite: false,
  });
  private frame = -1;
  constructor() {
    this.texture.magFilter = this.texture.minFilter = NearestFilter;
    this.texture.generateMipmaps = false;
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.repeat.set(1 / flameFrames.columns, 1 / flameFrames.rows);
  }
  create() {
    const sprite = new Sprite(this.material);
    sprite.center.set(0.5, 1 / flameFrames.height);
    return sprite;
  }
  size(sprite: Sprite, height: number) {
    sprite.visible = height > 0;
    sprite.scale.set(
      (height * flameFrames.width) / flameFrames.height,
      height,
      1,
    );
  }
  sample(seconds: number) {
    const frame = flameFrame(seconds);
    if (frame === this.frame) return;
    this.frame = frame;
    const { columns, rows } = flameFrames;
    this.texture.offset.set(
      (frame % columns) / columns,
      1 - (1 + Math.floor(frame / columns)) / rows,
    );
  }
  dispose() {
    this.texture.dispose();
    this.material.dispose();
  }
}
