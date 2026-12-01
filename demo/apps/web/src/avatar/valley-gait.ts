import type { ValleyLocomotionPose } from "./valley-locomotion";

const LAUNCH_TIME = .24;
const LAUNCH_HOLD = .15;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

// Keep the full 5 m/s command range while giving short thumb movements more room.
export function valleyPace(strength: number) {
  const u = clamp(strength, 0, 1);
  if (u < .08) return 0;
  if (u < .44) return (u - .08) * (.25 / .36);
  if (u < .86) return .25 + (u - .44) * (.46 / .42);
  return .71 + (u - .86) * (.29 / .14);
}

export class ValleyLocomotion {
  readonly pose: ValleyLocomotionPose & { launchProgress: number } = {
    mode: "idle", phase: 0, stride: .30, blend: 0, lift: 0, speed: 0, launchProgress: 0,
    rootX: 0, rootY: 0, rootZ: 0, yaw: 0, scale: 1, reset: true,
  };
  distance = 0;
  launches = 0;
  #held = 0;
  #still = 0;
  #stopDistance = 0;
  #takeoff = 0;
  #landing = 0;

  update(dt: number, distance: number, strength?: number, reset = false) {
    const p = this.pose;
    p.reset = reset;
    if (reset) {
      p.mode = "idle";
      p.phase = p.blend = p.lift = p.speed = p.launchProgress = 0;
      p.stride = .30;
      this.distance = this.launches = this.#held = this.#still = this.#stopDistance = 0;
      return p;
    }
    if (dt <= 0) return p;
    this.distance += distance;
    this.#still = distance > .0003 ? 0 : this.#still + dt;
    p.speed += (distance / dt - p.speed) * -Math.expm1(-20 * dt);
    const moving = p.speed >= .065 && this.#still < .075 && (strength === undefined || strength >= .08);
    const running = p.mode === "run" || p.mode === "launch";
    const wantsRun = strength === undefined ? p.speed >= (running ? 3.15 : 3.55)
      : strength >= (running ? .77 : .87) && p.speed >= (running ? 2.45 : 2.85);
    this.#held = moving && wantsRun ? Math.min(LAUNCH_HOLD, this.#held + dt) : 0;
    const brisk = strength === undefined ? p.speed >= (p.mode === "walk" ? 1.38 : 1.15)
      : strength >= (p.mode === "walk" ? .46 : .41) && p.speed > .95;

    if (!moving) {
      if (p.mode !== "idle") this.#stopDistance = (Math.ceil(p.phase * 2) * .5) - p.phase;
      p.mode = "idle";
    } else if (running && wantsRun) {
      if (p.mode === "launch") {
        p.launchProgress = Math.min(1, p.launchProgress + dt / LAUNCH_TIME);
        if (p.launchProgress === 1) {
          p.mode = "run";
          p.phase = this.#landing % 1;
        }
      }
    } else if (this.#held >= LAUNCH_HOLD) {
      this.#takeoff = p.phase;
      this.#landing = (Math.floor(p.phase * 2) + 1) * .5;
      p.mode = "launch";
      p.launchProgress = 0;
      this.launches++;
    } else {
      p.mode = brisk ? "brisk" : "walk";
    }

    p.blend += ((moving ? 1 : 0) - p.blend) * -Math.expm1(-(moving ? 14 : 18) * dt);
    if (p.mode === "launch") {
      p.phase = (this.#takeoff + (this.#landing - this.#takeoff) * p.launchProgress) % 1;
      const airborne = clamp((p.launchProgress - .12) / .88, 0, 1);
      p.lift = .085 * Math.sin(Math.PI * airborne) ** 2;
    } else {
      const landed = p.launchProgress === 1;
      p.launchProgress = 0;
      p.lift = landed ? 0 : p.lift * Math.exp(-24 * dt);
      if (p.lift < .0002) p.lift = 0;
      if (moving) {
        const stride = p.mode === "run" ? clamp(p.speed * .47, 1.65, 2.40)
          : p.mode === "brisk" ? clamp(p.speed * .61, .87, 1.72)
          : clamp(.28 + p.speed * .44, .30, .80);
        p.stride = stride;
        if (!landed) p.phase = (p.phase + distance / stride) % 1;
      } else if (this.#stopDistance > 0) {
        const step = Math.min(this.#stopDistance, dt * 1.6);
        p.phase = (p.phase + step) % 1;
        this.#stopDistance -= step;
      }
    }
    return p;
  }
}
