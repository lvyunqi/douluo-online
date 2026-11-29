import {
  DepthTexture,
  DoubleSide,
  Matrix4,
  ShaderMaterial,
  NearestFilter,
  RedFormat,
  OrthographicCamera,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  type Scene,
  type WebGLRenderer,
} from "three";

import { crownWind } from "./plant-wind";

const resolution = 1024;
const focus = new Vector3(320, 36, 192);
export const casterLayer = 1;

// World-space directional light. The caster pass has its own camera and ignores
// player-facing near-lens clipping. No invalidation on a gameplay camera turn.
export class ForestShadow {
  private readonly target = new WebGLRenderTarget(resolution, resolution, {
    minFilter: NearestFilter,
    magFilter: NearestFilter,
    format: RedFormat,
    depthTexture: new DepthTexture(resolution, resolution),
  });
  private readonly camera = new OrthographicCamera(
    -530,
    530,
    392,
    -392,
    1,
    1380,
  );
  private readonly material = new ShaderMaterial({
    colorWrite: false,
    side: DoubleSide,
    uniforms: { breeze: { value: new Vector2() } },
    vertexShader: `#ifdef USE_INSTANCING
      ${crownWind}
      #endif
      void main(){
        #ifdef USE_INSTANCING
        gl_Position=projectionMatrix*viewMatrix*vec4(crownPosition(position),1.);
        #else
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        #endif
      }`,
    fragmentShader: "void main(){gl_FragColor=vec4(1.);}",
  });
  readonly uniforms = {
    uForestDepth: { value: this.target.depthTexture! },
    uShadowMatrix: { value: new Matrix4() },
    uShadowStrength: { value: 0 },
  };
  private readonly previous = new Vector3();
  captures = 0;
  constructor() {
    this.camera.layers.set(casterLayer);
  }
  invalidate() {
    this.previous.set(0, 0, 0);
  }
  capture(
    renderer: WebGLRenderer,
    scene: Scene,
    key: Vector3,
    wind: Vector2,
    shaftsVisible: boolean,
  ) {
    if (this.uniforms.uShadowStrength.value < 0.001 && !shaftsVisible) return;
    const last = this.material.uniforms.breeze.value;
    const phase = Math.abs(wind.x - last.x);
    const windChanged =
      Math.abs(wind.y - last.y) > 0.18 ||
      Math.min(phase, 2 * Math.PI - phase) * Math.max(wind.y, last.y) > 0.49;
    if (!windChanged && this.previous.distanceToSquared(key) < 0.000009) return;
    last.copy(wind);
    this.camera.position.copy(focus).addScaledVector(key, 680);
    this.camera.lookAt(focus);
    this.camera.updateMatrixWorld();
    this.uniforms.uShadowMatrix.value.multiplyMatrices(
      this.camera.projectionMatrix,
      this.camera.matrixWorldInverse,
    );
    const target = renderer.getRenderTarget(),
      material = scene.overrideMaterial;
    try {
      scene.overrideMaterial = this.material;
      renderer.setRenderTarget(this.target);
      renderer.render(scene, this.camera);
      this.previous.copy(key);
      this.captures++;
    } finally {
      scene.overrideMaterial = material;
      renderer.setRenderTarget(target);
    }
  }
}

// Four comparisons with bilinear weights keep a one-texel penumbra. World units
// of bias travel along the light, independent of screen zoom and resolution.
export const forestOcclusionGLSL = `
uniform sampler2D uForestDepth;uniform mat4 uShadowMatrix;
float forestOcclusion(vec3 world, float bias){
  vec3 uv=(uShadowMatrix*vec4(world,1.)).xyz*.5+.5;
  if(any(lessThan(uv,vec3(0.)))||any(greaterThanEqual(uv,vec3(1.))))return 0.;
  vec2 p=uv.xy*1024.-.5, f=fract(p);
  ivec2 t=clamp(ivec2(floor(p)),ivec2(0),ivec2(1022));
  float d=uv.z-bias/1379.;
  vec4 depths=vec4(texelFetch(uForestDepth,t,0).r,texelFetch(uForestDepth,t+ivec2(1,0),0).r,
    texelFetch(uForestDepth,t+ivec2(0,1),0).r,texelFetch(uForestDepth,t+ivec2(1,1),0).r);
  vec4 occluded=step(depths,vec4(d));
  return mix(mix(occluded.x,occluded.y,f.x),mix(occluded.z,occluded.w,f.x),f.y);
}`;
export const forestShadowGLSL =
  forestOcclusionGLSL +
  `
uniform float uShadowStrength;
float forestShade(vec3 world,float bias){
  if(uShadowStrength<.001)return 0.;
  return uShadowStrength*forestOcclusion(world,bias);
}
vec3 shadeTint(float shade){return vec3(1.)-shade*vec3(.80,.71,.54);}
`;
