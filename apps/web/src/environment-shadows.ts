import {
  DepthTexture,
  DoubleSide,
  Frustum,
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

const farResolution = 384;
const nearResolution = 448;
const nearHalfSize = 192;
const nearTexel = (2 * nearHalfSize) / nearResolution;
const nearFadeStart = 108;
const nearFadeEnd = 164;
const nearInterval = 125;
const nearTransition = 110;
const mapCenter = new Vector3(320, 36, 192);
export const casterLayer = 1;

function shadowSample(resolution: number) {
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

function lightCamera(x: number, y: number) {
  const camera = new OrthographicCamera(-x, x, y, -y, 1, 1380);
  camera.layers.set(casterLayer);
  return camera;
}

function windChanged(
  wind: Vector2,
  last: Vector2,
  force: number,
  phaseLimit: number,
) {
  const phase = Math.abs(wind.x - last.x);
  return (
    Math.abs(wind.y - last.y) > force ||
    Math.min(phase, 2 * Math.PI - phase) * Math.max(wind.y, last.y) > phaseLimit
  );
}

type ShadowSample = ReturnType<typeof shadowSample>;

export class ForestShadow {
  private near = shadowSample(nearResolution);
  private outgoing = shadowSample(nearResolution);
  private readonly far = shadowSample(farResolution);
  private readonly nearCamera = lightCamera(nearHalfSize, nearHalfSize);
  private readonly farCamera = lightCamera(530, 392);
  private readonly frustum = new Frustum();
  private readonly anchor = new Vector3();
  private readonly right = new Vector3();
  private readonly up = new Vector3();
  private readonly nearWind = new Vector2();
  private readonly farWind = new Vector2();
  private readonly nearLight = new Vector3();
  private readonly farLight = new Vector3();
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
    uForestDepth: { value: this.far.depth },
    uShadowMatrix: { value: this.far.matrix },
    uFarShadowShift: { value: new Vector2() },
    uNearForestDepth: { value: this.near.depth },
    uNearShadowMatrix: { value: this.near.matrix },
    uNearShadowSlope: { value: new Vector2() },
    uOutgoingForestDepth: { value: this.near.depth },
    uOutgoingShadowMatrix: { value: this.near.matrix },
    uOutgoingShadowSlope: { value: new Vector2() },
    uNearShadowFocus: { value: new Vector2() },
    uShadowBlend: { value: 1 },
    uShadowStrength: { value: 0 },
  };
  private nearAt = -Infinity;
  private farAt = -Infinity;
  nearCaptures = 0;
  farCaptures = 0;
  get captures() {
    return this.nearCaptures + this.farCaptures;
  }

  dispose() {
    for (const { target } of [this.near, this.outgoing, this.far]) target.dispose();
    this.material.dispose();
  }

  invalidate() {
    this.nearAt = this.farAt = -Infinity;
  }

  capture(
    renderer: WebGLRenderer,
    scene: Scene,
    key: Vector3,
    wind: Vector2,
    shaftsVisible: boolean,
    now: number,
    x: number,
    z: number,
    selectCasters: (frustum: Frustum) => void,
  ) {
    const u = this.uniforms;
    if (u.uShadowStrength.value < 0.001 && !shaftsVisible) {
      this.invalidate();
      return;
    }
    u.uNearShadowFocus.value.set(x, z);
    const nearAge = now - this.nearAt;
    if (u.uShadowBlend.value < 1) {
      const t = Math.min(1, nearAge / nearTransition);
      u.uShadowBlend.value = t * t * (3 - 2 * t);
    }
    const distance = (x - this.anchor.x) ** 2 + (z - this.anchor.z) ** 2;
    const nearAngle = this.nearLight.distanceToSquared(key);
    const farAngle = this.farLight.distanceToSquared(key);
    const elevation = Math.max(0.16, key.y);
    const farElevation = Math.max(0.16, this.farLight.y);
    u.uFarShadowShift.value.set(
      key.x / elevation - this.farLight.x / farElevation,
      key.z / elevation - this.farLight.z / farElevation,
    );
    const nearSnap =
      this.nearAt === -Infinity || distance >= 48 ** 2 || nearAngle >= 0.04 ** 2;
    const farSnap = this.farAt === -Infinity || farAngle >= 0.07 ** 2;
    const updateNear =
      nearSnap ||
      (nearAge >= nearInterval &&
        (distance >= 6 ** 2 ||
          nearAngle >= 0.0007 ** 2 ||
          windChanged(wind, this.nearWind, 0.08, 0.14)));
    const farAge = now - this.farAt;
    const farInterval = key.y < 0.24 ? 1100 : 1800;
    // Give an overdue distant pass a slot, even if each slow frame needs a
    // local update. On a reset both maps must be initialized together.
    const updateFar =
      farSnap ||
      (!nearSnap &&
        farAge >= farInterval &&
        (!updateNear || farAge >= farInterval + 160) &&
        (farAngle >= 0.004 ** 2 || windChanged(wind, this.farWind, 0.18, 0.49)));
    if (!updateNear && !updateFar) return;

    const target = renderer.getRenderTarget();
    const material = scene.overrideMaterial;
    try {
      scene.overrideMaterial = this.material;
      this.material.uniforms.breeze.value.copy(wind);
      if (updateFar) {
        this.draw(
          renderer,
          scene,
          this.farCamera,
          this.far,
          mapCenter,
          key,
          selectCasters,
        );
        this.farLight.copy(key);
        u.uFarShadowShift.value.set(0, 0);
        this.farWind.copy(wind);
        this.farAt = now;
        this.farCaptures++;
      }
      if (updateNear && (!updateFar || nearSnap)) {
        this.anchor.set(x, 12, z);
        const next = this.outgoing;
        this.draw(
          renderer,
          scene,
          this.nearCamera,
          next,
          this.anchor,
          key,
          selectCasters,
        );
        this.outgoing = this.near;
        this.near = next;
        const outgoing = nearSnap ? next : this.outgoing;
        u.uNearForestDepth.value = next.depth;
        u.uNearShadowMatrix.value = next.matrix;
        u.uOutgoingForestDepth.value = outgoing.depth;
        u.uOutgoingShadowMatrix.value = outgoing.matrix;
        const slope = u.uNearShadowSlope.value;
        u.uOutgoingShadowSlope.value.copy(slope);
        slope.set(key.x / elevation, key.z / elevation);
        if (nearSnap) u.uOutgoingShadowSlope.value.copy(slope);
        u.uShadowBlend.value = nearSnap ? 1 : 0;
        this.nearLight.copy(key);
        this.nearWind.copy(wind);
        this.nearAt = now;
        this.nearCaptures++;
      }
    } finally {
      scene.overrideMaterial = material;
      renderer.setRenderTarget(target);
    }
  }

  private draw(
    renderer: WebGLRenderer,
    scene: Scene,
    camera: OrthographicCamera,
    sample: ShadowSample,
    center: Vector3,
    key: Vector3,
    selectCasters: (frustum: Frustum) => void,
  ) {
    camera.position.copy(center).addScaledVector(key, 680);
    camera.lookAt(center);
    camera.updateMatrixWorld();
    if (camera === this.nearCamera) {
      // Slide the moving window in whole light-space texels.
      this.right.setFromMatrixColumn(camera.matrixWorld, 0);
      this.up.setFromMatrixColumn(camera.matrixWorld, 1);
      const x = center.dot(this.right);
      const y = center.dot(this.up);
      camera.position.addScaledVector(
        this.right,
        Math.round(x / nearTexel) * nearTexel - x,
      );
      camera.position.addScaledVector(
        this.up,
        Math.round(y / nearTexel) * nearTexel - y,
      );
      camera.updateMatrixWorld();
    }
    sample.matrix.multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse,
    );
    this.frustum.setFromProjectionMatrix(sample.matrix);
    selectCasters(this.frustum);
    renderer.setRenderTarget(sample.target);
    renderer.render(scene, camera);
  }
}

