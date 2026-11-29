import { InstancedBufferAttribute, Mesh, ShaderMaterial } from "three";
import { instancedQuad } from "./splat-geometry";
import type { EnvironmentUniforms } from "./environment";

export interface CanopyShadow {
  x: number;
  z: number;
  r: number;
  h: number;
}

export function canopyShadows(
  sources: readonly CanopyShadow[],
  environment: EnvironmentUniforms,
) {
  const geometry = instancedQuad();
  const center = new Float32Array(sources.length * 3);
  const shape = new Float32Array(sources.length * 2);
  for (let i = 0; i < sources.length; i++) {
    const source = sources[i];
    center[i * 3] = source.x;
    center[i * 3 + 1] = 0.025;
    center[i * 3 + 2] = source.z;
    shape[i * 2] = source.r;
    shape[i * 2 + 1] = source.h;
  }
  geometry.setAttribute("center", new InstancedBufferAttribute(center, 3));
  geometry.setAttribute("shape", new InstancedBufferAttribute(shape, 2));
  geometry.instanceCount = sources.length;

  const mesh = new Mesh(
    geometry,
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { ...environment },
      vertexShader: `attribute vec3 center;attribute vec2 shape;
        uniform vec3 uSunDirection;varying vec2 local;
        void main(){
          vec2 sun=normalize(uSunDirection.xz+vec2(.0001));
          vec2 along=-sun,across=vec2(along.y,-along.x);
          float low=1.-clamp(uSunDirection.y,0.,1.);
          float longRadius=shape.x+shape.y*low*.34;
          float offset=shape.y*low*.23;
          vec2 xz=center.xz+along*(offset+position.x*longRadius)
            +across*(position.y*shape.x*.82);
          vec4 world=vec4(xz.x,center.y,xz.y,1.);
          local=position.xy;
          gl_Position=projectionMatrix*viewMatrix*world;
        }`,
      fragmentShader: `uniform float uShadowStrength;varying vec2 local;
        void main(){float d=dot(local,local);
          float edge=1.-smoothstep(.12,1.,d);
          float alpha=edge*exp(-d*1.55)*uShadowStrength;
          if(alpha<.004)discard;
          gl_FragColor=vec4(.12,.17,.20,alpha);
          #include <colorspace_fragment>
        }`,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  return mesh;
}
