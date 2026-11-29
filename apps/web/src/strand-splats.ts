import { Color, InstancedBufferAttribute, Mesh, Sphere, Vector3 } from "three";
import type { EnvironmentUniforms } from "./environment";
import {
  StrandMotion,
  prepareChain,
  type ChainShape,
} from "./secondary-motion";
import { gaussianMaterial } from "./gaussian";
import { instancedQuad, orientedFootprint } from "./splat-geometry";

export interface StrandPart extends ChainShape {
  radius: number;
  tipRadius: number;
  color: string;
  tipColor: string;
  response: number;
}

// Build once per species. Each splat stores the two neighbouring node indices,
// its arc fraction and radius. Only the node palette changes during animation.
export function strandAsset(parts: readonly StrandPart[]) {
  const geometry = instancedQuad(),
    samples: number[] = [],
    colors: number[] = [];
  const tint = new Color(),
    rootColor = new Color(),
    endColor = new Color();
  let nodeCount = 0,
    reach = 0;
  const shapes = parts.map(prepareChain);
  for (const [n, part] of parts.entries()) {
    if (
      !(part.radius > 0) ||
      !Number.isFinite(part.radius) ||
      !Number.isFinite(part.tipRadius) ||
      part.tipRadius < 0
    )
      throw Error("Invalid strand radius");
    rootColor.set(part.color);
    endColor.set(part.tipColor);
    let pathLength = 0;
    for (let edge = 0; edge < part.nodes.length - 1; edge++) {
      const length = shapes[n].lengths[edge];
      pathLength += length;
      const count = Math.max(2, Math.ceil(length / (part.radius * 0.9)));
      for (let i = 0; i < count; i++) {
        const t = (i + 0.5) / count,
          along = (edge + t) / (part.nodes.length - 1);
        const radius = part.radius + (part.tipRadius - part.radius) * along;
        samples.push(nodeCount + edge, t, radius, length / count);
        tint.copy(rootColor).lerp(endColor, along);
        colors.push(tint.r, tint.g, tint.b);
      }
    }
    reach = Math.max(
      reach,
      Math.hypot(...part.nodes[0]) +
        pathLength +
        2 * Math.max(part.radius, part.tipRadius),
    );
    nodeCount += part.nodes.length;
  }
  if (nodeCount < 2 || nodeCount > 64)
    throw Error("A strand batch supports 2–64 nodes");
  geometry.setAttribute(
    "sampleInfo",
    new InstancedBufferAttribute(new Float32Array(samples), 4),
  );
  geometry.setAttribute(
    "pigment",
    new InstancedBufferAttribute(
      Uint8Array.from(colors, (c) => Math.round(c * 255)),
      3,
      true,
    ),
  );
  geometry.instanceCount = samples.length / 4;
  geometry.boundingSphere = new Sphere(new Vector3(), reach);
  return { parts, shapes, geometry, nodeCount };
}

export class StrandFigure {
  readonly mesh;
  private readonly chains: StrandMotion[];
  constructor(
    private readonly asset: ReturnType<typeof strandAsset>,
    environment: EnvironmentUniforms,
  ) {
    const nodes = new Float32Array(asset.nodeCount * 3);
    let offset = 0;
    this.chains = asset.shapes.map((shape) => {
      const view = nodes.subarray(offset, offset + shape.rest.length);
      offset += shape.rest.length;
      return new StrandMotion(shape, view);
    });
    this.mesh = new Mesh(
      asset.geometry,
      gaussianMaterial("surface", {
        uniforms: { nodes: { value: nodes }, uDaylight: environment.uDaylight },
        vertexShader:
          orientedFootprint +
          `attribute vec4 sampleInfo;attribute vec3 pigment;
        uniform vec3 nodes[${asset.nodeCount}];varying vec3 ink;varying vec2 radius;
        void main(){
          int j=int(sampleInfo.x);
          vec4 p=modelViewMatrix*vec4(mix(nodes[j],nodes[j+1],sampleInfo.y),1.);
          vec2 axis=(mat3(modelViewMatrix)*(nodes[j+1]-nodes[j])).xy;
          p.xy+=footprint(position.xy,axis,vec2(sampleInfo.z,sampleInfo.z+sampleInfo.w*.8));
          radius=position.xy*2.;ink=pigment;gl_Position=projectionMatrix*p;
        }`,
        fragmentShader: `varying vec3 ink;varying vec2 radius;uniform float uDaylight;
        void main(){float a=gaussian(radius);if(a<.18)discard;
          gl_FragColor=vec4(ink*(.82+.22*a)*mix(vec3(.32,.45,.65),vec3(1.),uDaylight),min(1.,a*1.85));
          #include <colorspace_fragment>
        }`,
      }),
    );
    this.mesh.visible = false;
  }
  update(dt: number, ax: number, ay: number, az: number, reset: boolean) {
    for (let i = 0; i < this.chains.length; i++) {
      const chain = this.chains[i],
        response = this.asset.parts[i].response;
      if (reset) chain.reset();
      chain.advance(dt, ax * response, ay * response, az * response);
    }
    this.mesh.visible = true;
  }
}
