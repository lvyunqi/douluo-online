import {
  AddEquation, BufferAttribute, BufferGeometry, Color, CustomBlending, DoubleSide,
  DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, OneFactor,
  OrthographicCamera, Scene, ShaderMaterial, Vector2, Vector4, WebGLRenderTarget,
  type WebGLRenderer,
} from "three";

export const interactionGLSL = `
uniform sampler2D uInteraction;
uniform vec4 uInteractionRegion;
vec4 readInteraction(vec2 world) {
  vec2 uv = (world - uInteractionRegion.xy) * uInteractionRegion.z + .5;
  if (uInteractionRegion.w < .5 || any(lessThan(uv,vec2(0.))) || any(greaterThan(uv,vec2(1.)))) return vec4(0.);
  vec4 s = texture2D(uInteraction, uv);
  s.rg = (s.rg * 255. - 128.) / 127.;
  return s;
}`;

const vertex = `
varying vec2 vUv;
void main() { vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }`;

/** Three portable RGBA8 targets. Signed bend, agitation and foam share the history texture. */
export class InteractionTexture {
  private front: WebGLRenderTarget;
  private back: WebGLRenderTarget;
  private readonly impulses: WebGLRenderTarget;
  private readonly camera = new OrthographicCamera();
  private readonly stampScene = new Scene();
  private readonly updateScene = new Scene();
  private readonly lines: InstancedBufferAttribute;
  private readonly vectors: InstancedBufferAttribute;
  private readonly stampGeometry = new InstancedBufferGeometry();
  private readonly stampMaterial: ShaderMaterial;
  private readonly updateGeometry: BufferGeometry;
  private readonly updateMaterial: ShaderMaterial;
  private readonly centre = new Vector2();
  private readonly clearColor = new Color();
  private count = 0;
  private valid = false;
  readonly size: number;
  readonly extent: number;
  readonly capacity: number;

  readonly uniforms = {
    uInteraction: { value: null as WebGLRenderTarget["texture"] | null },
    uInteractionRegion: { value: new Vector4() },
  };

  constructor(size = 256, extent = 56, capacity = 384) {
    if (!Number.isInteger(size) || size < 16 || size > 1024 || !Number.isFinite(extent) || extent <= 0
      || !Number.isInteger(capacity) || capacity < 1 || capacity > 8192)
      throw new RangeError("Invalid interaction texture budget");
    this.size = size;
    this.extent = extent;
    this.capacity = capacity;
    const target = () => new WebGLRenderTarget(size, size, { depthBuffer: false });
    this.front = target(); this.back = target(); this.impulses = target();
    this.uniforms.uInteraction.value = this.front.texture;
    this.lines = new InstancedBufferAttribute(new Float32Array(4 * capacity), 4).setUsage(DynamicDrawUsage);
    this.vectors = new InstancedBufferAttribute(new Float32Array(4 * capacity), 4).setUsage(DynamicDrawUsage);
    this.stampGeometry.setAttribute("position", new BufferAttribute(new Float32Array([-1,-1,0, 1,-1,0, -1,1,0, 1,1,0]), 3));
    this.stampGeometry.setIndex([0, 1, 2, 2, 1, 3]);
    this.stampGeometry.setAttribute("aLine", this.lines);
    this.stampGeometry.setAttribute("aVector", this.vectors);
    this.stampMaterial = new ShaderMaterial({
      uniforms: { uCentre: { value: this.centre }, uScale: { value: 2 / extent } },
      depthWrite: false, depthTest: false, side: DoubleSide, transparent: true,
      blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneFactor,
      vertexShader: `
        attribute vec4 aLine, aVector;
        uniform vec2 uCentre;
        uniform float uScale;
        varying vec2 vWorld;
        varying vec4 vLine, vVector;
        void main() {
          vec2 start = min(aLine.xy,aLine.zw) - aVector.z;
          vec2 stop = max(aLine.xy,aLine.zw) + aVector.z;
          vWorld = mix(start, stop, position.xy * .5 + .5);
          vLine = aLine; vVector = aVector;
          gl_Position = vec4((vWorld-uCentre)*uScale,0.,1.);
        }`,
      fragmentShader: `
        varying vec2 vWorld;
        varying vec4 vLine, vVector;
        void main() {
          vec2 start = vWorld - vLine.xy, delta = vLine.zw - vLine.xy;
          vec2 offset = start - delta * clamp(dot(start,delta)/max(dot(delta,delta),.0001),0.,1.);
          float f = 1. - smoothstep(0.,vVector.z,length(offset));
          vec2 direction = vVector.xy;
          gl_FragColor = (vec4(max(direction,0.), max(-direction,0.)) + vVector.w*.15) * f;
        }`,
    });
    const stamp = new Mesh(this.stampGeometry, this.stampMaterial);
    stamp.frustumCulled = false;
    this.stampScene.add(stamp);
    this.updateGeometry = new BufferGeometry().setAttribute("position",
      new BufferAttribute(new Float32Array([-1,-1,0, 3,-1,0, -1,3,0]), 3));
    this.updateMaterial = new ShaderMaterial({
      uniforms: {
        uOld: { value: this.front.texture }, uImpulse: { value: this.impulses.texture },
        uShift: { value: new Vector2() }, uDecay: { value: new Vector4() }, uValid: { value: 0 },
      },
      vertexShader: vertex, depthWrite: false, depthTest: false,
      fragmentShader: `
        uniform sampler2D uOld, uImpulse;
        uniform vec2 uShift;
        uniform vec4 uDecay;
        uniform float uValid;
        varying vec2 vUv;
        void main() {
          vec2 p = vUv + uShift;
          vec4 h = vec4(0.);
          if (uValid > .5 && all(greaterThanEqual(p,vec2(0.))) && all(lessThanEqual(p,vec2(1.)))) {
            h = texture2D(uOld,p);
            h.rg = (h.rg * 255. - 128.) / 127.;
          }
          vec4 f = texture2D(uImpulse,vUv);
          vec2 raw = f.rg - f.ba;
          float power = dot(f, vec4(.65));
          vec2 leaving = sign(h.rg) * min(abs(h.rg)*uDecay.x, max(abs(h.rg)-1./127.,0.));
          vec2 bend = clamp(leaving + raw*uDecay.y, -1., 1.);
          vec2 rest = max(min(h.ba*uDecay.zw,h.ba-1./255.),0.);
          gl_FragColor = vec4((bend * 127. + 128.) / 255., clamp(rest+power*vec2(.65,.36),0.,1.));
        }`,
    });
    const pass = new Mesh(this.updateGeometry, this.updateMaterial);
    pass.frustumCulled = false;
    this.updateScene.add(pass);
  }

