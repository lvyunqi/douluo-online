import {
  AdditiveBlending,
  Color,
  InstancedBufferAttribute,
  Mesh,
  NormalBlending,
  type PerspectiveCamera,
  ShaderMaterial,
  type ShaderMaterialParameters,
  Vector3,
} from "three";
import { gaussianKernel, instancedQuad } from "./geometry.ts";

type Triple = readonly [number, number, number];
export interface GaussianSplat {
  p: Triple;
  s: Triple; // Local standard deviations, in scene units.
  c: string;
  a: number;
  rotation?: readonly [number, number, number, number]; // xyzw
  motion?: {
    phase: number;
    frequency: number;
    amplitude: number;
    pulse?: number;
  };
}

// Surface pigments write depth after their fragment cutoff. Atmosphere and
// additive emitters test the opaque scene and leave its depth intact.
export function gaussianMaterial(
  mode: "surface" | "alpha" | "add",
  shaders: ShaderMaterialParameters & { fragmentShader: string },
) {
  return new ShaderMaterial({
    ...shaders,
    transparent: true,
    depthTest: true,
    depthWrite: mode === "surface",
    forceSinglePass: true,
    blending: mode === "add" ? AdditiveBlending : NormalBlending,
    fragmentShader: gaussianKernel + shaders.fragmentShader,
  });
}

export interface GaussianStyle {
  blend: "alpha" | "add";
  behindFocus?: boolean;
  animated?: boolean;
  lightPoint?: boolean; // Isotropic point source with a bright, resolvable core.
}

// Project the rotated principal axes with the local perspective Jacobian.
// Cholesky gives two quad axes without a matrix inverse or eigenvectors.
const vertexShader = `
attribute vec3 center,sigma;
attribute vec4 orientation,pigment;
#ifdef MOTION
attribute vec4 oscillation;
uniform float clock;
#endif
uniform float focusDepth,gain;
#ifdef LIGHT_POINT
uniform float pixelSigma;
#endif
uniform vec3 tint;
varying vec2 radius;
varying vec4 ink;
vec3 unrotate(vec4 q,vec3 v){return v+2.*cross(q.xyz,cross(q.xyz,v)-q.w*v);}
void main(){
  vec3 origin=center;
  float intensity=gain;
  #ifdef MOTION
    float phase=oscillation.x*6.2831853;
    float t=phase+clock*oscillation.y*2.;
    origin+=oscillation.z*8.*vec3(sin(t),.35*sin(.71*t+phase),.55*cos(.89*t));
    intensity*=1.-oscillation.w*(.5-.5*sin(1.8*t+phase));
  #endif
  vec3 p=(modelViewMatrix*vec4(origin,1.)).xyz;
  float d=-p.z;
  vec2 focal=vec2(projectionMatrix[0][0],projectionMatrix[1][1]);
  #ifdef LIGHT_POINT
  if(d<=1.+2.8*sigma.x){gl_Position=vec4(2.,2.,2.,1.);return;}
  vec2 axis=focal*max(sigma.x/d,pixelSigma/focal.y);
  radius=2.8*position.xy;
  ink=vec4(tint*pigment.rgb,pigment.a*intensity);
  vec4 clip=projectionMatrix*vec4(p,1.);
  clip.xy+=clip.w*axis*radius;
  #else
  mat3 rows=transpose(mat3(modelViewMatrix));
  vec4 q=normalize(orientation);
  vec3 vz=unrotate(q,rows[2])*sigma;
  float support=2.8*length(vz),start=support+1.+focusDepth;
  if(d<=start){gl_Position=vec4(2.,2.,2.,1.);return;}
  vec2 slope=clamp(p.xy/d,-1.3/focal,1.3/focal);
  vec3 dx=focal.x/d*(unrotate(q,rows[0])*sigma+slope.x*vz);
  vec3 dy=focal.y/d*(unrotate(q,rows[1])*sigma+slope.y*vz);
  float a=sqrt(max(1e-10,dot(dx,dx))), b=dot(dx,dy)/a;
  float c=sqrt(max(1e-10,dot(dy,dy)-b*b));
  radius=2.8*position.xy;
  ink=vec4(tint*pigment.rgb,pigment.a*intensity*smoothstep(start,start+support,d));
  vec4 clip=projectionMatrix*vec4(p,1.);
  clip.xy+=clip.w*vec2(a*radius.x,b*radius.x+c*radius.y);
  #endif
  gl_Position=clip;
}`;
const fragmentShader = `
varying vec2 radius;varying vec4 ink;
void main(){float kernel=gaussian(radius);
  #ifdef LIGHT_POINT
  float core=kernel*kernel*kernel;
  float a=ink.a*(.47*kernel+.9*core);
  vec3 rgb=mix(ink.rgb,vec3(1.,.99,.76),.55*core);
  #else
  float a=ink.a*kernel;
  vec3 rgb=ink.rgb;
  #endif
  if(a<.004)discard;
  gl_FragColor=vec4(rgb,a);
  #include <colorspace_fragment>
}`;

// Alpha volumes sort on a change in local view direction. Additive emitters
// use immutable attributes and never sort or upload positions during flight.
export class GaussianBatch {
  readonly mesh;
  readonly count;
  readonly instanceBytes: number;
  private readonly ids: number[];
  private readonly depth: Float32Array;
  private readonly last = new Vector3(Infinity, 0, 0);
  private readonly columns: {
    attribute: InstancedBufferAttribute;
    source: ArrayLike<number>;
  }[] = [];
  private readonly centers: Float32Array;
  private readonly style: GaussianStyle;

