import { BufferGeometry, DoubleSide, Mesh, ShaderMaterial } from "three";
import { heroine, localSkin } from "./hero";
import { HeroMotion, boneCount } from "./hero-motion";
import { heroSurface, type HeroSurface } from "./hero-surface";

export const skinning = `attribute vec3 binding;
uniform mat4 joints[${boneCount}];
mat4 skin(){return joints[int(binding.x)]*(1.-binding.z)+joints[int(binding.y)]*binding.z;}`;
export const skinColor = `uniform sampler2D atlas; uniform float flash;
uniform float expression; uniform float templeMix; varying vec2 coord; varying vec2 sideUV;
vec4 pigment(){
  vec2 uv=coord;
  if(uv.x>=8./12. && uv.x<9./12. && uv.y>.8) uv.x+=expression/12.;
  vec4 p=texture2D(atlas,uv);
  if(sideUV.y*templeMix>.02){
    vec4 profileColor=texture2D(atlas,vec2(sideUV.x+expression/12.,coord.y>.8 ? coord.y-.4 : coord.y+.4));
    p=mix(p,profileColor,templeMix*sideUV.y*profileColor.a);
  }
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
          templeMix: { value: 0 },
        },
        vertexShader:
          skinning +
          `attribute vec2 profile;varying vec2 sideUV;varying vec2 coord;
      void main(){coord=uv;sideUV=profile;gl_Position=projectionMatrix*modelViewMatrix*skin()*vec4(position,1.);}`,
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
    cameraYaw: number,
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
    const t = Math.min(
      1,
      Math.max(
        0,
        (Math.abs(Math.sin(cameraYaw - body.motion.yaw)) - 0.38) / 0.47,
      ),
    );
    u.templeMix.value = t * t * (3 - 2 * t);
    u.expression.value = expression;
    u.flash.value = flash;
  }
}
