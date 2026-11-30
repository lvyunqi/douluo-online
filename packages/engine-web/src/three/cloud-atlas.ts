import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, Mesh, OrthographicCamera, Scene,
  ShaderMaterial, WebGLRenderTarget, type WebGLRenderer,
} from "three";

export interface CloudWeather {
  phase: number;
  density: number;
  light: number;
}

/** Jittered ray march into strips. The complete atlas remains available during a rebake. */
export class CloudAtlas {
  private current: WebGLRenderTarget;
  private next: WebGLRenderTarget;
  private readonly geometry: BufferGeometry;
  private readonly material: ShaderMaterial;
  private readonly camera = new OrthographicCamera();
  private readonly scene = new Scene();
  private readonly clearColor = new Color();
  private cursor = 0;
  private ready = false;
  private requested = false;
  readonly width: number;
  readonly height: number;
  readonly strips: number;
  readonly passes: number;

  constructor(
    width = 384,
    height = 192,
    strips = 12,
    passes = 3,
  ) {
    if (![width, height, strips, passes].every(Number.isSafeInteger)
      || width < 4 || height < 4 || width > 2048 || height > 1024 || strips < 1 || strips > height
      || passes < 1 || passes > 8)
      throw new RangeError("Invalid sky atlas budget");
    this.width = width;
    this.height = height;
    this.strips = strips;
    this.passes = passes;
    this.current = new WebGLRenderTarget(width, height, { depthBuffer: false });
    this.next = new WebGLRenderTarget(width, height, { depthBuffer: false });
    this.geometry = new BufferGeometry().setAttribute("position",
      new BufferAttribute(new Float32Array([-1,-1,0, 3,-1,0, -1,3,0]), 3));
    this.material = new ShaderMaterial({
      depthTest: false, depthWrite: false, transparent: true, premultipliedAlpha: true,
      blending: AdditiveBlending,
      uniforms: {
        uPhase: { value: 0 }, uCoverage: { value: 0.55 }, uLight: { value: 1 },
        uJitter: { value: 0.5 }, uWeight: { value: 1 / passes },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() { vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }`,
      fragmentShader: `
        varying vec2 vUv;
        uniform float uPhase,uCoverage,uLight,uJitter,uWeight;
        float hash(vec3 p) {
          p=fract(p*.1031); p+=dot(p,p.yzx+33.33);
          return fract((p.x+p.y)*p.z);
        }
        float noise(vec3 p) {
          vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
          float a=mix(hash(i),hash(i+vec3(1,0,0)),f.x);
          float b=mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x);
          float c=mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x);
          float d=mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x);
          return mix(mix(a,b,f.y),mix(c,d,f.y),f.z);
        }
        void main() {
          float az=vUv.x*6.28318530718, el=vUv.y*1.57079632679;
          vec3 ray=vec3(cos(az)*cos(el),sin(el),sin(az)*cos(el));
          float up=max(.025,ray.y);
          float visible=smoothstep(.026,.12,up);
          if(visible<.001){gl_FragColor=vec4(0.);return;}
          vec4 cloud=vec4(0.);
          for(int i=0;i<13;i++){
            float t=(float(i)+uJitter)/13.;
            vec3 p=ray*(1.+t*.72)/up+vec3(uPhase,0.,uPhase*.32);
            float coarse=noise(p*vec3(.62,1.15,.62));
            float detail=noise(p*vec3(2.2,3.0,2.2));
            float shape=smoothstep(.02,.24,t)*(1.-smoothstep(.57,.96,t));
            float dense=smoothstep(.72-uCoverage*.27,.94-uCoverage*.27,coarse*.79+detail*.21)*shape;
            float opacity=clamp(dense*.73,0.,.8);
            vec3 dark=mix(vec3(.22,.27,.40),vec3(.55,.66,.77),uLight);
            vec3 bright=mix(vec3(.46,.44,.58),vec3(1.,.98,.89),uLight);
            vec3 lit=mix(dark,bright,clamp(t*.8+(1.-dense)*.36,0.,1.));
            cloud+=vec4(lit*opacity,opacity)*(1.-cloud.a);
            if(cloud.a>.985)break;
          }
          gl_FragColor=cloud*(visible*uWeight);
        }`,
    });
    const quad = new Mesh(this.geometry, this.material);
    quad.frustumCulled = false;
    this.scene.add(quad);
  }

  get texture() { return this.ready ? this.current.texture : null; }
  get progress() { return this.cursor / (this.strips * this.passes); }
  get busy() { return this.requested; }

  begin(weather: CloudWeather) {
    if (![weather.phase, weather.density, weather.light].every(Number.isFinite)) throw new RangeError("Invalid cloud weather");
    const u = this.material.uniforms;
    u.uPhase.value = weather.phase;
    u.uCoverage.value = Math.max(0, Math.min(1, weather.density));
    u.uLight.value = Math.max(0, Math.min(1, weather.light));
    this.cursor = 0;
    this.requested = true;
  }

  step(renderer: WebGLRenderer, budget = 2) {
    if (!this.requested || !Number.isFinite(budget) || budget < 1) return this.progress;
    const total = this.strips * this.passes;
    const target = renderer.getRenderTarget();
    const autoClear = renderer.autoClear;
    renderer.getClearColor(this.clearColor);
    const alpha = renderer.getClearAlpha();
    try {
      renderer.autoClear = false;
      if (this.cursor === 0) {
        this.next.scissorTest = false;
        renderer.setRenderTarget(this.next);
        renderer.setClearColor(0x000000, 0);
        renderer.clear(true, false, false);
      }
      const until = Math.min(total, this.cursor + Math.floor(budget));
      this.next.scissorTest = true;
      for (; this.cursor < until; this.cursor++) {
        const pass = Math.floor(this.cursor / this.strips), strip = this.cursor % this.strips;
        this.material.uniforms.uJitter.value = (pass + 0.5) / this.passes;
        const start = Math.floor(this.height * strip / this.strips);
        const end = Math.floor(this.height * (strip + 1) / this.strips);
        this.next.scissor.set(0, start, this.width, end - start);
        renderer.setRenderTarget(this.next);
        renderer.render(this.scene, this.camera);
      }
    } finally {
      this.next.scissorTest = false;
      renderer.setRenderTarget(target);
      renderer.setClearColor(this.clearColor, alpha);
      renderer.autoClear = autoClear;
    }
    if (this.cursor === total) {
      [this.current, this.next] = [this.next, this.current];
      this.requested = false;
      this.ready = true;
    }
    return this.progress;
  }

  dispose() {
    this.current.dispose(); this.next.dispose();
    this.material.dispose(); this.geometry.dispose();
  }
}
