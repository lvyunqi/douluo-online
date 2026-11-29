import {
  Mesh,
  BufferGeometry,
  Float32BufferAttribute,
  DoubleSide,
  ShaderMaterial,
  Vector3,
  Vector4,
} from "three";
import type { Effects } from "./demo-controls";
import { springSite } from "./stream";
import { WaterMotion, maxRipples, rippleLife } from "./water-motion";
import { PaintMesh } from "./painted-mesh";
import { SLOT_COUNT } from "./state";

export class Creek {
  readonly motion = new WaterMotion(SLOT_COUNT);
  readonly uniforms = {
    uWaterDetail: { value: new Vector4() }, // refraction, caustics, foam, ripples
    uImpactCount: { value: 0 },
    uImpacts: { value: this.motion.points },
    uSpring: { value: new Vector3() },
    uInflow: { value: 1 },
  };
  map(index: number) {
    const { x, z, side } = springSite(index);
    this.uniforms.uSpring.value.set(x, z, side);
    this.motion.clear();
  }
  sample(fx: Effects["values"]) {
    this.uniforms.uImpactCount.value = this.motion.count;
    this.uniforms.uWaterDetail.value.set(
      fx.refraction,
      fx.caustics,
      fx.foam,
      fx.ripples,
    );
    this.uniforms.uInflow.value = fx.inflow;
  }
}

// A short spring spills off a stone lip. Its ribbon ends at the terrain shader's source.
export function springRock(g: PaintMesh, map: number, r: () => number) {
  const { x, z, side } = springSite(map);
  g.lump(x + side * 9, 2, z - 2.9, 4.2, 3.7, 4, "#798a80", r, 7);
  g.lump(x + side * 7, 3.6, z - 2, 3.6, 1.6, 2.8, "#a4aa91", r, 7);
}
export function springRibbon(
  map: number,
  creek: Creek,
  time: { value: number },
  day: { value: number },
) {
  const { x, z, side } = springSite(map),
    xyz: number[] = [],
    uv: number[] = [];
  for (let k = 0; k <= 7; k++) {
    const u = k / 7,
      width = 0.82 + 0.74 * u * u;
    for (const edge of [-1, 1]) {
      xyz.push(
        x + side * 6.8 * (1 - u),
        0.12 + 5.5 * (1 - u * u),
        z - 2.2 * (1 - u) + edge * width,
      );
      uv.push((edge + 1) / 2, u);
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute("position", new Float32BufferAttribute(xyz, 3));
  geo.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  const indices: number[] = [];
  for (let i = 0; i < 14; i += 2)
    indices.push(i, i + 1, i + 2, i + 1, i + 3, i + 2);
  geo.setIndex(indices);
  return new Mesh(
    geo,
    new ShaderMaterial({
      uniforms: { time, day, inflow: creek.uniforms.uInflow },
      side: DoubleSide,
      vertexShader: `varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 v;uniform float time,day,inflow;
    void main(){float stripe=.5+.5*sin(floor(v.x*9.)*3.7+floor(v.y*22.)*.42-time*7.);
      if(abs(v.x-.5)>(.37+.12*stripe)*min(1.,inflow))discard;
      vec3 col=mix(vec3(.12,.43,.39),vec3(.72,.91,.77),step(.66,stripe)*.85+v.y*.12);
      gl_FragColor=vec4(col*mix(vec3(.22,.32,.45),vec3(1.),day),1.);
      #include <colorspace_fragment>
    }`,
    }),
  );
}

export const waterShader = `
uniform vec4 uWaterDetail,uImpacts[${maxRipples}];
uniform int uImpactCount;
uniform vec3 uSpring;
uniform float uInflow;
float impactRings(vec2 p,float seconds){
  float rings=0.;
  for(int i=0;i<${maxRipples};i++){
    if(i>=uImpactCount)break;
    vec4 hit=uImpacts[i];float age=seconds-hit.z;
    vec2 delta=p-hit.xy-vec2(0.,age*1.35);
    float d2=dot(delta,delta);
    if(d2>144.)continue;
    float band=sqrt(d2)-age*6.6;
    float lip=1.-smoothstep(.04,.48,abs(band));
    float echo=1.-smoothstep(.03,.39,abs(band+1.1));
    rings+=(lip+.45*echo)*hit.w*max(0.,1.-age/${rippleLife});
  }
  return min(1.5,rings)*uWaterDetail.w;
}
// The falling ribbon injects a pulse and a wake which turns toward the thalweg.
float springWake(vec2 p,float across,float seconds){
  vec2 d=p-uSpring.xy;
  if(uInflow<=0. || abs(d.y)>17. || abs(d.x)>18.)return 0.;
  float dist=length(d);
  float splash=(1.-smoothstep(.4,4.4,dist))*(.48+.45*cos(dist*3.4-seconds*7.2));
  float downstream=clamp(d.y/16.,0.,1.);
  float axis=across-uSpring.z*4.5*(1.-downstream)*(1.-downstream);
  float fan=(1.-smoothstep(.5,2.8+1.8*downstream,abs(axis)))*smoothstep(0.,2.,d.y)*(1.-downstream);
  return uInflow*(splash+fan*(.35+.32*sin(d.y*1.5-seconds*4.+axis)));
}
vec3 paintWater(sampler2D bed, vec3 dry,vec3 lighting,vec2 uv,vec2 p,float across,
  float seconds,float flow,float day,out vec2 tilt,out float mask){
  float width=bankWidth(p.y),shore=width-abs(across);
  mask=smoothstep(-.32,.45,shore);
  tilt=vec2(0.);
  if(mask==0.)return dry;
  float depth=smoothstep(.1,8.8,shore)*(.84+.16*sin(p.y*.065));
  vec2 wave=flow>0.?streamWave(across,p.y,seconds)*flow:vec2(0.);
  float wake=springWake(p,across,seconds);
  float rings=uImpactCount>0 && uWaterDetail.w>0.?impactRings(p,seconds):0.;
  tilt=vec2(wave.y*.035+wake*.05,wave.x*.065+rings*.08);
  vec2 shift=floor((wave+vec2(rings,-wake))*(.35+depth)*1.6*uWaterDetail.x+.5);
  // Bound the optical lookup to the riverbed, even at high gain near a bank.
  shift.x=clamp(shift.x,ceil(-width-across),floor(width-across));
  vec3 bottom=texture2D(bed,uv+shift*vec2(1./896.,-1./576.)).rgb;
  vec3 col=mix(bottom*vec3(.83,1.10,1.01),vec3(.025,.18,.20),.14+.66*depth);
  if(day>.01 && uWaterDetail.y>0.){
    vec2 tile=floor(p*2.)*.5;
    float lattice=sin(tile.x*.94+wave.y*.78+seconds*.73)+cos(tile.y*.70-wave.x*.92-seconds*.62);
    float caustic=1.-smoothstep(.04,.37,abs(lattice));
    col+=vec3(.22,.25,.13)*caustic*day*(1.-.75*depth)*uWaterDetail.y;
  }
  float wash=1.-smoothstep(.14,.87,abs(shore-.72-wave.x*.48));
  float lace=wash*smoothstep(-.67,.43,wave.y+sin(p.y*.99-seconds*1.7)*.61);
  float crest=smoothstep(.72,.98,wave.x)*smoothstep(-.3,.65,wave.y);
  col=mix(col,vec3(.75,.89,.77),clamp(lace*uWaterDetail.z*.78+wake*.67+rings*.53+crest*.12,0.,.95));
  return mix(dry,col*lighting,mask);
}`;
