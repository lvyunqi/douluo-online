import { Matrix4, Object3D } from "three";
import { FOOT_Y, TILE_H, TILE_W } from "./hero-rig";
import { handRig } from "./skin-layout";

export const unit = 23 / TILE_H;
// Parent index, pivot in the skin template, depth in template pixels (+Z forward).
const pivots = [
  [-1, 51, 76, 0],
  [0, 51, 74, 0],
  [1, 51, 51, 0], // hips, chest, head
  [0, 44, 99, 0],
  [3, 44, 117, 0],
  [0, 58, 99, 0],
  [5, 58, 118, 0],
  [1, ...handRig.leftShoulder],
  [7, ...handRig.leftElbow],
  [1, ...handRig.rightShoulder],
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
];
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

// A damped spring with an exact critically damped step for a constant target.
class Spring {
  value = 0;
  velocity = 0;
  step(target: number, frequency: number, dt: number) {
    const x = this.value - target,
      v = this.velocity + frequency * x;
    const decay = Math.exp(-frequency * dt);
    this.value = target + (x + v * dt) * decay;
    this.velocity = (this.velocity - frequency * v * dt) * decay;
    return this.value;
  }
  reset() {
    this.value = this.velocity = 0;
  }
}
export class HeroMotion {
  readonly matrices = new Float32Array(boneCount * 16);
  private joints = pivots.map(() => new Object3D());
  private scratch = new Matrix4();
  private lateral = new Spring();
  private tip = new Spring();
  private drag = new Spring();
  private hem = new Spring();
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
  ) {
    if (reset || !this.active) {
      this.yaw = heading;
      this.gait = this.phase = 0;
      for (const spring of [this.lateral, this.tip, this.drag, this.hem])
        spring.reset();
    }
    this.active = true;
    dt = Math.min(dt, 0.1);
    const angle = deltaAngle(heading - this.yaw);
    const rotation = angle * -Math.expm1(-14 * dt);
    this.yaw = deltaAngle(this.yaw + rotation);
    this.gait += (speed - this.gait) * -Math.expm1(-15 * dt);
    this.phase = (this.phase + dt * 9.8 * this.gait) % (2 * Math.PI);
    const stride = Math.sin(this.phase) * this.gait;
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
    j[0].position.y = bind[0].elements[13] + Math.abs(stride) * 0.34;
    j[0].rotation.y = stride * 0.075;
    j[1].rotation.set(
      this.gait * 0.045,
      -stride * 0.15 - swing * 0.34,
      stride * 0.023,
    );
    j[2].rotation.set(
      -this.gait * 0.025,
      clamp(angle * 0.23, 0.3) + stride * 0.055,
      -stride * 0.02,
    );
    j[3].rotation.x = stride * 0.51;
    j[5].rotation.x = -stride * 0.51;
    j[4].rotation.x = Math.max(0, -stride) * 0.52;
    j[6].rotation.x = Math.max(0, stride) * 0.52;
    j[7].rotation.x = -stride * 0.4;
    j[8].rotation.x = -0.11 - Math.max(0, stride) * 0.18;
    j[9].rotation.set(stride * 0.4 - swing * 0.85, swing * 0.7, -swing * 0.75);
    j[10].rotation.x = -0.09 + swing * 0.32;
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
      Math.abs(angle) +
        this.gait +
        Math.abs(sway) +
        Math.abs(tail) +
        Math.abs(drag) +
        Math.abs(hem) >
        0.002 ||
      (elapsed >= 0 && elapsed < 280);
  }
}
