import {
  BufferGeometry,
  DepthTexture,
  Float32BufferAttribute,
  Mesh,
  NearestFilter,
  OrthographicCamera,
  Scene,
  ShaderMaterial,
  SRGBColorSpace,
  UnsignedIntType,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  type PerspectiveCamera,
  type WebGLRenderer,
} from "three";

// Recover view-space planes on both sides of the pixel from the existing
// depth attachment. A triangle keeps a linear gradient in screen-space depth.
const fragment = `
uniform sampler2D sceneColor,sceneDepth;
uniform vec2 clipPlanes,rayScale;
uniform vec3 viewLight;
uniform float inkGain,sunGain;
float viewDepth(float depth){
  return clipPlanes.x*clipPlanes.y/(clipPlanes.y-depth*(clipPlanes.y-clipPlanes.x));
}
vec3 slopeNormal(vec2 ray,vec2 d,vec2 size){
  // d is the depth change from the centre along one pixel on each axis.
  vec3 x=vec3(ray*d.x+vec2(size.x,0.),-d.x);
  vec3 y=vec3(ray*d.y+vec2(0.,size.y),-d.y);
  return normalize(cross(x,y));
}
void main(){
  ivec2 p=ivec2(gl_FragCoord.xy), dimensions=textureSize(sceneDepth,0);
  float z=viewDepth(texelFetch(sceneDepth,p,0).r);
  vec4 color=texelFetch(sceneColor,p,0);
  float detail=1.-smoothstep(250.,440.,z);
  if(detail>0.){
    ivec2 reach=dimensions-1;
    float l=viewDepth(texelFetch(sceneDepth,ivec2(max(0,p.x-1),p.y),0).r);
    float r=viewDepth(texelFetch(sceneDepth,ivec2(min(reach.x,p.x+1),p.y),0).r);
    float d=viewDepth(texelFetch(sceneDepth,ivec2(p.x,max(0,p.y-1)),0).r);
    float u=viewDepth(texelFetch(sceneDepth,ivec2(p.x,min(reach.y,p.y+1)),0).r);
    vec2 behind=max(vec2(l,d),vec2(r,u))-z;
    vec2 bend=abs(vec2((r-z)+(l-z),(u-z)+(d-z)));
    // Scale the silhouette threshold with distance and ink only the near lip.
    vec2 edge=smoothstep(vec2(.003*z+.45),vec2(.012*z+.85),behind)
      *smoothstep(vec2(.002*z+.35),vec2(.008*z+.72),bend);
    float silhouette=max(edge.x,edge.y);
    float crease=0.;
    float sunWash=0.;
    if(silhouette>0. || max(bend.x,bend.y)>.016){
      vec2 stepSize=2.*rayScale/vec2(dimensions);
      vec2 ray=(2.*gl_FragCoord.xy/vec2(dimensions)-1.)*rayScale;
      vec2 a=vec2(z-l,z-d),b=vec2(r-z,u-z);
      vec2 pixelA=vec2(l,d)*stepSize,pixelB=vec2(r,u)*stepSize;
      if(silhouette<.8){
        vec3 nA=slopeNormal(ray,a,pixelA),nB=slopeNormal(ray,b,pixelB);
        crease=.36*smoothstep(.23,.74,1.-dot(nA,nB));
      }
      if(sunGain>0. && max(silhouette,crease)>0.){
        // At a silhouette, use the neighbor closest in depth on each axis.
        vec2 chooseA=step(abs(a),abs(b));
        vec3 n=slopeNormal(ray,mix(b,a,chooseA),mix(pixelB,pixelA,chooseA));
        float luminance=dot(color.rgb,vec3(.2126,.7152,.0722));
        sunWash=.52*sunGain*smoothstep(.12,.86,dot(n,viewLight))
          *smoothstep(.045,.22,luminance);
      }
    }
    float ink=max(silhouette,crease)*detail*inkGain*(1.-sunWash);
    // Green-black ink follows the pigment and stays readable at night.
    color.rgb=mix(color.rgb,color.rgb*vec3(.29,.36,.37),ink);
  }
  gl_FragColor=vec4(color.rgb,1.);
  #include <colorspace_fragment>
}`;

export class InkOutline {
  private readonly target = new WebGLRenderTarget(1, 1, {
    colorSpace: SRGBColorSpace,
    minFilter: NearestFilter,
    magFilter: NearestFilter,
    depthTexture: new DepthTexture(1, 1, UnsignedIntType),
  });
  private readonly post = new Scene();
  private readonly screen = new OrthographicCamera();
  private readonly uniforms = {
    sceneColor: { value: this.target.texture },
    sceneDepth: { value: this.target.depthTexture },
    clipPlanes: { value: new Vector2() },
    rayScale: { value: new Vector2() },
    viewLight: { value: new Vector3() },
    inkGain: { value: 0 },
    sunGain: { value: 0 },
  };

  constructor() {
    const triangle = new BufferGeometry();
    triangle.setAttribute(
      "position",
      new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3),
    );
    const copy = new Mesh(
      triangle,
      new ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: "void main(){gl_Position=vec4(position,1.);}",
        fragmentShader: fragment,
        depthWrite: false,
        depthTest: false,
      }),
    );
    copy.frustumCulled = false;
    this.post.add(copy);
  }

  render(
    renderer: WebGLRenderer,
    world: Scene,
    camera: PerspectiveCamera,
    gain: number,
    light: Vector3,
    sunGain: number,
  ) {
    if (gain <= 0) {
      renderer.render(world, camera);
      return;
    }
    const { width, height } = renderer.domElement;
    this.target.setSize(width, height);
    const projection = camera.projectionMatrix.elements;
    this.uniforms.clipPlanes.value.set(camera.near, camera.far);
    this.uniforms.rayScale.value.set(1 / projection[0], 1 / projection[5]);
    this.uniforms.inkGain.value = Math.min(1, gain * 0.82);
    this.uniforms.viewLight.value
      .copy(light)
      .transformDirection(camera.matrixWorldInverse);
    this.uniforms.sunGain.value = sunGain;
    renderer.setRenderTarget(this.target);
    renderer.render(world, camera);
    renderer.setRenderTarget(null);
    renderer.render(this.post, this.screen);
  }
}
