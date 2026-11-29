import {
  BufferAttribute,
  DoubleSide,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  ShaderMaterial,
} from "three";
import { HeroFigures, skinColor, skinning, lighting } from "./hero-model";
import { sampleSurface } from "./hero-surface";
import { localSkin } from "./hero";

// A depth-tested anisotropic Gaussian per sampled surface texel. The orientation of its
// long axis and its centre follow the same two weighted bone matrices as the mesh.
export class HeroSplats {
  private image?: HTMLImageElement;
  private tipGeometry?: InstancedBufferGeometry;
  private fullGeometry?: InstancedBufferGeometry;
  readonly mesh = new Mesh(
    new InstancedBufferGeometry(),
    new ShaderMaterial({
      transparent: true,
      depthWrite: true,
      side: DoubleSide,
      forceSinglePass: true,
      uniforms: {
        joints: { value: null },
        atlas: { value: null },
        expression: { value: 0 },
        flash: { value: 0 },
      },
      vertexShader:
        skinning +
        lighting +
        `attribute vec3 centre; attribute vec3 surfaceNormal;attribute vec2 texel;attribute float size;
    varying vec2 coord;varying vec2 radius;
    void main(){mat4 bone=skin();light=skinLight(bone,surfaceNormal);mat4 m=modelViewMatrix*bone; vec4 p=m*vec4(centre,1.);
      vec2 axis=normalize(mat3(m)[1].xy+vec2(0.,.0001));
      radius=position.xy*2.; coord=texel;
      p.xy+=size*(axis*position.y+vec2(axis.y,-axis.x)*position.x*.86);
      gl_Position=projectionMatrix*p;}`,
      fragmentShader:
        skinColor +
        `varying vec2 radius;
    void main(){vec4 p=pigment();float a=min(1.,1.75*exp(-.5*dot(radius,radius)))*p.a;
      if(a<.2)discard;gl_FragColor=vec4(p.rgb,a);}`,
    }),
  );
  constructor() {
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
  }
  update(body: ReturnType<HeroFigures["create"]>, full: boolean) {
    if (this.image !== localSkin) {
      this.tipGeometry?.dispose();
      this.fullGeometry?.dispose();
      this.tipGeometry = this.fullGeometry = undefined;
      this.image = localSkin;
    }
    let cloud = full ? this.fullGeometry : this.tipGeometry;
    if (!cloud) {
      const { positions, bones, uv, radii, normals } = sampleSurface(
        localSkin,
        full ? "full" : "tips",
      );
      cloud = new InstancedBufferGeometry();
      cloud.setAttribute(
        "position",
        new BufferAttribute(
          new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]),
          3,
        ),
      );
      cloud.setIndex([0, 1, 2, 0, 2, 3]);
      for (const [key, data, n] of [
        ["centre", positions, 3],
        ["binding", bones, 3],
        ["texel", uv, 2],
        ["size", radii, 1],
      ] as const)
        cloud.setAttribute(
          key,
          new InstancedBufferAttribute(new Float32Array(data), n),
        );
      cloud.setAttribute(
        "surfaceNormal",
        new InstancedBufferAttribute(new Int8Array(normals), 3, true),
      );
      cloud.instanceCount = radii.length;
      if (full) this.fullGeometry = cloud;
      else this.tipGeometry = cloud;
    }
    this.mesh.geometry = cloud;
    this.mesh.material.uniforms = body.material.uniforms;
    this.mesh.position.copy(body.position);
    this.mesh.quaternion.copy(body.quaternion);
  }
}
