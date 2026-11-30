import { Euler, Matrix4, Quaternion, Vector3 } from "three";
import { unit } from "../hero-motion";
import { avatarHeadFit, fitPoint, type Point } from "./mesh";
import { avatarJoints } from "./motion";

const { hair, extra, head } = avatarJoints;

// In head-template coordinates. They also place the authored ponytail roots.
export const lowTailRoots = [[-9.7, 100.5, -10.5], [7.7, 100.5, -10.5]] as const;
const anchor = (point: Point) => new Vector3(...fitPoint(point, avatarHeadFit)).multiplyScalar(unit);
const locks = [
  { id: hair[0][0], pivot: anchor(lowTailRoots[0]), phase: 0, gain: 0.75 },
  { id: hair[0][1], pivot: anchor(lowTailRoots[0]), phase: -0.55, gain: 1.25 },
  { id: hair[1][0], pivot: anchor(lowTailRoots[1]), phase: 0.85, gain: 0.75 },
  { id: hair[1][1], pivot: anchor(lowTailRoots[1]), phase: 0.30, gain: 1.25 },
  { id: extra.fringe[0], pivot: anchor([-8, 112, 5]), phase: -0.58, gain: 0.45 },
  { id: extra.fringe[1], pivot: anchor([6, 112, 5]), phase: 0.27, gain: 0.45 },
  { id: hair[2][0], pivot: anchor([4, 117, -11]), phase: -0.3, gain: 0.70 },
  { id: hair[2][1], pivot: anchor([4, 117, -11]), phase: -0.55, gain: 1.05 },
  { id: extra.tail, pivot: anchor([4, 117, -11]), phase: -0.8, gain: 1.25 },
];

/** Local drag of a tapered lock. One pose drives both its mesh and splats. */
export class AvatarHairSway {
  private readonly headSkin = new Matrix4();
  private readonly rotation = new Matrix4();
  private readonly point = new Vector3();
  private readonly euler = new Euler();
  private readonly locks;

  constructor(bindOffsetY = 0) {
    this.locks = locks.map(lock => ({
      ...lock, pivot: lock.pivot.clone().setY(lock.pivot.y + bindOffsetY * unit),
      rotation: new Quaternion(), outgoing: new Quaternion(),
    }));
  }

  beginTransition() {
    for (const lock of this.locks) lock.outgoing.copy(lock.rotation);
  }

  sample(matrices: Float32Array, seconds: number, wind: number, cycle: number, activity: number, blend = 1) {
    this.headSkin.fromArray(matrices, head * 16);
    const gust = wind * (0.55 + 0.45 * Math.sin(seconds * 0.73));
    for (const { id, pivot, phase, gain, rotation, outgoing } of this.locks) {
      const lag = cycle + phase;
      const drape = gain * (0.034 * gust * Math.sin(seconds * 2.1 + phase) + 0.12 * activity * Math.cos(lag * 2));
      const sway = gain * (0.056 * gust * Math.sin(seconds * 1.37 + phase) + 0.10 * activity * Math.sin(lag));
      rotation.setFromEuler(this.euler.set(drape, 0, sway));
      if (blend < 1) rotation.slerp(outgoing, 1 - blend);
      this.rotation.makeRotationFromQuaternion(rotation);
      this.point.copy(pivot).applyMatrix4(this.rotation).sub(pivot).negate();
      this.rotation.setPosition(this.point);
      this.rotation.premultiply(this.headSkin).toArray(matrices, id * 16);
    }
  }

}
