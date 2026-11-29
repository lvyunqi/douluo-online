import { Matrix4, Object3D } from "three";
import { FOOT_Y, TILE_H, TILE_W } from "./hero-rig";
import { handRig } from "./skin-layout";
import { DampedSpring } from "./secondary-motion";
import {
  movementStyle,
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

export class HeroMotion {
  readonly matrices = new Float32Array(boneCount * 16);
  private joints = pivots.map(() => new Object3D());
  private scratch = new Matrix4();
  private lateral = new DampedSpring();
  private tip = new DampedSpring();
  private drag = new DampedSpring();
  private hem = new DampedSpring();
  private legAngles = new Float32Array(3);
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
    profile: BodyProfile = "female",
    jump = 1,
    time = 0,
  ) {
    const turn = reset || !this.active ? 0 : deltaAngle(heading - this.yaw);
    if (
      !reset &&
      this.active &&
      !this.unsettled &&
      speed === 0 &&
      profile === this.profile &&
      jump >= 1 &&
      Math.floor(time * 15) === this.idleSample &&
      Math.abs(turn) < 0.00008 &&
      (elapsed < 0 || elapsed >= 280)
    )
      return;
    if (reset || !this.active) {
      this.yaw = heading;
      this.gait = this.phase = 0;
      for (const spring of [this.lateral, this.tip, this.drag, this.hem])
        spring.reset();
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
    this.phase =
      (this.phase + dt * (8.9 + 7.8 * run) * style.cadence * weight) %
      (2 * Math.PI);
    const stride = Math.cos(this.phase) * weight;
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
    const contact = (this.phase / (2 * Math.PI)) % 0.5;
    const stance = 0.62 - 0.24 * run,
      reach = (14 + (style.reach - 14) * run) * weight;
    const front = reach * (1 - (2 * Math.min(contact, stance)) / stance);
    const reachLimit = Math.sqrt(Math.max(1, 46 * 46 - front * front)) - 46;
    const inStance =
      contact <= stance
        ? 1
        : 1 - Math.sin((Math.PI * (contact - stance)) / (0.5 - stance)) ** 2;
    const stepBob =
      (-2.2 - (1.35 + 2.9 * run) * Math.sin(2 * this.phase)) * weight;
    const bob =
      stepBob +
      (Math.min(stepBob, reachLimit) - stepBob) * inStance -
      (profile === "male" ? 8 : 6.4) * crouch;
    j[0].position.y = bind[0].elements[13] + bob * unit;
    j[0].rotation.set(
      0,
      -stride * (0.07 + 0.09 * run),
      -Math.sin(this.phase) * weight * style.roll,
    );
    j[1].rotation.set(
      weight * (0.045 + run * style.lean) + crouch * 0.12,
      stride * (0.15 + 0.15 * run) - swing * 0.34,
      stride * 0.032,
    );
    const look = clamp(turn * 0.4, 0.53) - stride * (0.06 + run * 0.08);
    const breath = (1 - weight) * (1 - crouch) * Math.sin(time * 1.9);
    j[1].rotation.x += breath * 0.018;
    j[25].rotation.set(-j[1].rotation.x * 0.43, look * 0.4, 0);
    j[2].rotation.set(
      -j[1].rotation.x * 0.37,
      look * 0.6 + (1 - weight) * Math.sin(time * 0.8) * 0.065,
      -stride * 0.02 + breath * 0.014,
    );
    j[2].scale.setScalar(0.84);
    const air = smooth(0.06, 0.33, jump) * (1 - smooth(0.66, 1, jump));
    for (let side = 0; side < 2; side++) {
      const cycle = (this.phase / (2 * Math.PI) + 0.5 * side) % 1;
      const sign = 1 - 2 * side,
        hip = 3 + side * 2,
        shoulder = 7 + side * 2;
      solveLeg(cycle, weight, run, bob, profile, jump, sign, this.legAngles);
      j[hip].rotation.x = this.legAngles[0];
      j[hip + 1].rotation.x = this.legAngles[1];
      j[23 + side].rotation.x = this.legAngles[2];
      const armSwing = sign * Math.cos(this.phase + 0.09) * weight;
      const drive = armSwing * (0.39 + run * (style.arm - 0.39));
      j[26 + side].rotation.y = -armSwing * (0.055 + run * 0.11);
      j[shoulder].rotation.set(
        drive * (1 - air) - air * (style.tuck + 0.18 * sign) + 0.24 * crouch,
        sign * Math.min(0, drive) * 0.16,
        -sign * (0.035 + 0.08 * run + 0.17 * air),
      );
      j[shoulder + 1].rotation.x =
        -0.16 -
        weight * (0.26 + run * (style.elbow - 0.26)) +
        armSwing * (0.11 + run * 0.19) -
        air * 0.28;
    }
    j[9].rotation.x -= swing * 0.85;
    j[9].rotation.y = swing * 0.7;
    j[9].rotation.z -= swing * 0.75;
    j[10].rotation.x += swing * 0.32;
    j[11].rotation.z = -swing * 0.51;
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
