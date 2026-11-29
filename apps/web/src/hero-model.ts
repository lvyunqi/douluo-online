import { BufferGeometry, DoubleSide, Mesh, ShaderMaterial } from "three";
import layout from "../../../content/hero-skin.json";
import { legacyWidth, skinWidth, skinHeight } from "./hero-rig";
import { heroine, localSkin } from "./hero";
import { HeroMotion, boneCount } from "./hero-motion";
import { heroSurface, type HeroSurface } from "./hero-surface";

export const skinning = `attribute vec3 binding;
uniform mat4 joints[${boneCount}];
mat4 skin(){return joints[int(binding.x)]*(1.-binding.z)+joints[int(binding.y)]*binding.z;}`;
// One expression shifts a legacy head column or composites a compact facial decal.
const head = layout.slots[8],
  patch = layout.slots[9];
const patchStart = [
  head.origin[0] + patch.rect[0] - head.rect[0],
  patch.rect[1] - head.rect[1],
];
const patchOffsets = layout.slots
  .slice(9)
  .map((s) => `vec2(${s.origin[0]}.0,${s.origin[1]}.0)`);
export const lighting = `varying float light;
float skinLight(mat4 bone,vec3 localNormal){
  vec3 n=normalize(mat3(modelMatrix)*mat3(bone)*localNormal);
  return .92+.15*max(0.,dot(n,vec3(-.45,.74,.50)));
}`;
export const skinColor = `uniform sampler2D atlas; uniform float flash;
uniform float expression; uniform bool legacy; varying vec2 coord; varying float light;
vec4 pigment(){
  vec2 uv=coord;
  if(legacy && uv.x>=8./12. && uv.x<9./12. && uv.y>.8) uv.x+=expression/12.;
  vec4 p=texture2D(atlas,uv);
  if(!legacy && expression>0.){
    vec2 dims=vec2(${skinWidth}.,${skinHeight}.);
    vec2 offset=vec2(uv.x,1.-uv.y)*dims-vec2(${patchStart[0]}.,${patchStart[1]}.);
    if(all(greaterThanEqual(offset,vec2(0.))) && all(lessThan(offset,vec2(${patch.rect[2]}.,${patch.rect[3]}.)))){
      vec2 cell=expression<1.5?${patchOffsets[0]}:expression<2.5?${patchOffsets[1]}:${patchOffsets[2]};
      vec2 q=(cell+offset)/dims;
      vec4 decal=texture2D(atlas,vec2(q.x,1.-q.y));
      p.rgb=mix(p.rgb,decal.rgb,decal.a);
      p.a=max(p.a,decal.a);
    }
  }
  return vec4(mix(p.rgb*light,vec3(1.,.86,.72),flash),p.a);
}`;
export class HeroFigures {
  private blank = new BufferGeometry();
  private defaultSkin?: HeroSurface;
  private custom?: HeroSurface;
  create() {
    const motion = new HeroMotion();
    const mesh = new Mesh(
      this.blank,
      new ShaderMaterial({
        side: DoubleSide,
        uniforms: {
          joints: { value: motion.matrices },
          atlas: { value: null },
          flash: { value: 0 },
          expression: { value: 0 },
          legacy: { value: false },
        },
        vertexShader:
          skinning +
          lighting +
          `varying vec2 coord;
      void main(){mat4 bone=skin();coord=uv;light=skinLight(bone,normal);gl_Position=projectionMatrix*modelViewMatrix*bone*vec4(position,1.);}`,
        fragmentShader:
          skinColor +
          `void main(){vec4 p=pigment();if(p.a<.5)discard;gl_FragColor=vec4(p.rgb,1.);}`,
      }),
    );
    return Object.assign(mesh, { motion });
  }
  apply(
    body: ReturnType<HeroFigures["create"]>,
    own: boolean,
    expression: number,
    flash: number,
  ) {
    if (!heroine.naturalWidth) return;
    this.defaultSkin ??= heroSurface(heroine);
    if (own && this.custom && this.custom.atlas.image !== localSkin) {
      this.custom.atlas.dispose();
      this.custom.geometry.dispose();
      this.custom = undefined;
    }
    const asset =
      own && localSkin !== heroine
        ? (this.custom ??= heroSurface(localSkin))
        : this.defaultSkin;
    body.geometry = asset.geometry;
    const u = body.material.uniforms;
    u.atlas.value = asset.atlas;
    u.legacy.value = asset.atlas.image.naturalWidth === legacyWidth;
    u.expression.value = expression;
    u.flash.value = flash;
  }
}
