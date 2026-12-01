import type { ValleyLocomotionPose } from "./valley-locomotion";

const LAUNCH_TIME = .24;
const LAUNCH_HOLD = .15;
const STANDING_FLIGHT = .52;
const MOVING_FLIGHT = .84;
const JUMP_RECOVERY = .19;
const JUMP_RUN_PACE = .89;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const smooth = (u: number) => u * u * (3 - 2 * u);

function jumpArc(phase: number, moving: boolean) {
  const apex = moving ? .45 : .5;
  if (phase < apex) {
    const remaining = 1 - phase / apex;
    return 1 - remaining * remaining;
  }
  const descent = (phase - apex) / (1 - apex);
  const fall = descent * descent;
  // Match the ascent's flat tangent at the apex and ease the descent into contact.
  return 1 - fall * (1 + (moving ? .72 : 1) * fall * (1 - descent));
}

// Keep the full 5 m/s command range while giving short thumb movements more room.
export function valleyPace(strength: number) {
  const u = clamp(strength, 0, 1);
  if (u < .08) return 0;
  if (u < .44) return (u - .08) * (.25 / .36);
  if (u < .86) return .25 + (u - .44) * (.46 / .42);
  return .71 + (u - .86) * (.29 / .14);
}

export class ValleyLocomotion {
  readonly pose: ValleyLocomotionPose & { stride: number; launchProgress: number } = {
    mode: "idle", phase: 0, stride: .30, blend: 0, lift: 0, speed: 0, launchProgress: 0,
    rootX: 0, rootY: 0, rootZ: 0, yaw: 0, scale: 1, reset: true,
  };
  distance = 0;
  launches = 0;
  jumps = 0;
  #held = 0;
  #still = 0;
  #stopDistance = 0;
  #takeoff = 0;
  #landing = 0;
  #jumpStart = false;
  #jumpAge = -1;
  #jumpLanding = 0;
  #jumpFlight = STANDING_FLIGHT;
  #jumpHeight = .40;
  #runRelease = Infinity;
  #runRamp = 0;
  #nextJumpLead?: 0 | 1;
  #jump = { phase: 0, blend: 0, recovery: 0, moving: 0, lead: 0 as 0 | 1 };

