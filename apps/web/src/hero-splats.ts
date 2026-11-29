import {
  BufferAttribute,
  DoubleSide,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  ShaderMaterial,
} from "three";
import { localSkin } from "./hero";
import { partsAt, FOOT_Y, TILE_W, TILE_H, skinWidth } from "./hero-rig";

// The preview samples authored directional skins into bone-local Gaussian discs.
// One instanced draw for the local actor. Opaque scenery still occludes it.
export class HeroSplats {
  private image?: HTMLImageElement;
  private rgba?: ImageData;
  private geometries = new Map<number, InstancedBufferGeometry>();
  private joints = new Float32Array(9 * 4);
  private blank = new InstancedBufferGeometry();
  readonly mesh = new Mesh(
    this.blank,
    new ShaderMaterial({
      transparent: true,
      side: DoubleSide,
      forceSinglePass: true,
      depthWrite: false,
      uniforms: { bones: { value: this.joints }, flash: { value: 0 } },
      vertexShader: `attribute vec4 samplePoint; attribute vec3 pigment;
    uniform vec4 bones[9]; varying vec2 radius; varying vec3 ink;
    void main(){
      vec4 bone=bones[int(samplePoint.z)];
      radius=position.xy*2.25; ink=pigment;
      vec2 p=samplePoint.xy+radius*samplePoint.w*vec2(.63,.56);
      vec2 world=mat2(bone.x,bone.y,-bone.y,bone.x)*p+bone.zw;
      gl_Position=projectionMatrix*modelViewMatrix*vec4((world.x-${TILE_W / 2}.)*23./${TILE_H}.,(${FOOT_Y}.-world.y)*23./${TILE_H}.,samplePoint.z*.008,1.);
    }`,
      fragmentShader: `varying vec2 radius; varying vec3 ink; uniform float flash;
    void main(){float a=min(1.,1.5*exp(-.5*dot(radius,radius))); if(a<.10) discard;
    gl_FragColor=vec4(mix(ink,vec3(1.,.86,.72),flash),a);}`,
    }),
  );
  constructor() {
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
  }
  update(row: number, pose: number) {
    if (this.image !== localSkin) {
      const canvas = document.createElement("canvas");
      canvas.width = localSkin.naturalWidth;
      canvas.height = localSkin.naturalHeight;
      const g = canvas.getContext("2d")!;
      g.drawImage(localSkin, 0, 0);
      this.rgba = g.getImageData(0, 0, canvas.width, canvas.height);
      this.image = localSkin;
      for (const old of this.geometries.values()) old.dispose();
      this.geometries.clear();
    }
    const parts = partsAt(row, pose);
    for (const [i, { joint: j }] of parts.entries()) {
      const k = i * 4;
      this.joints[k] = j.a;
      this.joints[k + 1] = j.b;
      this.joints[k + 2] = j.x;
      this.joints[k + 3] = j.y;
    }
    // Only expression changes the source texels. All walk/strike poses reuse the points.
    const key = row * skinWidth + parts[8].sx;
    let geo = this.geometries.get(key);
    if (!geo) {
      const pts: number[] = [],
        colors: number[] = [];
      const { width, data } = this.rgba!;
      for (const [bone, { x, y, w, h, sx, sy }] of parts.entries()) {
        const step = bone === 8 || bone === 7 ? 1 : 2;
        for (let dy = 0; dy < h; dy += step)
          for (let dx = 0; dx < w; dx += step) {
            const i = ((sy + dy) * width + sx + dx) * 4;
            if (data[i + 3] < 128) continue;
            pts.push(x + dx + 0.5, y + dy + 0.5, bone, step);
            colors.push(data[i], data[i + 1], data[i + 2]);
          }
      }
      geo = new InstancedBufferGeometry();
      geo.setAttribute(
        "position",
        new BufferAttribute(
          new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]),
          3,
        ),
      );
      geo.setIndex([0, 1, 2, 0, 2, 3]);
      geo.setAttribute(
        "samplePoint",
        new InstancedBufferAttribute(new Float32Array(pts), 4),
      );
      geo.setAttribute(
        "pigment",
        new InstancedBufferAttribute(new Uint8Array(colors), 3, true),
      );
      geo.instanceCount = pts.length / 4;
      this.geometries.set(key, geo);
    }
    this.mesh.geometry = geo;
  }
}
