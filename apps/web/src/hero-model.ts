import { BufferGeometry, DoubleSide, Mesh, ShaderMaterial } from "three";
import { heroine, localSkin } from "./hero";
import { HeroMotion, boneCount } from "./hero-motion";
import { heroSurface, type HeroSurface } from "./hero-surface";

export const skinning = `attribute vec3 binding;
uniform mat4 joints[${boneCount}];
mat4 skin(){return joints[int(binding.x)]*(1.-binding.z)+joints[int(binding.y)]*binding.z;}`;
export const skinColor = `uniform sampler2D atlas; uniform float flash;
uniform float expression; varying vec2 coord;
vec4 pigment(){
  vec2 uv=coord;
  if(uv.x>=8./12. && uv.x<9./12. && uv.y>.8) uv.x+=expression/12.;
  vec4 p=texture2D(atlas,uv);
  return vec4(mix(p.rgb,vec3(1.,.86,.72),flash),p.a);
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
        },
        vertexShader:
          skinning +
          `varying vec2 coord;
      void main(){coord=uv;gl_Position=projectionMatrix*modelViewMatrix*skin()*vec4(position,1.);}`,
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
    u.expression.value = expression;
    u.flash.value = flash;
  }
}
