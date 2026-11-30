import { HeroMotion, jointPoseSize } from "../../web/src/hero-motion";
import { cycleDistance, jumpLift, jumpMs, smooth, type BodyProfile } from "../../web/src/locomotion";
import { type Sample } from "./contracts";

export const heroActions = { idle: "待机", walk: "行走", run: "奔跑", jump: "跳跃", strike: "挥击" };
export type HeroAction = keyof typeof heroActions;

const speedOf = (action: HeroAction) => action === "run" ? 1 : action === "walk" ? 0.36 : 0;
const gesture = (action: HeroAction) => action === "jump" || action === "strike";
const travelSpeed = 41;
const gestureInterval = 1.55;
const fadeTime = 0.16;

/** Play or deterministically seek the game's movement controller on a stationary stand. */
export class HeroPreview {
  private action?: HeroAction;
  private heading = 0;
  private speed = 0;
  private x = 0;
  private z = 0;
  private gestureAt = 0;
  private blendAt = -Infinity;
  private fromLift = 0;
  private readonly blend = { from: new Float32Array(jointPoseSize), weight: 0 };
  elapsed = 0;
  lift = 0;

  constructor(readonly motion: HeroMotion) {}

  sample({ seconds, dt, reset, paused }: Sample, profile: BodyProfile, action: HeroAction, heading: number) {
    const changed = action !== this.action;
    if (reset || this.action === undefined || (paused && (changed || heading !== this.heading))) {
      this.seek(profile, action, heading, seconds);
      return;
    }
    if (changed) {
      if (gesture(action) || gesture(this.action)) {
        this.motion.writeLocalPose(this.blend.from);
        this.blendAt = seconds;
        this.fromLift = this.lift;
      }
      this.gestureAt = seconds;
      this.action = action;
    }
    this.heading = heading;
    if (dt > 0) {
      const target = speedOf(action);
      const prior = this.speed;
      const decay = -Math.expm1(-12 * dt);
      this.speed = prior + (target - prior) * decay;
      if (target === 0 && this.speed < 0.0001) this.speed = 0;
      // Integrate the eased speed over the frame so phase follows traveled distance.
      const distance = travelSpeed * (target * dt + (prior - target) * decay / 12);
      this.x += Math.sin(heading) * distance;
      this.z += Math.cos(heading) * distance;
      this.pose(profile, action, seconds, dt);
    }
  }

  private seek(profile: BodyProfile, action: HeroAction, heading: number, seconds: number) {
    this.action = action;
    this.heading = heading;
    this.speed = speedOf(action);
    this.x = this.z = 0;
    this.gestureAt = 0;
    this.blendAt = -Infinity;

    const velocity = this.speed * travelSpeed;
    const period = velocity > 0 ? cycleDistance(profile, this.speed, smooth(0.49, 0.82, this.speed)) / velocity : 0;
    // Replay from the same contact phase and give springs time to settle. Work
    // stays bounded even when the timeline jumps several hours.
    const warmup = 1.8;
    const start = period > 0
      ? (Math.floor(seconds / period) - Math.ceil(warmup / period)) * period
      : Math.max(0, seconds - warmup);
    const step = 1 / 60;
    const vx = Math.sin(heading) * velocity, vz = Math.cos(heading) * velocity;
    this.pose(profile, action, start, 0, true);
    let previous = start;
    for (let i = 1; ; i++) {
      const time = Math.min(seconds, start + i * step);
      if (time <= previous) break;
      this.x = vx * (time - start);
      this.z = vz * (time - start);
      this.pose(profile, action, time, time - previous);
      if (time === seconds) break;
      previous = time;
    }
  }

  private pose(profile: BodyProfile, action: HeroAction, seconds: number, dt: number, reset = false) {
    const local = gesture(action) ? (seconds - this.gestureAt) % gestureInterval : seconds;
    this.elapsed = local;
    const jump = action === "jump" ? Math.min(1, local * 1000 / jumpMs) : 1;
    const strike = action === "strike" ? local * 1000 : -1;
    const fade = 1 - smooth(0, fadeTime, seconds - this.blendAt);
    this.blend.weight = fade;
    this.motion.animate(this.heading, this.speed, strike, dt, reset, profile, jump, seconds,
      this.x, this.z, reset ? { initialGait: this.speed } : fade > 0 ? this.blend : undefined);
    const lift = jumpLift(jump);
    this.lift = lift + (this.fromLift - lift) * fade;
  }
}
