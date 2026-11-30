import { Vector2 } from "three";

// Phase in radians and displacement amplitude. All vegetation on a map shares
// this uniform. Use world space so neighbouring grasses and leaves bend together.
export const windShader = `uniform vec2 breeze;
float windAt(vec2 xz){return breeze.y*sin(breeze.x+dot(xz,vec2(.054,.031)));}`;
// Local-space branch phase varies continuously around the crown. Each free
// tip also carries its shoot's own phase and bend weight. All harmonics wrap
// at 2π, so a long session cannot introduce a discontinuity at phase rollover.
export const crownWind =
  windShader +
  `
attribute vec2 leafBend;
vec3 crownPosition(vec3 p){
  vec3 base=instanceMatrix[3].xyz;
  float seed=dot(base.xz,vec2(.137,.081));
  // A small stationary per-tree warp breaks template symmetry.
  float sizeOffset=.052*sin(4.8*p.y+3.1*p.x+seed)*cos(3.6*p.z-seed);
  vec3 q=p*(1.+sizeOffset);
  vec3 world=(instanceMatrix*vec4(q,1.)).xyz;
  float radius=length(instanceMatrix[0].xyz);
  float phase=breeze.x+dot(base.xz,vec2(.054,.031));
  float branch=phase+dot(p,vec3(1.35,.71,1.11));
  float sway=.024*(1.1+p.y)*sin(phase)+.029*length(p.xz)*sin(branch);
  float flutter=leafBend.x*(.033*sin(2.*branch+leafBend.y*6.28)+.015*sin(3.*branch-leafBend.y*6.28));
  world+=breeze.y*radius*vec3(sway+flutter,flutter*.48,.42*sway-.64*flutter);
  return world;
}`;
export class PlantWind {
  readonly uniform = { value: new Vector2() };
  advance(dt: number, strength: number) {
    const wave = this.uniform.value;
    wave.y += (strength - wave.y) * -Math.expm1(-3 * dt);
    wave.x = (wave.x + 1.65 * dt) % (2 * Math.PI);
  }
}
