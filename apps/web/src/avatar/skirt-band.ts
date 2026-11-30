import { Matrix4, Vector3, Vector4 } from "three";
import { unit } from "../hero-motion";
import type { SkinFit } from "./mesh";
import { avatarJoints } from "./motion";
import { ClothContactField } from "@game-engine/web";
import { clothCapsules, clothClearance } from "./cloth-collision";

export const skirtSectors = 24;
export const skirtLength = 15.5;
const center = -1, waist = 55, pelvis = avatarJoints.pelvis;

export function skirtPoint(theta: number, flex: number, inner = 0) {
  const flare = flex * (.69 + .31 * flex);
  const pleat = (.29 * Math.cos(12*theta + .20*flex) + .09*Math.cos(24*theta)) * flex - inner;
  const hem = flex*flex*(.32*Math.cos(6*theta+.3) + .20*Math.sin(3*theta));
  return [center + (8.15 + 4.15*flare + pleat)*Math.cos(theta),
    waist - skirtLength*flex + hem, (5.25 + 2.45*flare + pleat)*Math.sin(theta)] as const;
}

/** Two closed control rings in pelvis space. x/y are radial displacement
 * and lift at mid-height, z/w at the hem. The shader interpolates between them. */
export class SkirtBand {
  readonly field = Array.from({length:skirtSectors}, () => new Vector4());
  private readonly inverse = new Matrix4();
  private readonly points = Array.from({length:6}, () => new Vector3());
  readonly origin: Vector3;
  private readonly contact: ClothContactField;

  constructor(fit?: SkinFit) {
    const fitted = (p: readonly [number, number, number]) => new Vector3(...(fit?.(p,pelvis) ?? p)).multiplyScalar(unit);
    this.origin = fitted([center,waist,0]);
    const samples = Array.from({length:skirtSectors}, (_,i) => {
      const theta = i*2*Math.PI/skirtSectors;
      return [.5,1].map(v => {
        const p = fitted(skirtPoint(theta,v)).sub(this.origin);
        const direction = new Vector3(p.x,0,p.z).normalize();
        return { point: p, direction, flex: v };
      });
    }).flat();
    this.contact = new ClothContactField({
      sectors: skirtSectors, samples, capsules: clothCapsules,
      clearance: clothClearance, liftLimit: .55,
    });
  }

  reset() { this.contact.reset(); }

  sample(matrices: Float32Array, legs: readonly Vector3[], dt: number, reset: boolean) {
    this.inverse.fromArray(matrices,pelvis*16).invert();
    for (let i=0;i<6;i++) this.points[i].copy(legs[i]).applyMatrix4(this.inverse).sub(this.origin);
    const displacement = this.contact.update(this.points,dt,reset);
    for (let i=0;i<skirtSectors;i++) {
      this.field[i].fromArray(displacement,i*4);
    }
  }
}
