import { Matrix4, Object3D, Quaternion } from "three";
import { FOOT_Y, TILE_H, TILE_W } from "./hero-rig";
import { handRig } from "./skin-layout";
import { DampedSpring } from "./secondary-motion";
import {
  movementStyle,
  cycleDistance,
  maxGaitDelta,
  smooth,
  solveLeg,
  type BodyProfile,
} from "./locomotion";

export const unit = 23 / TILE_H;
// Parent index, pivot in the skin template, depth in template pixels (+Z forward).
const pivots = [
  [-1, 51, 76, 0],
  [0, 51, 74, 0],
  [25, 51, 51, 0], // hips, chest, head
  [0, 44, 82, 0],
  [3, 44, 107, 0],
  [0, 58, 82, 0],
  [5, 58, 107, 0],
  [26, ...handRig.leftShoulder],
  [7, ...handRig.leftElbow],
  [27, ...handRig.rightShoulder],
  [9, ...handRig.rightElbow],
  [10, ...handRig.rightPalm], // open hand
  [2, 37, 39, -7],
  [12, 31, 63, -8],
  [2, 65, 39, -7],
  [14, 71, 62, -8],
  [0, 43, 75, 0],
  [16, 38, 94, 0],
  [0, 59, 75, 0],
  [18, 64, 94, 0],
  [2, 51, 44, -11],
  [20, 51, 64, -11],
  [8, ...handRig.leftPalm],
  [4, 44, 128, 0],
  [6, 58, 128, 0], // ankles
  [1, 51, 54, 0],
  [1, 47, 54, 0],
  [1, 55, 54, 0], // neck and clavicles
];
const sockets = {
  rightHand: 11,
  leftHand: 22,
  head: 2,
  back: 1,
  leftFoot: 23,
  rightFoot: 24,
} as const;
export type HeroSocket = keyof typeof sockets;
export const boneCount = pivots.length;
export const boneSegmentCount = boneCount - 1;
export const jointPoseSize = 2 + boneCount * 4;
type PoseOptions = { from?: Float32Array; weight?: number; initialGait?: number };
export const heroJoints = {
  pelvis: 0, chest: 1, head: 2, neck: 25,
  legs: [[3, 4, 23], [5, 6, 24]],
  arms: [[7, 8, 22], [9, 10, 11]],
  hair: [[12, 13], [14, 15], [20, 21]],
  hem: [[16, 17], [18, 19]],
} as const;

/** Local bind point in template units, +Y up and +Z forward. */
export function heroBindPoint(index: number): [number, number, number] {
  const [, x, y, z] = pivots[index];
  return [x - TILE_W / 2, FOOT_Y - y, z];
}

const bind = pivots.map(([, x, y, z]) =>
  new Matrix4().makeTranslation(
    (x - TILE_W / 2) * unit,
    (FOOT_Y - y) * unit,
    z * unit,
  ),
);
const inverseBind = bind.map((m) => m.clone().invert());
const clamp = (v: number, limit: number) =>
  Math.max(-limit, Math.min(limit, v));
const deltaAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

class FootTarget {
  x = 0;
  z = 0;
  lateral = 0;
  forward = 0;
  lift = 0;
  toe = 0;
}

export class HeroMotion {
  readonly matrices = new Float32Array(boneCount * 16);
  private joints = pivots.map(() => new Object3D());
  private scratch = new Matrix4();
  private blendRotation?: Quaternion;
  private lateral = new DampedSpring();
  private tip = new DampedSpring();
  private drag = new DampedSpring();
  private hem = new DampedSpring();
  private legAngles = new Float64Array(3);
  private feet = [new FootTarget(), new FootTarget()];
  private rootX = 0;
  private rootZ = 0;
  writeLocalPose(out: Float32Array) {
    out[0] = this.joints[0].position.y;
    out[1] = this.joints[1].position.y;
    for (let i = 0; i < boneCount; i++) {
      this.joints[i].quaternion.toArray(out, 2 + i * 4);
    }
  }

