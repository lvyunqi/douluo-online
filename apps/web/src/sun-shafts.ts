import {
  AdditiveBlending,
  DoubleSide,
  InstancedBufferAttribute,
  Mesh,
  ShaderMaterial,
  type Texture,
} from "three";
import type { Crown } from "./leaf-brushes";
import type { EnvironmentUniforms } from "./environment";
import { forestOcclusionGLSL } from "./environment-shadows";
import { random } from "./painted-mesh";
import { gaussianKernel, instancedQuad } from "@game-engine/render-gaussian";
import { cloudField } from "./sky-clouds";

// Sample stable apertures on the outer canopy. Wide crowns have another
// opening on the opposite rim as the sun moves around the tree.
export function sunShafts(
  crowns: readonly Crown[],
  env: EnvironmentUniforms,
  clouds: { cloudMap: { value: Texture }; uCloudDrift: { value: number } },
) {
  const gates: number[] = [];
  for (const crown of crowns) {
    const r = random(Math.round(crown.x * 2048 + crown.z * 17));
    if (
      r() > 0.46 &&
      (crown.x < 155 || crown.x > 495 || crown.z < 91 || crown.z > 298)
    )
      continue;
    const a = crown.yaw + r() * Math.PI * 2,
      sideX = Math.cos(a),
      sideZ = Math.sin(a);
    const radius = crown.width * (0.82 + 0.15 * r());
    const x = crown.x + sideX * radius,
      z = crown.z + sideZ * radius;
    const y = crown.y + crown.halfHeight * (0.26 + 0.22 * r()),
      width = Math.min(6.4, 2 + crown.width * 0.14);
    gates.push(x, y, z, width);
    const gap = width * (1.55 + 0.7 * r());
    gates.push(
      x - sideZ * gap,
      y + 0.13 * crown.halfHeight,
      z + sideX * gap,
      width * (0.35 + 0.22 * r()),
    );
    if (crown.width > 13) {
      const opposite = a + Math.PI + (r() - 0.5) * 0.8;
      gates.push(
        crown.x + Math.cos(opposite) * radius,
        crown.y + crown.halfHeight * 0.16,
        crown.z + Math.sin(opposite) * radius,
        width * (0.7 + 0.45 * r()),
      );
    }
  }
  const geo = instancedQuad();
  geo.setAttribute(
    "aperture",
    new InstancedBufferAttribute(new Float32Array(gates), 4),
  );
  geo.instanceCount = gates.length / 4;
  const material = new ShaderMaterial({
    transparent: true,
    depthTest: true,
    depthWrite: false,
    side: DoubleSide,
    forceSinglePass: true,
    blending: AdditiveBlending,
    uniforms: { ...env, ...clouds, uShaftGain: { value: 0 } },
    vertexShader:
      cloudField +
      `
      attribute vec4 aperture;
      uniform vec3 uSunDirection;uniform float uShaftGain;
      varying vec3 world;varying vec2 local;varying float energy;
      void main(){
        vec3 sun=uSunDirection, top=aperture.xyz;
        float len=min(155.,(top.y-.25)/max(.065,sun.y));
        float closest=clamp(dot(top-cameraPosition,sun),0.,len);
        float d=length(top-closest*sun-cameraPosition);
        vec3 toEye=normalize(cameraPosition-(top-.5*len*sun)+vec3(.0001));
        vec3 side=cross(sun,toEye);
        float span=length(side);
        energy=uShaftGain*smoothstep(8.,26.,d)*(1.-smoothstep(175.,315.,d))
          *smoothstep(.035,.25,span)*(.72+.35*max(0.,-dot(toEye,sun)));
        local=vec2(position.x,position.y*.5+.5);
        if(energy<.001){world=top;gl_Position=vec4(2.,2.,2.,1.);return;}
        if(uClouds>0.){
          vec2 uv=cloudUV(cloudAngular(deckRay(top,sun)));
          energy*=1.-.83*rankedCoverage(textureLod(cloudMap,uv,2.));
        }
        world=top-len*local.y*sun+side/max(.001,span)*position.x*aperture.w*(1.+.60*local.y);
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:
      gaussianKernel +
      forestOcclusionGLSL +
      `
      varying vec3 world;varying vec2 local;varying float energy;
      uniform vec3 uSunDirection;
      void main(){
        float edge=gaussian(vec2(local.x*2.8,0.))*(1.-smoothstep(.78,1.,abs(local.x)));
        float body=smoothstep(0.,.16,local.y)*(1.-smoothstep(.48,1.,local.y));
        float light=energy*edge*body*.26*smoothstep(.2,5.,world.y);
        if(light<.002)discard;
        light*=1.-forestOcclusion(world,.52);
        if(light<.002)discard;
        vec3 gold=mix(vec3(1.,.56,.24),vec3(1.,.83,.53),smoothstep(.14,.71,uSunDirection.y));
        gl_FragColor=vec4(gold,light);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new Mesh(geo, material);
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.renderOrder = 1;
  return mesh;
}