  get canJump() { return this.#jumpAge < 0; }

  movementPace(strength: number) {
    const pace = valleyPace(strength);
    return strength >= this.#runRelease
      ? pace + Math.max(0, JUMP_RUN_PACE - pace) * smooth(this.#runRamp)
      : pace;
  }

  startJump(age = 0) {
    if (!this.canJump || age < 0 || age >= MOVING_FLIGHT) return false;
    this.#jumpAge = age;
    this.#jumpStart = true;
    this.jumps++;
    return true;
  }

  update(dt: number, distance: number, strength?: number, reset = false, jumpDt = dt) {
    const p = this.pose;
    p.reset = reset;
    if (reset) {
      p.mode = "idle";
      p.phase = p.blend = p.lift = p.speed = p.launchProgress = 0;
      p.stride = .30;
      p.jump = undefined;
      this.#jumpAge = -1;
      this.#jumpStart = false;
      this.#nextJumpLead = undefined;
      this.#runRelease = Infinity;
      this.#runRamp = 0;
      this.distance = this.launches = this.jumps = this.#held = this.#still = this.#stopDistance = 0;
      return p;
    }
    if (dt <= 0) return p;
    this.distance += distance;
    this.#still = distance > .0003 ? 0 : this.#still + dt;
    const speed = Math.min(5.2, distance / Math.max(dt, jumpDt));
    p.speed += (speed - p.speed) * -Math.expm1(-20 * dt);
    const moving = p.speed >= .065 && this.#still < .075 && (strength === undefined || strength >= .08);
    const running = p.mode === "run" || p.mode === "launch";
    if (this.#runRelease !== Infinity && (strength === undefined || strength < this.#runRelease || this.#still >= .18)) {
      this.#runRelease = Infinity;
      this.#runRamp = 0;
    }
    let wantsRun = strength === undefined ? p.speed >= (running ? 3.15 : 3.55)
      : strength >= this.#runRelease || (strength >= (running ? .77 : .87) && p.speed >= (running ? 1.45 : 1.8));
    if (this.#runRelease !== Infinity) this.#runRamp = Math.min(1, this.#runRamp + dt / .22);
    this.#held = moving && wantsRun ? Math.min(LAUNCH_HOLD, this.#held + dt) : 0;
    const brisk = strength === undefined ? p.speed >= (p.mode === "walk" ? 1.38 : 1.15)
      : strength >= (p.mode === "walk" ? .46 : .41) && p.speed > .95;

    const previousJumpAge = this.#jumpAge;
    if (this.#jumpStart) {
      const takeoffSpeed = Math.max(speed, moving ? p.speed : 0);
      const movingJump = takeoffSpeed > .22 && (strength === undefined || strength >= .08);
      const lead = this.#nextJumpLead ?? (p.phase < .5 ? 1 : 0);
      this.#jump.lead = lead;
      this.#jump.moving = movingJump ? clamp(.28 + takeoffSpeed * .145, 0, 1) : 0;
      this.#jumpFlight = movingJump ? .60 + (MOVING_FLIGHT - .60) * this.#jump.moving : STANDING_FLIGHT;
      this.#jumpHeight = movingJump ? .56 + .40 * this.#jump.moving : .40;
      this.#jumpLanding = lead * .5;
      if (movingJump) this.#nextJumpLead = lead === 0 ? 1 : 0;
    } else if (this.#jumpAge >= 0) this.#jumpAge += jumpDt;
    this.#jumpStart = false;
    const flight = this.#jumpFlight;
    const jumpLanded = previousJumpAge >= 0 && previousJumpAge < flight && this.#jumpAge >= flight;
    const jumping = this.#jumpAge >= 0 && (this.#jumpAge < flight + JUMP_RECOVERY || jumpLanded);
    if (!jumping && previousJumpAge >= 0) {
      this.#jumpAge = -1;
      p.jump = undefined;
      p.lift = 0;
    }
    if (jumping) {
      const age = this.#jumpAge;
      const phase = this.#jump.phase = Math.min(1, age / flight);
      const recovery = this.#jump.recovery = jumpLanded ? 0 : clamp((age - flight) / JUMP_RECOVERY, 0, 1);
      this.#jump.blend = smooth(Math.min(1, age / .09)) * (1 - smooth(recovery));
      p.jump = this.#jump;
      p.lift = this.#jumpHeight * jumpArc(phase, this.#jump.moving > 0);
      p.launchProgress = 0;
      if (jumpLanded) {
        p.phase = this.#jumpLanding;
        this.#stopDistance = 0;
        if (this.#jump.moving > 0 && moving && strength !== undefined) {
          // Keep running while the player holds the landing input. Easing the
          // stick back or letting go cancels the acceleration immediately.
          this.#runRelease = Math.max(.10, strength - .15);
          wantsRun = true;
        }
      }
      p.mode = !moving ? "idle" : wantsRun ? "run" : brisk ? "brisk" : "walk";
    } else if (!moving) {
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
    if (moving) {
      const stride = p.mode === "run" || p.mode === "launch" ? clamp(p.speed * .47, 1.15, 2.40)
        : p.mode === "brisk" ? clamp(.56 + p.speed * .34, .92, 1.74)
        : clamp(.28 + p.speed * .44, .30, .80);
      p.stride += (stride - p.stride) * -Math.expm1(-12 * dt);
    }
    if (p.jump && p.jump.phase < 1) return p;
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
        if (!landed && !jumpLanded) p.phase = (p.phase + distance / p.stride) % 1;
      } else if (this.#stopDistance > 0) {
        const step = Math.min(this.#stopDistance, dt * 1.6);
        p.phase = (p.phase + step) % 1;
        this.#stopDistance -= step;
      }
    }
    return p;
  }
}
