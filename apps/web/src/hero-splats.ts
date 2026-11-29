import {
  DoubleSide,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  ShaderMaterial,
} from "three";
import { HeroFigures, skinColor, skinning, lighting } from "./hero-model";
import { sampleSurface } from "./hero-surface";
import { localSkin } from "./hero";
import { gaussianKernel, instancedQuad } from "./splat-geometry";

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
        "#define BYTE_WEIGHTS\n" +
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
        gaussianKernel +
        `varying vec2 radius;
    void main(){vec4 p=pigment();float a=min(1.,1.75*gaussian(radius))*p.a;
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
      cloud = instancedQuad();
      cloud.setAttribute(
        "centre",
        new InstancedBufferAttribute(new Float32Array(positions), 3),
      );
      cloud.setAttribute(
        "size",
        new InstancedBufferAttribute(new Float32Array(radii), 1),
      );
      cloud.setAttribute(
        "binding",
        new InstancedBufferAttribute(
          Uint8Array.from(bones, (v, i) =>
            i % 3 === 2 ? Math.round(v * 255) : v,
          ),
          3,
        ),
      );
      // Snap samples to texel centres before quantizing. A point on a UV seam
      // then keeps its selected pigment under nearest filtering on every layout.
      cloud.setAttribute(
        "texel",
        new InstancedBufferAttribute(
          Uint16Array.from(uv, (v, i) => {
            const dim =
              i % 2 === 0 ? localSkin.naturalWidth : localSkin.naturalHeight;
            return Math.round(
              ((Math.min(dim - 1, Math.floor(v * dim)) + 0.5) / dim) * 65535,
            );
          }),
          2,
          true,
        ),
      );
      cloud.setAttribute(
        "surfaceNormal",
        new InstancedBufferAttribute(new Int8Array(normals), 3, true),
      );
      cloud.instanceCount = radii.length;
      cloud.userData.pointBytes = Object.values(cloud.attributes).reduce(
        (total, attr) =>
          total +
          (attr instanceof InstancedBufferAttribute
            ? attr.array.byteLength
            : 0),
        0,
      );
      if (full) this.fullGeometry = cloud;
      else this.tipGeometry = cloud;
    }
    this.mesh.geometry = cloud;
    this.mesh.material.uniforms = body.material.uniforms;
    this.mesh.position.copy(body.position);
    this.mesh.quaternion.copy(body.quaternion);
  }
}
