import * as T from "three";

const vertex = `
varying vec2 vNdc;
void main(){vNdc=position.xy;gl_Position=vec4(position.xy,0.,1.);}
`;
const fragment = `
precision highp float;
varying vec2 vNdc;
uniform mat4 uCameraWorld;
uniform vec2 uProjScale;
uniform float uTime;
float hash21(vec2 p){
  p=fract(p*vec2(123.34,456.21));
  p+=dot(p,p+45.32);
  return fract(p.x*p.y);
}
float noise2(vec2 p){
  vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash21(i),hash21(i+vec2(1.,0.)),f.x),mix(hash21(i+vec2(0.,1.)),hash21(i+1.),f.x),f.y);
}
float cloudShape(vec2 p){
  float sum=0.,weight=.54;
  for(int i=0;i<4;i++){sum+=weight*noise2(p);p=p*1.93+vec2(13.7,-5.3);weight*=.48;}
  return sum;
}
void main(){
  vec3 ray=normalize(mat3(uCameraWorld)*vec3(vNdc*uProjScale,-1.));
  float height=clamp(ray.y,0.,1.);
  vec3 color=mix(vec3(.72,.825,.826),vec3(.105,.245,.432),pow(height,.76));
  color+=vec3(.19,.15,.105)*exp(-max(ray.y,0.)*52.)*.38;
  if(ray.y>.035){
    vec2 uv=ray.xz*(.38/max(ray.y,.13))+vec2(uTime*.0031,-uTime*.0009);
    float broad=cloudShape(uv*1.42+vec2(18.1,9.4));
    float wisps=noise2(uv*5.+vec2(-11.,3.));
    float cloud=smoothstep(.585,.71,broad+wisps*.105)*.73*smoothstep(.045,.17,ray.y);
    float sun=pow(max(dot(ray,normalize(vec3(-.38,.78,.50))),0.),54.);
    float rim=smoothstep(.43,.78,broad+wisps*.08);
    color=mix(color,vec3(1.,.966,.85)*(1.-rim*.11),cloud);
    color+=vec3(1.,.78,.48)*sun*.19;
  }
  gl_FragColor=vec4(color,1.);
  #include <colorspace_fragment>
}
`;

export class PaintedAtmosphere {
  constructor(scene) {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute(
      "position",
      new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3),
    );
    this.uniforms = {
      uCameraWorld: { value: new T.Matrix4() },
      uProjScale: { value: new T.Vector2(1, 1) },
      uTime: { value: 0 },
    };
    this.material = new T.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: vertex,
      fragmentShader: fragment,
      depthTest: false,
      depthWrite: false,
      fog: false,
    });
    this.mesh = new T.Mesh(geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1000;
    this.mesh.onBeforeRender = (_renderer, _scene, camera) => {
      this.uniforms.uCameraWorld.value.copy(camera.matrixWorld);
      this.uniforms.uProjScale.value.set(
        1 / camera.projectionMatrix.elements[0],
        1 / camera.projectionMatrix.elements[5],
      );
    };
    scene.add(this.mesh);
  }
  update(seconds) {
    this.uniforms.uTime.value = seconds;
  }
}
