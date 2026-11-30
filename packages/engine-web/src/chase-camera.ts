import { smoothstep } from "./math.ts";

export interface CameraPoint { x: number; y: number; z: number }
type CameraBox = readonly [number, number, number, number, number, number];
const axes = ["x", "y", "z"] as const;

/** First contact along the camera arm. Padding and the stop margin are in metres. */
export function cameraBoxFraction(focus: CameraPoint, eye: CameraPoint, boxes: readonly CameraBox[],
  padding = .28, margin = .02) {
  const length = Math.hypot(eye.x - focus.x, eye.y - focus.y, eye.z - focus.z);
  if (length === 0) return 1;
  let safe = 1;
  for (const box of boxes) {
    let enter = -Infinity, exit = Infinity;
    let nearest = Infinity, movingOut = false;
    for (let i = 0; i < 3; i++) {
      const axis = axes[i], origin = focus[axis], delta = eye[axis] - origin;
      const low = box[i] - padding - origin, high = box[i + 3] + padding - origin;
      if (-low < nearest) { nearest = -low; movingOut = delta < 0; }
      if (high < nearest) { nearest = high; movingOut = delta > 0; }
      if (delta === 0) {
        if (low >= 0 || high <= 0) { exit = -Infinity; break; }
      } else {
        const a = low / delta, b = high / delta;
        enter = Math.max(enter, Math.min(a, b));
        exit = Math.min(exit, Math.max(a, b));
      }
    }
    if (exit <= Math.max(0, enter) || enter >= safe) continue;
    if (enter < 0 && movingOut) continue;
    safe = Math.max(0, enter - margin / length);
  }
  return safe;
}
export interface CameraSubject extends CameraPoint {
  yaw: number;
  pitch: number;
  roll: number;
  speed: number;
}

export interface CameraPose {
  position: CameraPoint;
  focus: CameraPoint;
  roll: number;
  fov: number;
}

export interface ChaseCameraOptions {
  distance: number;
  height: number;
  fov: number;
  cruise: number;
  rollGain?: number;
  fit?: (focus: Readonly<CameraPoint>, camera: CameraPoint) => number;
}

export function angleDelta(from: number, to: number) {
  const diff = to - from;
  return Math.atan2(Math.sin(diff), Math.cos(diff));
}

function approach(value: number, target: number, rate: number, dt: number) {
  return value + (target - value) * -Math.expm1(-rate * dt);
}

export class ChaseCamera {
  readonly pose: CameraPose = {
    position: { x: 0, y: 0, z: 0 },
    focus: { x: 0, y: 0, z: 0 },
    roll: 0,
    fov: 50,
  };
  orbit = 0;
  tilt = 0;
  motion = 1;
  private yaw = 0;
  private pitch = 0;
  private distance = 0;
  private height = 0;
  private cut = 1;
  private ready = false;

  private readonly options: ChaseCameraOptions;

  constructor(options: ChaseCameraOptions) {
    this.options = options;
  }

  reset() {
    this.ready = false;
  }

  /**
   * fit may raise the proposed position to clear a low roof and return a safe
   * fraction in [0,1] for that segment. Queries run against the current scene.
   */
  update(target: CameraSubject, dt: number): Readonly<CameraPose> {
    const o = this.options, { pose } = this;
    const rateDt = this.ready ? Math.max(0, dt) : 5;
    this.yaw += angleDelta(this.yaw, target.yaw + this.orbit) * -Math.expm1(-5 * rateDt);
    this.pitch = approach(this.pitch, target.pitch * 0.65 + this.tilt, 4.6, rateDt);
    const speed = smoothstep(0.65, 1.8, target.speed / o.cruise) * this.motion;
    this.distance = approach(this.distance, o.distance * (1 + 0.48 * speed), 3, rateDt);
    this.height = approach(this.height, o.height * (1 + 0.22 * speed), 3, rateDt);
    pose.fov = approach(pose.fov, o.fov + speed * 12, 3, rateDt);
    pose.roll = approach(pose.roll, target.roll * (o.rollGain ?? 0.25) * this.motion, 4, rateDt);
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    const sp = Math.sin(this.pitch), cp = Math.cos(this.pitch);
    const d = this.distance * cp - this.height * sp;
    pose.position.x = target.x - sy * d;
    pose.position.y = target.y - this.distance * sp + this.height * cp;
    pose.position.z = target.z + cy * d;
    // Sweep from the subject, then compose a separate look-ahead anchor.
    pose.focus.x = target.x;
    pose.focus.y = target.y + 0.45;
    pose.focus.z = target.z;
    const safe = Math.max(0, Math.min(1, o.fit?.(pose.focus, pose.position) ?? 1));
    this.cut = !this.ready || safe < this.cut ? safe : approach(this.cut, safe, 2.7, rateDt);
    pose.position.x = pose.focus.x + (pose.position.x - pose.focus.x) * this.cut;
    pose.position.y = pose.focus.y + (pose.position.y - pose.focus.y) * this.cut;
    pose.position.z = pose.focus.z + (pose.position.z - pose.focus.z) * this.cut;
    const lead = Math.max(.05, (0.8 + speed * 2) * this.cut);
    pose.focus.x += sy * cp * lead;
    pose.focus.y += sp * lead;
    pose.focus.z -= cy * cp * lead;
    this.ready = true;
    return pose;
  }
}
