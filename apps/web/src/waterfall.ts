import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Mesh,
  ShaderMaterial,
} from "three";
import { ballisticY, fallSeconds, gravity } from "./physics";
import { random, type PaintMesh } from "./painted-mesh";
import { springSite } from "./stream";
import { field } from "./state";
import { rockEscarpment } from "./rock-cliff";

type Site = ReturnType<typeof springSite>;
type Uniform = { value: number };
const halfGravity = (gravity * 0.5).toFixed(4);

export function waterSourceRock(g: PaintMesh, map: number, r: () => number) {
  const site = springSite(map);
  if (!site.spray) {
    const { x, z, side } = site;
    g.lump(x + side * 9, 2, z - 2.9, 4.2, 3.7, 4, "#798a80", r, 7);
    g.lump(x + side * 7, 3.6, z - 2, 3.6, 1.6, 2.8, "#a4aa91", r, 7);
    return;
  }
  rockEscarpment(
    g,
    field.maps[map].props
      .filter(([kind]) => kind === "cliff")
      .map(([, x, z, half]): [number, number, number] => [x, z, half]),
    site.height,
    site.z + site.feed[1] - 0.7,
    random(field.seed + map * 821 + 113),
  );
}

export function waterDropMesh(
  site: Site,
  time: Uniform,
  day: Uniform,
  inflow: Uniform,
) {
  const { x, z, height, width, feed, spray } = site;
  const xyz: number[] = [],
    uv: number[] = [],
    seeds: number[] = [],
    indices: number[] = [];
  const duration = fallSeconds(height),
    span = Math.hypot(...feed),
    crossX = -feed[1] / span,
    crossZ = feed[0] / span,
    segments = spray ? 12 : 7,
    strips = spray ? 2 : 1,
    stride = strips + 1;
  const head = spray ? -1 : 0;
  for (let row = head; row <= segments; row++) {
    const t = row < 0 ? -0.32 : row / segments;
    const age = Math.max(0, t);
    const fall = Math.max(0, ballisticY(height, 0, age * duration));
    const spread = width * (1 + (spray ? 0.38 : 0.9) * t * t);
    for (let col = 0; col <= strips; col++) {
      const edge = (2 * col) / strips - 1;
      const bow = (1 - edge * edge) * t * (1 - t) * 0.32;
      xyz.push(
        x + feed[0] * (1 - t - bow) + edge * spread * crossX,
        0.12 + fall,
        z + feed[1] * (1 - t - bow) + edge * spread * crossZ,
      );
      uv.push(col / strips, t);
      seeds.push(-1);
      if (row < segments && col < strips) {
        const i = (row - head) * stride + col;
        indices.push(i, i + 1, i + stride, i + 1, i + stride + 1, i + stride);
      }
    }
  }
  if (spray) {
    const rng = random(7719 + Math.round(z * 19));
    for (let i = 0; i < 18; i++) {
      const start = seeds.length,
        seed = rng();
      for (let corner = 0; corner < 4; corner++) {
        xyz.push(x, 0.4, z);
        uv.push(corner & 1, corner >> 1);
        seeds.push(seed);
      }
      indices.push(start, start + 1, start + 2, start + 1, start + 3, start + 2);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(xyz, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  geometry.setAttribute("dropSeed", new Float32BufferAttribute(seeds, 1));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  if (spray) geometry.boundingSphere!.radius += width * 2;
  return new Mesh(
    geometry,
    new ShaderMaterial({
      side: DoubleSide,
      uniforms: {
        time,
        day,
        inflow,
        pixels: { value: spray ? 64 : 22 },
        fallTime: { value: duration },
      },
      vertexShader: `
        attribute float dropSeed;
        uniform float time,fallTime;
        varying vec2 v;
        varying float sprayAge;
        void main(){
          v=uv; sprayAge=-1.;
          vec3 p=position;
          if(dropSeed>=0.){
            float a=dropSeed*6.2831853;
            // Each drop rebounds with its own fraction of the impact velocity.
            float life=fallTime*(.44+.28*fract(dropSeed*17.31));
            sprayAge=fract(time/life+dropSeed);
            float t=sprayAge*life;
            float vy=life*${halfGravity};
            p.y+=t*(vy-${halfGravity}*t);
            p.xz+=vec2(cos(a),sin(a))*t*vy*(.48+.44*fract(dropSeed*43.));
          }
          vec4 view=modelViewMatrix*vec4(p,1.);
          if(sprayAge>=0.)view.xy+=(v-.5)*(.5+.82*fract(dropSeed*27.31))*(1.-.62*sprayAge);
          gl_Position=projectionMatrix*view;
        }`,
      fragmentShader: `
        uniform float time,day,inflow,pixels,fallTime;
        varying vec2 v;
        varying float sprayAge;
        float hash(float n){return fract(n*fract(n*.1031)*.15731);}
        void main(){
          vec3 color;
          if(sprayAge>=0.){
            vec2 q=v-.5;
            if(dot(q,q)>.22*(1.-.51*sprayAge))discard;
            color=mix(vec3(.85,.96,.95),vec3(.25,.57,.62),sprayAge);
          }else{
            float column=floor(v.x*mix(9.,21.,step(32.,pixels)));
            float seed=hash(column+8.);
            float y=floor(v.y*pixels)/pixels;
            float flow=fract((y-time/fallTime*(.78+.35*seed))*(6.+9.*seed)+seed);
            float thread=step(.64,seed)*.37+step(.64,flow)*.28;
            float lip=(1.-smoothstep(.02,.13,y))*.32;
            float surge=smoothstep(.76,1.,y)*(.35+.24*step(.36,flow));
            if(abs(v.x-.5)>(.43+.055*seed+.018*step(.63,flow))*min(1.,inflow))discard;
            color=mix(vec3(.085,.28,.31),vec3(.75,.94,.92),
              min(.97,.13+thread+lip+surge));
          }
          gl_FragColor=vec4(color*mix(vec3(.23,.36,.52),vec3(1.),day),1.);
          #include <colorspace_fragment>
        }`,
    }),
  );
}