// Blend both local samples by their coverage so the moving window can fade
// into the coarse map even on tall geometry and at shallow light angles.
export const forestOcclusionGLSL = `
uniform sampler2DShadow uForestDepth,uNearForestDepth,uOutgoingForestDepth;
uniform mat4 uShadowMatrix,uNearShadowMatrix,uOutgoingShadowMatrix;
uniform vec2 uNearShadowFocus,uNearShadowSlope,uOutgoingShadowSlope,uFarShadowShift;
uniform float uShadowBlend;
vec3 shadowCoord(mat4 light,vec3 world){
  return (light*vec4(world,1.)).xyz*.5+.5;
}
float nearCoverage(vec3 uv){
  vec2 edge=abs(uv.xy-.5);
  return (1.-smoothstep(.41,.49,max(edge.x,edge.y)))*step(0.,uv.z)*(1.-step(1.,uv.z));
}
// Two-point Gauss-Hermite quadrature for a Gaussian along the edge's travel.
// For sub-texel travel the hardware comparison filter already covers the blur.
float movingShadow(sampler2DShadow depth,mat4 light,vec3 uv,vec3 travel,float bias){
  uv.z-=bias;
  vec2 sigma=(light*vec4(travel,0.)).xy*(1.4*uShadowBlend*(1.-uShadowBlend));
  float size=dot(sigma,sigma);
  if(size<.12*.12/(${nearResolution}.*${nearResolution}.))return texture(depth,uv);
  sigma*=min(1.,(.7/${nearResolution}.)*inversesqrt(size));
  return .5*(texture(depth,uv+vec3(sigma,0.))+texture(depth,uv-vec3(sigma,0.)));
}
float forestOcclusion(vec3 world,float bias){
  vec2 offset=world.xz-uNearShadowFocus;
  float local=1.-smoothstep(${nearFadeStart ** 2}.,${nearFadeEnd ** 2}.,dot(offset,offset));
  float depthBias=bias/1379.;
  float weighted=0., covered=0.;
  if(local>0.){
    // Move both saved silhouettes toward the same intermediate projection.
    // A representative canopy height estimates the distance along the light ray.
    vec3 travel=vec3(0.);
    if(uShadowBlend>0. && uShadowBlend<1.){
      travel.xz=(uNearShadowSlope-uOutgoingShadowSlope)*max(0.,24.-world.y);
      travel*=min(1.,1.8*inversesqrt(max(.00001,dot(travel,travel))));
    }
    if(uShadowBlend>0.){
      vec3 uv=shadowCoord(uNearShadowMatrix,world-(1.-uShadowBlend)*travel);
      float w=local*uShadowBlend*nearCoverage(uv);
      if(w>0.)weighted+=w*movingShadow(uNearForestDepth,uNearShadowMatrix,uv,travel,depthBias);
      covered+=w;
    }
    if(uShadowBlend<1.){
      vec3 uv=shadowCoord(uOutgoingShadowMatrix,world+uShadowBlend*travel);
      float w=local*(1.-uShadowBlend)*nearCoverage(uv);
      if(w>0.)weighted+=w*movingShadow(uOutgoingForestDepth,uOutgoingShadowMatrix,uv,travel,depthBias);
      covered+=w;
    }
  }
  if(covered>=.999)return weighted;
  // Reuse the far depth map at the current light direction. The clamped
  // shift limits stretching on low sun angles and tall receivers.
  vec2 shift=uFarShadowShift*max(0.,24.-world.y);
  shift*=min(1.,4.2*inversesqrt(max(.00001,dot(shift,shift))));
  vec3 uv=shadowCoord(uShadowMatrix,world+vec3(shift.x,0.,shift.y));
  if(any(lessThan(uv,vec3(0.)))||any(greaterThanEqual(uv,vec3(1.))))return weighted;
  return weighted+(1.-covered)*texture(uForestDepth,vec3(uv.xy,uv.z-depthBias));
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
