import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Mesh,
  NearestFilter,
  ShaderMaterial,
  Texture,
} from "three";
import { heroine, localSkin, artReady } from "./hero";
import {
  FOOT_Y,
  TILE_W,
  TILE_H,
  POSE_COUNT,
  partsAt,
  skinWidth,
  skinHeight,
} from "./hero-rig";

function skinTexture(image: HTMLImageElement) {
  const map = new Texture(image);
  map.magFilter = map.minFilter = NearestFilter;
  map.generateMipmaps = false;
  if (image.complete && image.naturalWidth) map.needsUpdate = true;
  return map;
}
export class HeroFigures {
  private geometry = new Map<number, BufferGeometry>();
  private defaultMap = skinTexture(heroine);
  private localMap = this.defaultMap;
  constructor() {
    void artReady.then(() => {
      this.defaultMap.needsUpdate = true;
    });
  }
  // All actors and skins share these small, rigidly posed vertex buffers.
  private poseGeometry(row: number, pose: number) {
    const key = row * POSE_COUNT + pose,
      cached = this.geometry.get(key);
    if (cached) return cached;
    const positions: number[] = [],
      uv: number[] = [],
      indices: number[] = [];
    for (const [i, part] of partsAt(row, pose).entries()) {
      const { joint: j, sx, sy, x, y, w, h } = part;
      for (const [u, v] of [
        [0, 0],
        [0, 1],
        [1, 1],
        [1, 0],
      ]) {
        const px = x + u * w,
          py = y + v * h;
        positions.push(
          ((j.a * px - j.b * py + j.x - TILE_W / 2) * 23) / TILE_H,
          ((FOOT_Y - (j.b * px + j.a * py + j.y)) * 23) / TILE_H,
          i * 0.008,
        );
        uv.push((sx + u * w) / skinWidth, 1 - (sy + v * h) / skinHeight);
      }
      const k = i * 4;
      indices.push(k, k + 1, k + 2, k, k + 2, k + 3);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
    geometry.setAttribute("uv", new Float32BufferAttribute(uv, 2));
    geometry.setIndex(indices);
    geometry.computeBoundingSphere();
    this.geometry.set(key, geometry);
    return geometry;
  }
  create() {
    return new Mesh(
      this.poseGeometry(0, 0),
      new ShaderMaterial({
        side: DoubleSide,
        uniforms: { atlas: { value: this.defaultMap }, flash: { value: 0 } },
        vertexShader: `varying vec2 coord;void main(){coord=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader: `varying vec2 coord;uniform sampler2D atlas;uniform float flash;void main(){
        vec4 p=texture2D(atlas,coord);if(p.a<.5)discard;gl_FragColor=vec4(mix(p.rgb,vec3(1.,.86,.72),flash),1.);}`,
      }),
    );
  }
  apply(
    body: Mesh<BufferGeometry, ShaderMaterial>,
    row: number,
    pose: number,
    flip: boolean,
    own: boolean,
  ) {
    if (own && this.localMap.image !== localSkin) {
      if (this.localMap !== this.defaultMap) this.localMap.dispose();
      this.localMap =
        localSkin === heroine ? this.defaultMap : skinTexture(localSkin);
    }
    body.geometry = this.poseGeometry(row, pose);
    body.material.uniforms.atlas.value = own ? this.localMap : this.defaultMap;
    body.scale.x = flip ? -1 : 1;
  }
}
