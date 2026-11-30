import { Vector3 } from "three";
import { heroBindPoint, heroJoints, unit } from "../hero-motion";
import type { Point } from "./mesh";

type BindPoint = (joint: number) => Point;
const legJoints = heroJoints.legs.flat();

/** A small deformation pass for pinned cloth, using posed leg capsules as colliders. */
export class AvatarCloth {
  private readonly legs = legJoints.map(() => new Vector3());
  private readonly bind: Vector3[];
  readonly uniforms = {
    clothLegs: { value: this.legs }, clothTime: { value: 0 }, clothWind: { value: 0 },
  };
  active = false;

  constructor(private readonly joints: Float32Array, bindPoint: BindPoint = heroBindPoint) {
    this.bind = legJoints.map(id => new Vector3(...bindPoint(id)).multiplyScalar(unit));
  }

  sample(seconds: number, wind: number) {
    if (!this.active) return;
    this.uniforms.clothTime.value = seconds;
    this.uniforms.clothWind.value = wind;
    const m = this.joints;
    for (let i = 0; i < legJoints.length; i++) {
      const j = legJoints[i] * 16;
      const { x, y, z } = this.bind[i];
      this.legs[i].set(
        m[j] * x + m[j + 4] * y + m[j + 8] * z + m[j + 12],
        m[j + 1] * x + m[j + 5] * y + m[j + 9] * z + m[j + 13],
        m[j + 2] * x + m[j + 6] * y + m[j + 10] * z + m[j + 14],
      );
    }
  }
}

export const clothVertex = `
attribute vec3 clothPin;
uniform vec3 clothLegs[6];
uniform float clothTime, clothWind;

vec3 clearLeg(vec3 p, vec3 a, vec3 b, vec3 outward, float radius){
  vec3 span=b-a;
  float invLength2=1./max(.00001,dot(span,span));
  float axis=dot(p-a,span)*invLength2;
  vec3 radial=p-a-span*clamp(axis,0.,1.);
  if(dot(radial,radial)>=radius*radius) return p;
  vec3 ray=axis>0. && axis<1. ? outward-span*(dot(outward,span)*invLength2) : outward;
  float ray2=max(.04,dot(ray,ray));
  float b2=dot(radial,ray);
  float exit=(-b2+sqrt(max(0.,b2*b2-ray2*(dot(radial,radial)-radius*radius))))/ray2;
  p+=outward*min(radius*1.65,exit);
  return p;
}

// Support of a capsule clipped to the skirt vertex's height slab. This also
// catches a fast lifted thigh that has crossed completely outside a skirt.
float skirtSupport(vec3 p, vec3 a, vec3 b, vec3 outward, vec3 up, float r){
  float h=dot(a-p,up), dh=dot(b-a,up);
  if(min(h,h+dh)>r || max(h,h+dh)<-r) return 0.;
  float lo=0., hi=1.;
  if(abs(dh)>.0001){
    vec2 t=(vec2(-r,r)-h)/dh;
    lo=clamp(min(t.x,t.y),0.,1.);
    hi=clamp(max(t.x,t.y),0.,1.);
  }
  vec3 span=b-a;
  return max(dot(mix(a,b,lo)-p,outward),dot(mix(a,b,hi)-p,outward))+r;
}

vec3 drape(vec3 p, vec3 resting){
  float flex=clothPin.x;
  if(flex<=0.) return p;
  vec3 right=normalize(joints[0][0].xyz);
  vec3 front=normalize(joints[0][2].xyz);
  vec3 outward=clothPin.z>.5
    ? normalize(right*(resting.x+.165)+front*resting.z*1.65)
    : front*(clothPin.y>.5 ? 1. : -1.);
  float wave=(sin(clothTime*2.094395+resting.x*.83-flex*2.)
    +.36*sin(clothTime*4.123340-resting.x*1.2-flex*3.));
  p+=(front*wave+right*.26*sin(clothTime*2.585268+flex*3.))*clothWind*flex*flex*.48;
  if(clothPin.z>.5){
    vec3 up=normalize(joints[0][1].xyz);
    float push=max(skirtSupport(p,clothLegs[0],clothLegs[1],outward,up,.92),
      skirtSupport(p,clothLegs[3],clothLegs[4],outward,up,.92));
    push=max(push,skirtSupport(p,clothLegs[1],clothLegs[2],outward,up,.74));
    push=max(push,skirtSupport(p,clothLegs[4],clothLegs[5],outward,up,.74));
    return p+outward*max(0.,push)*smoothstep(0.,.19,flex);
  }
  vec3 clear=clearLeg(p,clothLegs[0],clothLegs[1],outward,.86);
  clear=clearLeg(clear,clothLegs[3],clothLegs[4],outward,.86);
  clear=clearLeg(clear,clothLegs[1],clothLegs[2],outward,.68);
  clear=clearLeg(clear,clothLegs[4],clothLegs[5],outward,.68);
  return mix(p,clear,smoothstep(.05,.33,flex));
}`;