  private blendLocalPose(from: Float32Array, weight: number) {
    const outgoing = this.blendRotation ??= new Quaternion();
    for (let i = 0; i < 2; i++) {
      const position = this.joints[i].position;
      position.y += (from[i] - position.y) * weight;
    }
    for (let i = 0; i < boneCount; i++) {
      this.joints[i].quaternion.slerp(outgoing.fromArray(from, 2 + i * 4).normalize(), weight);
    }
  }
  writeBoneSegments(out: Float32Array) {
    if (out.length < boneSegmentCount * 6) throw RangeError("Bone buffer is too small");
    let offset = 0;
    for (let i = 1; i < pivots.length; i++) {
      const a = this.joints[pivots[i][0]].matrixWorld.elements;
      const b = this.joints[i].matrixWorld.elements;
      for (let j = 12; j < 15; j++) out[offset++] = a[j];
      for (let j = 12; j < 15; j++) out[offset++] = b[j];
    }
  }
  contacts = 0;
  private idleSample = -1;
  profile: BodyProfile = "female";
  action: "idle" | "walk" | "run" | "jump" = "idle";
  socketMatrix(slot: HeroSocket, out: Matrix4) {
    if (!Object.hasOwn(sockets, slot)) throw Error("未知的角色挂点");
    const node = this.joints[sockets[slot]];
    out.copy(node.matrixWorld);
    if (slot === "head" || slot === "back") {
      this.scratch.makeTranslation(
        0,
        (slot === "head" ? 41 : 16) * unit,
        slot === "back" ? -9 * unit : 0,
      );
      out.multiply(this.scratch);
    }
    return out;
  }
  yaw = 0;
  gait = 0;
  phase = 0;
  active = false;
  unsettled = false;
  get hairTip() {
    return this.tip.value;
  }
  get skirtHem() {
    return this.hem.value;
  }
  constructor() {
    for (const [i, [parent]] of pivots.entries()) {
      const node = this.joints[i];
      node.position.setFromMatrixPosition(bind[i]);
      if (parent >= 0) {
        node.position.set(
          bind[i].elements[12] - bind[parent].elements[12],
          bind[i].elements[13] - bind[parent].elements[13],
          bind[i].elements[14] - bind[parent].elements[14],
        );
        this.joints[parent].add(node);
      }
    }
  }
  animate(
    heading: number,
    speed: number,
    elapsed: number,
    dt: number,
    reset: boolean,
    profile: BodyProfile,
    jump: number,
    time: number,
    rootX: number,
    rootZ: number,
    pose?: PoseOptions,
  ) {
    const distance = Math.hypot(rootX - this.rootX, rootZ - this.rootZ);
    reset ||=
      !this.active || distance > maxGaitDelta || profile !== this.profile;
    this.rootX = rootX;
    this.rootZ = rootZ;
    const turn = reset ? 0 : deltaAngle(heading - this.yaw);
    if (
      !reset &&
      !pose?.from &&
      distance === 0 &&
      !this.unsettled &&
      speed === 0 &&
      jump >= 1 &&
      Math.floor(time * 15) === this.idleSample &&
      Math.abs(turn) < 0.00008 &&
      (elapsed < 0 || elapsed >= 280)
    )
      return;
    if (reset) {
      this.yaw = heading;
      this.gait = pose?.initialGait ?? 0;
      this.phase = 0;
      for (const spring of [this.lateral, this.tip, this.drag, this.hem])
        spring.reset();
      this.contacts = 0;
    }
    this.active = true;
    this.profile = profile;
    this.idleSample = Math.floor(time * 15);
    const style = movementStyle(profile);
    dt = Math.min(dt, 0.1);
    const rotation = turn * -Math.expm1(-14 * dt);
    this.yaw = deltaAngle(this.yaw + rotation);
    this.gait += (speed - this.gait) * -Math.expm1(-15 * dt);
    const run = smooth(0.49, 0.82, this.gait);
    const weight = smooth(0, 0.48, this.gait);
    const length = cycleDistance(profile, this.gait, run);
    if (!reset && jump >= 1)
      this.phase =
        (this.phase + (2 * Math.PI * distance) / length) % (2 * Math.PI);
    const stride = Math.cos(this.phase) * weight;
    const walkReach =
      (cycleDistance(profile, this.gait, 0) * 0.55) / (2 * unit);
    const reach = walkReach + (style.reach - walkReach) * run;
    const stance = (2 * reach * unit) / length;
    this.action =
      jump < 1
        ? "jump"
        : this.gait < 0.06
          ? "idle"
          : run > 0.5
            ? "run"
            : "walk";
    const swing =
      elapsed >= 0 && elapsed < 250
        ? Math.sin((Math.PI * elapsed) / 250) *
          Math.sin((2 * Math.PI * elapsed) / 250)
        : 0;
    const rate = dt ? rotation / dt : 0;
    const sway = this.lateral.step(
      clamp(-rate * 0.053, 0.64) + stride * 0.095,
      13,
      dt,
    );
    const tail = this.tip.step(sway * 0.95 + stride * 0.05, 9, dt);
    const drag = this.drag.step(-this.gait * 0.33, 9, dt);
    const hem = this.hem.step(sway * 0.56 + stride * 0.14, 10, dt);
    const j = this.joints;
    const crouch =
      Math.sin(Math.PI * Math.min(1, jump / 0.17)) ** 2 +
      Math.sin(Math.PI * smooth(0.78, 1, jump)) ** 2;
    const stepBob =
      (-1.1 - (0.5 + 1.2 * run) * Math.sin(2 * this.phase)) * weight;
    let bob = stepBob - (profile === "male" ? 8 : 6.4) * crouch;
    const cos = Math.cos(this.yaw),
      sin = Math.sin(this.yaw);
    const footWeight = smooth(0, 0.09, this.gait);
    const air = smooth(0.05, 0.36, jump) * (1 - smooth(0.59, 0.91, jump));
    for (let side = 0; side < 2; side++) {
      const foot = this.feet[side],
        bit = 1 << side;
      const cycle = (this.phase / (2 * Math.PI) + side * 0.5) % 1;
      const support = cycle < stance;
      const t = support ? cycle / stance : (cycle - stance) / (1 - stance);
      // Match the trailing foot velocity at liftoff; limit overshoot in a sprint.
      const heel = support
        ? 1 - 2 * t
        : 2 * smooth(0, 1, t) -
          1 -
          2 * Math.min(1.5, (1 - stance) / stance) * t * (1 - t) * (1 - 2 * t);
      const arc = support ? 0 : Math.sin(Math.PI * t) ** 2;
      foot.forward =
        heel * reach * footWeight * (1 - air) +
        (1 - 2 * side) * 7 * style.tuck * air;
      foot.lateral = 0;
      foot.lift =
        arc * (5 + (style.lift - 5) * run) * footWeight * (1 - air) +
        (side ? 10 : 15) * style.tuck * air;
      foot.toe = support ? 0 : arc * (0.22 + 0.35 * run) * footWeight;
      const hipX = bind[3 + side * 2].elements[12];
      if (support && jump >= 1 && speed > 0 && footWeight > 0.04) {
        if (!(this.contacts & bit)) {
          foot.x = rootX + cos * hipX + sin * foot.forward * unit;
          foot.z = rootZ - sin * hipX + cos * foot.forward * unit;
        }
        const dx = foot.x - rootX,
          dz = foot.z - rootZ;
        const lateral = (cos * dx - sin * dz - hipX) / unit;
        const forward = (sin * dx + cos * dz) / unit;
        // Release an unreachable anchor after a sharp correction or pivot.
        if (forward * forward + lateral * lateral < 30 * 30) {
          this.contacts |= bit;
          foot.forward = forward;
          foot.lateral = lateral;
        } else this.contacts &= ~bit;
      } else this.contacts &= ~bit;
      const horizontalSq = foot.forward ** 2 + foot.lateral ** 2;
      bob = Math.min(
        bob,
        Math.sqrt(Math.max(1, 45.95 ** 2 - horizontalSq)) - 46 + foot.lift,
      );
    }
    j[0].position.y = bind[0].elements[13] + bob * unit;
    const chestOffset = jump >= 1 ? Math.max(0, -bob) * unit * 0.65 : 0;
    j[1].position.y = bind[1].elements[13] - bind[0].elements[13] + chestOffset;
    const bodyRoll = -Math.sin(this.phase) * weight * run * style.roll * 0.35;
    j[1].rotation.set(
      weight * ((profile === "female" ? 0.025 : 0.045) + run * style.lean) +
        crouch * (profile === "female" ? 0.07 : 0.12),
      stride * (0.08 + 0.08 * run) - swing * 0.34,
      bodyRoll + stride * (0.006 + run * 0.004),
    );
    const look = clamp(turn * 0.4, 0.53) - stride * (0.06 + run * 0.08);
    const breath = (1 - weight) * (1 - crouch) * Math.sin(time * 1.9);
    j[1].rotation.x += breath * (profile === "female" ? 0.008 : 0.018);
    j[25].rotation.set(-j[1].rotation.x * 0.43, look * 0.4, 0);
    j[2].rotation.set(
      -j[1].rotation.x * 0.37,
      look * 0.6 + (1 - weight) * Math.sin(time * 0.8) * 0.065,
      -bodyRoll - stride * 0.005 + breath * 0.014,
    );
    j[2].scale.setScalar(0.8);
    for (let side = 0; side < 2; side++) {
      const sign = 1 - 2 * side,
        hip = 3 + side * 2,
        shoulder = 7 + side * 2;
      const foot = this.feet[side];
      solveLeg(
        foot.forward,
        foot.lateral,
        46 + bob - foot.lift,
        this.legAngles,
      );
      const thigh = this.legAngles[0],
        knee = this.legAngles[1],
        roll = this.legAngles[2];
      j[hip].rotation.set(thigh, 0, roll, "ZXY");
      j[hip + 1].rotation.x = knee;
      j[23 + side].rotation.set(-thigh - knee - foot.toe, 0, -roll, "XYZ");
      const armSwing = sign * Math.cos(this.phase + 0.09) * weight;
      const drive = armSwing * (0.39 + run * (style.arm - 0.39));
      const inward = profile === "female" ? run * weight * (1 - air) : 0;
      j[26 + side].rotation.y = -armSwing * (0.055 + run * 0.11);
      j[shoulder].rotation.set(
        drive * (1 - air) - air * (style.tuck + 0.18 * sign) + 0.24 * crouch,
        sign * Math.min(0, drive) * 0.16,
        -sign * (0.035 + 0.08 * run + 0.17 * air) + inward * sign * 0.045,
      );
      j[shoulder + 1].rotation.x =
        -0.16 -
        weight * (0.26 + run * (style.elbow - 0.26)) +
        armSwing * (0.11 + run * 0.19) -
        air * 0.28;
      j[shoulder + 1].rotation.y = -inward * sign * 0.18;
      j[shoulder + 1].rotation.z = inward * sign * (0.075 + armSwing * 0.035);
      j[side ? 11 : 22].rotation.z = sign * inward * 0.09;
    }
    j[9].rotation.x -= swing * 0.85;
    j[9].rotation.y += swing * 0.7;
    j[9].rotation.z -= swing * 0.75;
    j[10].rotation.x += swing * 0.32;
    j[11].rotation.z -= swing * 0.51;
    for (const i of [12, 14, 20]) {
      const side = i === 12 ? -1 : i === 14 ? 1 : 0;
      j[i].rotation.set(
        -drag * 0.55,
        sway * 0.4,
        sway + side * Math.abs(stride) * 0.035,
      );
      j[i + 1].rotation.set(-drag * 0.63, tail * 0.32, tail);
    }
    j[16].rotation.set(-drag * 0.25 + stride * 0.14, sway * 0.18, hem * 0.35);
    j[18].rotation.set(-drag * 0.25 - stride * 0.14, sway * 0.18, hem * 0.35);
    j[17].rotation.set(-drag * 0.3 + stride * 0.1, hem * 0.21, hem * 0.68);
    j[19].rotation.set(-drag * 0.3 - stride * 0.1, hem * 0.21, hem * 0.68);
    if (pose?.from && pose.weight) this.blendLocalPose(pose.from, pose.weight);
    j[0].updateMatrixWorld(true);
    for (let i = 0; i < boneCount; i++)
      this.scratch
        .multiplyMatrices(j[i].matrixWorld, inverseBind[i])
        .toArray(this.matrices, i * 16);
    this.unsettled =
      Math.abs(turn) +
        this.gait +
        Math.abs(sway) +
        Math.abs(tail) +
        Math.abs(drag) +
        Math.abs(hem) >
        0.002 ||
      (elapsed >= 0 && elapsed < 280) ||
      jump < 1;
  }
}