  get bytes() { return this.size * this.size * 12; }
  get queued() { return this.count; }

  add(ax: number, az: number, bx: number, bz: number, dirX: number, dirZ: number, radius: number, amount: number) {
    if (this.count >= this.capacity || !(radius > 0 && amount > 0)) return false;
    this.lines.setXYZW(this.count, ax, az, bx, bz);
    this.vectors.setXYZW(this.count, dirX * amount, dirZ * amount, radius, amount);
    this.count++;
    return true;
  }

  reset() {
    this.valid = false;
    this.count = 0;
    this.uniforms.uInteractionRegion.value.w = 0;
  }

  update(renderer: WebGLRenderer, x: number, z: number, dt: number) {
    const texel = this.extent / this.size;
    const nx = Math.round(x / texel) * texel, nz = Math.round(z / texel) * texel;
    const u = this.updateMaterial.uniforms;
    u.uShift.value.set((nx - this.centre.x) / this.extent, (nz - this.centre.y) / this.extent);
    this.centre.set(nx, nz);
    u.uOld.value = this.front.texture;
    u.uValid.value = Number(this.valid);
    u.uDecay.value.set(Math.exp(-dt * 2.8), -Math.expm1(-dt * 22), Math.exp(-dt * 2), Math.exp(-dt * 0.9));
    this.stampGeometry.instanceCount = this.count;
    if (this.count) {
      this.lines.clearUpdateRanges(); this.vectors.clearUpdateRanges();
      this.lines.addUpdateRange(0, this.count * 4); this.vectors.addUpdateRange(0, this.count * 4);
      this.lines.needsUpdate = this.vectors.needsUpdate = true;
    }
    const target = renderer.getRenderTarget(), autoClear = renderer.autoClear;
    renderer.getClearColor(this.clearColor);
    const alpha = renderer.getClearAlpha();
    try {
      renderer.autoClear = false;
      renderer.setClearColor(0x000000, 0);
      renderer.setRenderTarget(this.impulses);
      renderer.clear(true, false, false);
      if (this.count) renderer.render(this.stampScene, this.camera);
      renderer.setRenderTarget(this.back);
      renderer.render(this.updateScene, this.camera);
    } finally {
      renderer.setRenderTarget(target);
      renderer.setClearColor(this.clearColor, alpha);
      renderer.autoClear = autoClear;
    }
    [this.front, this.back] = [this.back, this.front];
    this.count = 0;
    this.valid = true;
    this.uniforms.uInteraction.value = this.front.texture;
    this.uniforms.uInteractionRegion.value.set(nx, nz, 1 / this.extent, 1);
  }

  dispose() {
    this.front.dispose(); this.back.dispose(); this.impulses.dispose();
    this.stampGeometry.dispose(); this.stampMaterial.dispose();
    this.updateGeometry.dispose(); this.updateMaterial.dispose();
  }
}
