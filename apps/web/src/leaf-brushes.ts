import {
  CanvasTexture,
  InstancedBufferAttribute,
  Mesh,
  ShaderMaterial,
  DoubleSide,
  NearestFilter,
  SRGBColorSpace,
} from "three";
import { random, type Point } from "./painted-mesh";
import { instancedQuad } from "./splat-geometry";
import { windShader, type PlantWind } from "./plant-wind";
import type { EnvironmentUniforms } from "./environment";

export interface Brush {
  p: Point;
  size: number;
  style: number;
}
// Three hand-directed brush palettes share one tiny alpha-cut atlas. Cutout leaves
// give the solid canopy a broken silhouette and participate in scene depth.
export function leafBrushes(
  leaves: Brush[],
  wind: PlantWind | undefined,
  environment: EnvironmentUniforms,
) {
  const canvas = document.createElement("canvas");
  canvas.width = 144;
  canvas.height = 36;
  const g = canvas.getContext("2d")!,
    r = random(369);
  const ramps = [
    ["#416c59", "#648766", "#829e70", "#acc089", "#c9d39d"],
    ["#755456", "#b67c87", "#de959d", "#f2b6ae", "#f9d7bc"],
    ["#4e6757", "#7e9363", "#a2ab74", "#bec68c", "#dde0ac"],
  ];
  for (let style = 0; style < 3; style++) {
    const ox = style * 48;
    for (let i = 0; i < 110; i++) {
      const dx = r() * 2 - 1,
        dy = r() * 2 - 1;
      if (dx * dx + dy * dy > 1) continue;
      const x = ox + 23 + dx * 20,
        y = 17 + dy * 13 + dx * 2,
        w = 1.2 + r() * 2.8,
        h = 1 + r() * 1.7;
      g.fillStyle =
        ramps[style][
          Math.min(
            4,
            Math.max(0, Math.floor(2.1 - dy * 0.9 - dx * 0.5 + r() * 2 - 0.65)),
          )
        ];
      const px = Math.round(x),
        py = Math.round(y),
        span = Math.ceil(w);
      g.fillRect(px - span, py, span * 2, Math.ceil(h));
      g.fillRect(px, py - 1, span + 1, 1);
    }
  }
  const texture = new CanvasTexture(canvas),
    geo = instancedQuad();
  texture.magFilter = NearestFilter;
  texture.colorSpace = SRGBColorSpace;
  const center = new InstancedBufferAttribute(
      new Float32Array(leaves.length * 3),
      3,
    ),
    info = new InstancedBufferAttribute(new Float32Array(leaves.length * 2), 2);
  leaves.forEach((l, i) => {
    center.setXYZ(i, ...l.p);
    info.setXY(i, l.size, l.style);
  });
  geo.setAttribute("center", center);
  geo.setAttribute("info", info);
  geo.instanceCount = leaves.length;
  const material = new ShaderMaterial({
    side: DoubleSide,
    uniforms: {
      atlas: { value: texture },
      focus: { value: [0, 0, 0] },
      ...environment,
      ...(wind && { breeze: wind.uniform }),
    },
    vertexShader:
      (wind ? windShader : "") +
      `attribute vec3 center;attribute vec2 info;uniform vec3 focus;varying vec2 coord;varying float depth;
    void main(){vec3 ray=normalize(cameraPosition-focus),off=center-focus;
    float d=dot(off,ray),r=length(off-ray*d);
    float scale=1.-smoothstep(12.,24.,d)*(1.-smoothstep(12.,26.,r));
    float flex=${wind ? "windAt(center.xz)*info.x*(.11+.035*position.y)" : "0."};
    vec4 view=viewMatrix*vec4(center+vec3(flex,0.,.4*flex),1.);view.xy+=position.xy*vec2(info.x,info.x*.7)*scale;
    coord=vec2((info.y+.5+position.x*.48)/3.,.5+position.y*.48);depth=-view.z;gl_Position=projectionMatrix*view;}`,
    fragmentShader: `uniform sampler2D atlas;uniform float uDaylight;uniform vec3 uFogColor;
    varying vec2 coord;varying float depth;
    void main(){vec4 p=texture2D(atlas,coord);if(p.a<.48)discard;
      p.rgb*=mix(vec3(.19,.31,.52),vec3(1.),uDaylight);
      p.rgb=mix(p.rgb,uFogColor,smoothstep(230.,690.,depth)*.7);gl_FragColor=vec4(p.rgb,1.);
      #include <colorspace_fragment>
    }`,
  });
  const mesh = new Mesh(geo, material);
  mesh.frustumCulled = false;
  return { mesh, texture };
}