  constructor(points: readonly GaussianSplat[], style: GaussianStyle) {
    this.style = style;
    this.count = points.length;
    this.ids = style.blend === "alpha" ? points.map((_, i) => i) : [];
    this.depth = new Float32Array(this.ids.length);
    const geometry = instancedQuad();
    geometry.instanceCount = this.count;
    const attach = (
      name: string,
      source: Float32Array | Int16Array | Uint8Array,
      size: number,
      normalized = false,
    ) => {
      const attribute = new InstancedBufferAttribute(
        this.ids.length ? source.slice() : source,
        size,
        normalized,
      );
      geometry.setAttribute(name, attribute);
      this.columns.push({ attribute, source });
    };
    this.centers = new Float32Array(this.count * 3);
    const scaleAxes = style.lightPoint ? 1 : 3;
    const scales = new Float32Array(this.count * scaleAxes);
    const rotations = style.lightPoint ? null : new Int16Array(this.count * 4);
    const colors = new Uint8Array(this.count * 4);
    const motion = style.animated ? new Uint8Array(this.count * 4) : null;
    const color = new Color();
    const byte = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 255);
    for (const [i, point] of points.entries()) {
      const rotation = point.rotation ?? [0, 0, 0, 1];
      const norm = Math.hypot(...rotation);
      if (
        !point.p.every(Number.isFinite) ||
        !point.s.every((s) => s > 0 && Number.isFinite(s)) ||
        !(norm > 0 && Number.isFinite(norm)) ||
        !Number.isFinite(point.a)
      ) {
        throw Error("Invalid Gaussian instance " + i);
      }
      this.centers.set(point.p, 3 * i);
      if (scaleAxes === 1) scales[i] = point.s[0];
      else scales.set(point.s, 3 * i);
      if (rotations)
        for (let j = 0; j < 4; j++)
          rotations[4 * i + j] = Math.round((rotation[j] / norm) * 32767);
      color.set(point.c);
      colors.set(
        [byte(color.r), byte(color.g), byte(color.b), byte(point.a)],
        4 * i,
      );
      if (motion && point.motion) {
        const m = point.motion,
          turns = m.phase / (2 * Math.PI);
        motion.set(
          [
            byte(turns - Math.floor(turns)),
            byte(m.frequency / 2),
            byte(m.amplitude / 8),
            byte(m.pulse ?? 0),
          ],
          4 * i,
        );
      }
    }
    attach("center", this.centers, 3);
    attach("sigma", scales, scaleAxes);
    if (rotations) attach("orientation", rotations, 4, true);
    attach("pigment", colors, 4, true);
    if (motion) attach("oscillation", motion, 4, true);
    this.instanceBytes = this.columns.reduce(
      (n, c) => n + c.attribute.array.byteLength,
      0,
    );
    this.mesh = new Mesh(
      geometry,
      gaussianMaterial(style.blend, {
        defines: {
          ...(motion && { MOTION: 1 }),
          ...(style.lightPoint && { LIGHT_POINT: 1 }),
        },
        uniforms: {
          clock: { value: 0 },
          focusDepth: { value: 0 },
          gain: { value: 1 },
          pixelSigma: { value: 0 },
          tint: { value: new Color(1, 1, 1) },
        },
        vertexShader,
        fragmentShader,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = style.blend === "alpha" ? 2 : 3;
  }

  update(
    camera: PerspectiveCamera,
    focusDepth: number,
    seconds: number,
    gain = 1,
  ) {
    this.mesh.visible = gain > 0.004 && this.count > 0;
    if (!this.mesh.visible) return;
    const u = this.mesh.material.uniforms;
    u.clock.value = seconds;
    u.gain.value = gain;
    u.focusDepth.value = this.style.behindFocus ? focusDepth : 0;
    if (!this.ids.length) return;
    // Include the batch's parent transform for attachable local-space volumes.
    this.mesh.updateWorldMatrix(true, false);
    this.mesh.modelViewMatrix.multiplyMatrices(
      camera.matrixWorldInverse,
      this.mesh.matrixWorld,
    );
    const e = this.mesh.modelViewMatrix.elements;
    if (
      Math.abs(e[2] - this.last.x) +
        Math.abs(e[6] - this.last.y) +
        Math.abs(e[10] - this.last.z) <
      0.009
    )
      return;
    this.last.set(e[2], e[6], e[10]);
    let sorted = true;
    for (let k = 0; k < this.count; k++) {
      const i = this.ids[k];
      const j = i * 3;
      this.depth[i] =
        e[2] * this.centers[j] +
        e[6] * this.centers[j + 1] +
        e[10] * this.centers[j + 2];
      const prev = this.ids[k - 1];
      if (
        k &&
        (this.depth[prev] > this.depth[i] ||
          (this.depth[prev] === this.depth[i] && prev > i))
      )
        sorted = false;
    }
    if (sorted) return;
    this.ids.sort((a, b) => this.depth[a] - this.depth[b] || a - b);
    for (const { attribute, source } of this.columns) {
      const size = attribute.itemSize,
        dst = attribute.array;
      for (let i = 0; i < this.count; i++) {
        const from = this.ids[i] * size;
        for (let j = 0; j < size; j++) dst[i * size + j] = source[from + j];
      }
      attribute.needsUpdate = true;
    }
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
