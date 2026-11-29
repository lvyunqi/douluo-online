import {
  DepthTexture,
  DoubleSide,
  GreaterCompare,
  LinearFilter,
  Matrix4,
  NearestFilter,
  OrthographicCamera,
  RedFormat,
  ShaderMaterial,
  UnsignedShortType,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  type Scene,
  type WebGLRenderer,
} from "three";

import { crownWind } from "./plant-wind";

const resolution = 1024;
const transitionMs = 320;
const focus = new Vector3(320, 36, 192);
export const casterLayer = 1;

function shadowSample() {
  const depth = new DepthTexture(resolution, resolution, UnsignedShortType);
  depth.minFilter = depth.magFilter = LinearFilter;
  depth.compareFunction = GreaterCompare;
  const target = new WebGLRenderTarget(resolution, resolution, {
    minFilter: NearestFilter,
    magFilter: NearestFilter,
    format: RedFormat,
    depthTexture: depth,
  });
  return { depth, target, matrix: new Matrix4() };
}

// World-space directional light. The caster pass has its own camera and ignores
// player-facing near-lens clipping. No invalidation on a gameplay camera turn.
export class ForestShadow {
  private current = shadowSample();
  private outgoing = shadowSample();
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
    uForestDepth: { value: this.current.depth },
    uShadowMatrix: { value: this.current.matrix },
    uOutgoingForestDepth: { value: this.current.depth },
    uOutgoingShadowMatrix: { value: this.current.matrix },
    uShadowBlend: { value: 1 },
    uShadowStrength: { value: 0 },
  };
  private readonly previous = new Vector3();
  private capturedAt = -Infinity;
  captures = 0;
  constructor() {
    this.camera.layers.set(casterLayer);
  }
  invalidate() {
    this.capturedAt = -Infinity;
  }
  capture(
    renderer: WebGLRenderer,
    scene: Scene,
    key: Vector3,
    wind: Vector2,
    shaftsVisible: boolean,
    now: number,
  ) {
    const u = this.uniforms;
    if (u.uShadowStrength.value < 0.001 && !shaftsVisible) {
      this.invalidate();
      return;
    }
    const elapsed = now - this.capturedAt;
    if (u.uShadowBlend.value < 1) {
      const t = Math.min(1, elapsed / transitionMs);
      u.uShadowBlend.value = t * t * (3 - 2 * t);
    }
    const directionDelta = this.previous.distanceToSquared(key);
    const snap = this.capturedAt === -Infinity || directionDelta >= 0.04 ** 2;
    // Shallow light stretches the ground projection, so sample it more often.
    if (!snap && elapsed < (key.y < 0.24 ? 550 : 900)) return;
    const last = this.material.uniforms.breeze.value;
    const phase = Math.abs(wind.x - last.x);
    const windChanged =
      Math.abs(wind.y - last.y) > 0.18 ||
      Math.min(phase, 2 * Math.PI - phase) * Math.max(wind.y, last.y) > 0.49;
    if (!snap && !windChanged && directionDelta < 0.003 ** 2) return;
    last.copy(wind);
    this.camera.position.copy(focus).addScaledVector(key, 680);
    this.camera.lookAt(focus);
    this.camera.updateMatrixWorld();
    const next = this.outgoing;
    next.matrix.multiplyMatrices(
      this.camera.projectionMatrix,
      this.camera.matrixWorldInverse,
    );
    const target = renderer.getRenderTarget(),
      material = scene.overrideMaterial;
    try {
      scene.overrideMaterial = this.material;
      renderer.setRenderTarget(next.target);
      renderer.render(scene, this.camera);
    } finally {
      scene.overrideMaterial = material;
      renderer.setRenderTarget(target);
    }
    this.outgoing = this.current;
    this.current = next;
    const outgoing = snap ? next : this.outgoing;
    u.uForestDepth.value = next.depth;
    u.uShadowMatrix.value = next.matrix;
    u.uOutgoingForestDepth.value = outgoing.depth;
    u.uOutgoingShadowMatrix.value = outgoing.matrix;
    u.uShadowBlend.value = snap ? 1 : 0;
    this.previous.copy(key);
    this.capturedAt = now;
    this.captures++;
  }
}

// Hardware depth comparison filters each silhouette over one texel. The two
// projections are sampled independently so moving edges blend in world space.
export const forestOcclusionGLSL = `
uniform sampler2DShadow uForestDepth,uOutgoingForestDepth;
uniform mat4 uShadowMatrix,uOutgoingShadowMatrix;
uniform float uShadowBlend;
float shadowSample(sampler2DShadow depth,mat4 light,vec3 world,float bias){
  vec3 uv=(light*vec4(world,1.)).xyz*.5+.5;
  if(any(lessThan(uv,vec3(0.)))||any(greaterThanEqual(uv,vec3(1.))))return 0.;
  uv.z-=bias/1379.;
  return texture(depth,uv);
}
float forestOcclusion(vec3 world,float bias){
  if(uShadowBlend<=0.)return shadowSample(uOutgoingForestDepth,uOutgoingShadowMatrix,world,bias);
  float current=shadowSample(uForestDepth,uShadowMatrix,world,bias);
  if(uShadowBlend>=1.)return current;
  return mix(shadowSample(uOutgoingForestDepth,uOutgoingShadowMatrix,world,bias),current,uShadowBlend);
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
