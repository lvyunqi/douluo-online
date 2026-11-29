import { Vector2 } from "three";

// Phase in radians and displacement amplitude. All vegetation on a map shares
// this uniform. Use world space so neighbouring grasses and leaves bend together.
export const windShader = `uniform vec2 breeze;
float windAt(vec2 xz){return breeze.y*sin(breeze.x+dot(xz,vec2(.054,.031)));}`;
export class PlantWind {
  readonly uniform = { value: new Vector2() };
  advance(dt: number, strength: number) {
    const wave = this.uniform.value;
    wave.y += (strength - wave.y) * -Math.expm1(-3 * dt);
    wave.x = (wave.x + 1.65 * dt) % (2 * Math.PI);
  }
}
