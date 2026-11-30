import { forestShadowGLSL } from "./environment-shadows";
import { BufferGeometry, DoubleSide, Mesh, ShaderMaterial } from "three";
import { heroine, localSkin, baseSkin } from "./hero";
import { HeroMotion, boneCount } from "./hero-motion";
import { heroSurface, type HeroSurface } from "./hero-surface";
import type { EnvironmentUniforms } from "./environment";

export const skinningFor = (count: number) => `attribute vec3 binding;
uniform mat4 joints[${count}];
mat4 skin(){
  float weight=binding.z;
  #ifdef BYTE_WEIGHTS
    weight*=1./255.;
  #endif
  return joints[int(binding.x)]*(1.-weight)+joints[int(binding.y)]*weight;
}`;
export const skinning = skinningFor(boneCount);
export const lighting =
  forestShadowGLSL +
  `varying float light;
uniform float uDirectVisibility;uniform vec3 uKeyDirection;uniform float uDaylight;
float skinLight(mat4 bone,vec3 localNormal){
  vec3 n=normalize(mat3(modelMatrix)*mat3(bone)*localNormal);
  return (.72+.20*uDaylight+.18*max(0.,dot(n,uKeyDirection))*uDirectVisibility*uDaylight)*(1.-.34*forestShade(modelMatrix[3].xyz+vec3(0.,5.,0.),1.));
}`;
export const skinColor = `uniform sampler2D atlas; uniform float flash;uniform float uNight;
uniform float expression; uniform bool fullHeads; uniform vec4 faceBounds; uniform vec2 faceShift;
varying vec2 coord; varying float light;
vec4 pigment(){
  vec4 p=texture2D(atlas,coord);
  if(expression>0. && all(greaterThanEqual(coord,faceBounds.xy)) && all(lessThan(coord,faceBounds.zw))){
    vec4 decal=texture2D(atlas,coord+faceShift);
    p=fullHeads?decal:vec4(mix(p.rgb,decal.rgb,decal.a),max(p.a,decal.a));
  }
  vec3 lit=p.rgb*light*mix(vec3(1.),vec3(.68,.78,1.08),uNight*.7);
  return vec4(mix(lit,vec3(1.,.86,.72),flash),p.a);
}`;
export class HeroFigures {
  private blank = new BufferGeometry();
  private defaultSkin?: HeroSurface;
  private ranger?: HeroSurface;
  private custom?: HeroSurface;
  constructor(private readonly environment: EnvironmentUniforms) {}
  create() {
    const motion = new HeroMotion();
    const mesh = new Mesh(
      this.blank,
      new ShaderMaterial({
        side: DoubleSide,
        uniforms: {
          ...this.environment,
          joints: { value: motion.matrices },
          atlas: { value: null },
          flash: { value: 0 },
          expression: { value: 0 },
          fullHeads: { value: false },
          faceBounds: { value: null },
          faceShift: { value: null },
        },
        vertexShader:
          skinning +
          lighting +
          `varying vec2 coord;
      void main(){mat4 bone=skin();coord=uv;light=skinLight(bone,normal);gl_Position=projectionMatrix*modelViewMatrix*bone*vec4(position,1.);}`,
        fragmentShader:
          skinColor +
          `void main(){vec4 p=pigment();if(p.a<.5)discard;
            gl_FragColor=sRGBTransferEOTF(vec4(p.rgb,1.));
            #include <colorspace_fragment>
          }`,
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
    const male = body.motion.profile === "male";
    const skin = own ? localSkin : baseSkin(male);
    if (own && this.custom && this.custom.atlas.image !== skin) {
      this.custom.atlas.dispose();
      this.custom.geometry.dispose();
      this.custom = undefined;
    }
    const asset =
      !skin.naturalWidth || skin === heroine
        ? this.defaultSkin
        : male && skin === baseSkin(true)
          ? (this.ranger ??= heroSurface(skin))
          : (this.custom ??= heroSurface(skin));
    body.geometry = asset.geometry;
    const u = body.material.uniforms;
    u.atlas.value = asset.atlas;
    u.fullHeads.value = asset.face.fullHeads;
    u.faceBounds.value = asset.face.bounds;
    u.faceShift.value = asset.face.shifts[expression];
    u.expression.value = expression;
    u.flash.value = flash;
  }

  dispose() {
    this.blank.dispose();
    for (const skin of [this.defaultSkin, this.ranger, this.custom]) {
      skin?.geometry.dispose();
      skin?.atlas.dispose();
    }
    this.defaultSkin = this.ranger = this.custom = undefined;
  }
}
