import { Matrix4, Vector3 } from "three";
import { heroBindPoint, heroJoints, unit } from "../hero-motion";
import type { Point, SkinFit } from "./mesh";
import { SkirtBand, skirtSectors } from "./skirt-band";
import { createClothDeformationShader } from "@game-engine/web";
import { clothCapsules, clothClearance } from "./cloth-collision";

type BindPoint = (joint: number) => Point;
const legJoints = heroJoints.legs.flat();

/** A small deformation pass for pinned cloth, using posed leg capsules as colliders. */
export class AvatarCloth {
  private readonly legs = legJoints.map(() => new Vector3());
  private readonly bind: Vector3[];
  private readonly band: SkirtBand;
  readonly uniforms = {
    clothLegs: { value: this.legs }, clothTime: { value: 0 }, clothWind: { value: 0 },
    skirtField: { value: [] as SkirtBand["field"] },
    clothOrigin: { value: new Vector3() },
    clothFrame: { value: new Matrix4() },
  };
  active = false;
  closed = false;

  constructor(private readonly joints: Float32Array, bindPoint: BindPoint = heroBindPoint, fit?: SkinFit) {
    this.bind = legJoints.map(id => new Vector3(...bindPoint(id)).multiplyScalar(unit));
    this.band = new SkirtBand(fit);
    this.uniforms.skirtField.value=this.band.field;
    this.uniforms.clothOrigin.value.copy(this.band.origin);
  }

  sample(seconds: number, wind: number, dt: number, reset: boolean) {
    if (!this.closed) this.band.reset();
    if (!this.active) return;
    this.uniforms.clothTime.value = seconds;
    this.uniforms.clothWind.value = wind;
    const m = this.joints;
    this.uniforms.clothFrame.value.fromArray(m);
    for (let i = 0; i < legJoints.length; i++) {
      const j = legJoints[i] * 16;
      const { x, y, z } = this.bind[i];
      this.legs[i].set(
        m[j] * x + m[j + 4] * y + m[j + 8] * z + m[j + 12],
        m[j + 1] * x + m[j + 5] * y + m[j + 9] * z + m[j + 13],
        m[j + 2] * x + m[j + 6] * y + m[j + 10] * z + m[j + 14],
      );
    }
    if (this.closed) this.band.sample(m,this.legs,dt,reset);
  }
}

export const clothVertex = `uniform mat4 clothFrame;\n` + createClothDeformationShader({
  sectors: skirtSectors, capsules: clothCapsules,
  clearance: clothClearance, frameMatrix: "clothFrame",
});
