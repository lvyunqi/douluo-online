import {
  BufferAttribute,
  Color,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PerspectiveCamera,
  ShaderMaterial,
  Vector3,
} from "three";
import type { Splat } from "./forest-art";

/** Project authored 3D Gaussian covariances into screen space (one instanced draw). */
export class Gaussians {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private ids: number[];
  private attrs: InstancedBufferAttribute[];
  private last = new Vector3(4, 4, 4);
  constructor(readonly points: Splat[]) {
    const geometry = new InstancedBufferGeometry();
    geometry.setAttribute(
      "position",
      new BufferAttribute(
        new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]),
        3,
      ),
    );
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    this.attrs = [3, 4, 4].map(
      (n) =>
        new InstancedBufferAttribute(new Float32Array(n * points.length), n),
    );
    for (const [i, name] of ["center", "sigma", "pigment"].entries())
      geometry.setAttribute(name, this.attrs[i]);
    geometry.instanceCount = points.length;
    this.ids = points.map((_, i) => i);
    const material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      uniforms: { focusDepth: { value: 0 } },
      vertexShader: `attribute vec3 center;attribute vec4 sigma,pigment;
      uniform float focusDepth;varying vec2 offset;varying vec4 ink;
      void main(){
        vec3 p=(viewMatrix*vec4(center,1.)).xyz;
        float d=-p.z;
        vec3 viewZ=vec3(viewMatrix[0].z,viewMatrix[1].z,viewMatrix[2].z);
        // The drawn ellipsoid has 2.8 standard deviations of support. Perspective
        // linearization breaks down when this support reaches the camera.
        float support=2.8*length(viewZ*sigma.xyz);
        float start=support+1.+sigma.w*focusDepth;
        offset=position.xy*2.8;ink=pigment;
        if(d<=start){gl_Position=vec4(2.,2.,2.,1.);return;}
        ink.a*=smoothstep(start,start+support,d);
        vec2 focal=vec2(projectionMatrix[0][0],projectionMatrix[1][1]);
        // Bound off-axis derivatives outside the viewport.
        vec2 slope=clamp(p.xy/d,-1.3/focal,1.3/focal);
        vec3 jx=focal.x/d*(vec3(viewMatrix[0].x,viewMatrix[1].x,viewMatrix[2].x)+slope.x*viewZ)*sigma.xyz;
        vec3 jy=focal.y/d*(vec3(viewMatrix[0].y,viewMatrix[1].y,viewMatrix[2].y)+slope.y*viewZ)*sigma.xyz;
        float a=sqrt(max(1e-9,dot(jx,jx))),b=dot(jx,jy)/a,c=sqrt(max(1e-9,dot(jy,jy)-b*b));
        vec4 clip=projectionMatrix*vec4(p,1.);
        clip.xy+=clip.w*vec2(a*offset.x,b*offset.x+c*offset.y);gl_Position=clip;}`,
      fragmentShader: `varying vec2 offset;varying vec4 ink;void main(){float a=ink.a*exp(-.5*dot(offset,offset));if(a<.005)discard;gl_FragColor=vec4(ink.rgb,a);
      #include <colorspace_fragment>
      }`,
    });
    this.mesh = new Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
  }
  update(camera: PerspectiveCamera, focusDepth: number) {
    this.mesh.material.uniforms.focusDepth.value = focusDepth;
    const e = camera.matrixWorldInverse.elements;
    if (
      Math.abs(e[2] - this.last.x) +
        Math.abs(e[6] - this.last.y) +
        Math.abs(e[10] - this.last.z) <
      0.009
    )
      return;
    this.last.set(e[2], e[6], e[10]);
    const depth = (id: number) => {
      const p = this.points[id].p;
      return e[2] * p[0] + e[6] * p[1] + e[10] * p[2];
    };
    this.ids.sort((a, b) => depth(a) - depth(b) || a - b);
    const c = new Color();
    for (const [i, id] of this.ids.entries()) {
      const s = this.points[id];
      c.set(s.c);
      this.attrs[0].setXYZ(i, ...s.p);
      this.attrs[1].setXYZW(i, ...s.s, s.kind === "mist" ? 1 : 0);
      this.attrs[2].setXYZW(i, c.r, c.g, c.b, s.a);
    }
    for (const attr of this.attrs) attr.needsUpdate = true;
  }
  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
