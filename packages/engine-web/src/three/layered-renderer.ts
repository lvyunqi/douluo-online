import {
  AlwaysDepth, BufferAttribute, BufferGeometry, DepthTexture, Matrix4, Mesh, OrthographicCamera,
  Scene, ShaderMaterial, SRGBColorSpace, UnsignedIntType, WebGLRenderTarget,
  type Camera, type WebGLRenderer,
} from "three";

/** Optional camera reprojection with a depth-tested sharp layer. */
export class LayeredRenderer {
  private readonly world = new WebGLRenderTarget(1, 1, {
    colorSpace: SRGBColorSpace,
    depthTexture: new DepthTexture(1, 1, UnsignedIntType),
  });
  private readonly camera = new OrthographicCamera();
  private readonly scene = new Scene();
  private readonly geometry: BufferGeometry;
  private readonly material: ShaderMaterial;
  private readonly previous = new Matrix4();
  private readonly combined = new Matrix4();
  private valid = false;

  constructor() {
    this.geometry = new BufferGeometry().setAttribute("position",
      new BufferAttribute(new Float32Array([-1,-1,0, 3,-1,0, -1,3,0]), 3));
    this.material = new ShaderMaterial({
      depthWrite: true, depthTest: true, depthFunc: AlwaysDepth,
      uniforms: {
        colorMap: { value: this.world.texture }, depthMap: { value: this.world.depthTexture },
        inverseCamera: { value: new Matrix4() }, previousCamera: { value: new Matrix4() }, gain: { value: 0 },
      },
      vertexShader: `
        varying vec2 vUv;
        void main(){vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.);}`,
      fragmentShader: `
        varying vec2 vUv;
        uniform sampler2D colorMap,depthMap;
        uniform mat4 inverseCamera,previousCamera;
        uniform float gain;
        void main(){
          float depth=texture2D(depthMap,vUv).r;
          vec3 color=texture2D(colorMap,vUv).rgb;
          if(gain>.001 && depth<.99999){
            vec4 world=inverseCamera*vec4(vUv*2.-1.,depth*2.-1.,1.);
            vec4 prior=previousCamera*world;
            if(prior.w>.001){
              vec2 delta=clamp((prior.xy/prior.w*.5+.5-vUv)*gain,vec2(-.045),vec2(.045));
              float total=1.;
              for(int i=1;i<=4;i++){
                vec2 uv=clamp(vUv+delta*(float(i)/4.),vec2(0.),vec2(1.));
                float other=texture2D(depthMap,uv).r;
                float k=1.-smoothstep(.003,.018,abs(depth-other));
                color+=texture2D(colorMap,uv).rgb*k;
                total+=k;
              }
              color/=total;
            }
          }
          gl_FragColor=vec4(color,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          gl_FragDepth=depth;
        }`,
    });
    const quad = new Mesh(this.geometry, this.material);
    quad.frustumCulled = false;
    this.scene.add(quad);
  }

  reset() { this.valid = false; }

  setSize(width: number, height: number) {
    if (this.world.width !== width || this.world.height !== height) {
      this.world.setSize(width, height);
      this.reset();
    }
  }

  /** World and sharp must share the camera and WebGL depth convention. */
  render(renderer: WebGLRenderer, world: Scene, sharp: Scene, camera: Camera, strength: number, redraw = false) {
    if (!redraw || !this.valid) {
      camera.updateMatrixWorld();
      this.combined.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      this.material.uniforms.inverseCamera.value.copy(this.combined).invert();
      this.material.uniforms.previousCamera.value.copy(this.previous);
      this.material.uniforms.gain.value = this.valid ? Math.max(0, Math.min(1, strength)) : 0;
    }
    const target = renderer.getRenderTarget(), auto = renderer.autoClear;
    try {
      renderer.autoClear = false;
      renderer.setRenderTarget(this.world);
      renderer.clear();
      renderer.render(world, camera);
      renderer.setRenderTarget(target);
      renderer.clear();
      renderer.render(this.scene, this.camera);
      renderer.render(sharp, camera);
    } finally {
      renderer.setRenderTarget(target);
      renderer.autoClear = auto;
    }
    this.previous.copy(this.combined);
    this.valid = true;
  }

  dispose() {
    this.world.dispose(); this.geometry.dispose(); this.material.dispose();
  }
}
