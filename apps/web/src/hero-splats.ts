import {
  DoubleSide,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
} from "three";
import { HeroFigures, skinColor, skinning, lighting } from "./hero-model";
import { sampleSurface } from "./hero-surface";
import { localSkin } from "./hero";
import { gaussianMaterial, instancedQuad, orientedFootprint } from "@game-engine/render-gaussian";

// A depth-tested anisotropic Gaussian per sampled surface texel. The orientation of its
// long axis and its centre follow the same two weighted bone matrices as the mesh.
export class HeroSplats {
  private readonly blank = new InstancedBufferGeometry();
  private image?: HTMLImageElement;
  private tipGeometry?: InstancedBufferGeometry;
  private fullGeometry?: InstancedBufferGeometry;
  readonly mesh = new Mesh(
    this.blank,
    gaussianMaterial("surface", {
      side: DoubleSide,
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
        orientedFootprint +
        `attribute vec3 centre; attribute vec3 surfaceNormal;attribute vec2 texel;attribute float size;
    varying vec2 coord;varying vec2 radius;
    void main(){mat4 bone=skin();light=skinLight(bone,surfaceNormal);mat4 m=modelViewMatrix*bone; vec4 p=m*vec4(centre,1.);
      radius=position.xy*2.; coord=texel;
      p.xy+=footprint(position.xy,mat3(m)[1].xy,size*vec2(.86,1.));
      gl_Position=projectionMatrix*p;}`,
      fragmentShader:
        skinColor +
        `varying vec2 radius;
    void main(){vec4 p=pigment();float a=min(1.,1.75*gaussian(radius))*p.a;
      if(a<.2)discard;gl_FragColor=sRGBTransferEOTF(vec4(p.rgb,a));
      #include <colorspace_fragment>
      }`,
    }),
  );
  constructor() {
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
  }
  dispose() {
    this.blank.dispose();
    this.tipGeometry?.dispose();
    this.fullGeometry?.dispose();
    this.mesh.material.dispose();
    this.mesh.removeFromParent();
  }
  update(body: ReturnType<HeroFigures["create"]>, full: boolean, skin = localSkin) {
    if (this.image !== skin) {
      this.tipGeometry?.dispose();
      this.fullGeometry?.dispose();
      this.tipGeometry = this.fullGeometry = undefined;
      this.image = skin;
    }
    let cloud = full ? this.fullGeometry : this.tipGeometry;
    if (!cloud) {
      const { positions, bones, uv, radii, normals } = sampleSurface(
        skin,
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
              i % 2 === 0 ? skin.naturalWidth : skin.naturalHeight;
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
