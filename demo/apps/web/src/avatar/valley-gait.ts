import type { ValleyLocomotionPose } from "./valley-locomotion";

const STICK_DEAD_ZONE = .08;
const BRISK_START = .55;
const BRISK_RELEASE = .51;
const BRISK_PACE = .33;
const STANDING_FLIGHT = .52;
const MOVING_FLIGHT = .84;
const JUMP_RECOVERY = .19;
const JUMP_RUN_PACE = .89;
const RUN_RAMP_TIME = .22;
// Peers can enter view after the jump. Infer sprint from speeds above the
// brisk cap, including centimetre rounding and 20% snapshot catch-up.
const PEER_RUN_START_SPEED = 3.9;
const PEER_RUN_RELEASE_SPEED = 3.65;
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

// Two continuous input ranges. Full stick without a running jump is a brisk walk.
export function valleyPace(strength: number) {
  const u = clamp(strength, 0, 1);
  const walkPace = .25;
  if (u <= STICK_DEAD_ZONE) return 0;
  if (u < BRISK_START) return (u - STICK_DEAD_ZONE) * (walkPace / (BRISK_START - STICK_DEAD_ZONE));
  return walkPace + (u - BRISK_START) * ((BRISK_PACE - walkPace) / (1 - BRISK_START));
}

export class ValleyLocomotion {
  readonly pose: ValleyLocomotionPose & { stride: number } = {
    mode: "idle", phase: 0, stride: .30, blend: 0, lift: 0, speed: 0,
    rootX: 0, rootY: 0, rootZ: 0, yaw: 0, scale: 1, reset: true,
  };
  distance = 0;
  jumps = 0;
  #still = 0;
  #stopDistance = 0;
  #jumpStart = false;
  #jumpAge = -1;
  #jumpLanding = 0;
  #jumpFlight = STANDING_FLIGHT;
  #jumpHeight = .40;
  #runRelease = Infinity;
  #runRamp = 0;
  #nextJumpLead?: 0 | 1;
  #jump = { phase: 0, blend: 0, recovery: 0, moving: 0, lead: 0 as 0 | 1 };

  // Touchdown ends the flight. The remaining recovery only blends the pose.
  get canJump() { return !this.#jumpStart && (this.#jumpAge < 0 || this.#jumpAge >= this.#jumpFlight); }

  movementPace(strength: number) {
    const pace = valleyPace(strength);
    if (strength <= STICK_DEAD_ZONE || strength < this.#runRelease) return pace;
    const runPace = JUMP_RUN_PACE + (1 - JUMP_RUN_PACE) * Math.min(1, strength);
    return pace + (runPace - pace) * smooth(this.#runRamp);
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
      p.phase = p.blend = p.lift = p.speed = 0;
      p.stride = .30;
      p.jump = undefined;
      this.#jumpAge = -1;
      this.#jumpStart = false;
      this.#nextJumpLead = undefined;
      this.#runRelease = Infinity;
      this.#runRamp = 0;
      this.distance = this.jumps = this.#still = this.#stopDistance = 0;
      return p;
    }
    if (dt <= 0) return p;
    this.distance += distance;
    this.#still = distance > .0003 ? 0 : this.#still + dt;
    const speed = Math.min(5.2, distance / Math.max(dt, jumpDt));
    p.speed += (speed - p.speed) * -Math.expm1(-20 * dt);
    const moving = p.speed >= .065 && this.#still < .075 && (strength === undefined || strength > STICK_DEAD_ZONE);
    const running = p.mode === "run";
    let wantsRun;
    if (strength === undefined) {
      wantsRun = p.speed >= (running ? PEER_RUN_RELEASE_SPEED : PEER_RUN_START_SPEED);
    } else {
      if (this.#runRelease !== Infinity &&
          (strength <= STICK_DEAD_ZONE || strength < this.#runRelease || this.#still >= .18)) {
        this.#runRelease = Infinity;
        this.#runRamp = 0;
      }
      wantsRun = strength >= this.#runRelease;
      if (wantsRun) this.#runRamp = Math.min(1, this.#runRamp + dt / RUN_RAMP_TIME);
    }
    const brisk = moving && (strength === undefined ? p.speed >= (p.mode === "brisk" ? 1.11 : 1.25)
      : strength >= (p.mode === "brisk" ? BRISK_RELEASE : BRISK_START));

    const previousJumpAge = this.#jumpAge;
    if (this.#jumpStart) {
      const takeoffSpeed = Math.max(speed, moving ? p.speed : 0);
      const movingJump = takeoffSpeed > .22 && (strength === undefined || strength > STICK_DEAD_ZONE);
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
      if (jumpLanded) {
        p.phase = this.#jumpLanding;
        this.#stopDistance = 0;
        if (this.#jump.moving > 0 && moving && strength !== undefined) {
          // Keep running while the player holds the landing input. Easing
          // the stick back or letting go cancels the acceleration.
          this.#runRelease = Math.max(STICK_DEAD_ZONE, strength - .15);
          wantsRun = true;
        }
      }
    } else if (!moving && p.mode !== "idle") {
      this.#stopDistance = (Math.ceil(p.phase * 2) * .5) - p.phase;
    }
    p.mode = !moving ? "idle" : wantsRun ? "run" : brisk ? "brisk" : "walk";

    p.blend += ((moving ? 1 : 0) - p.blend) * -Math.expm1(-(moving ? 14 : 18) * dt);
    if (moving) {
      const stride = p.mode === "run" ? clamp(p.speed * .47, 1.15, 2.40)
        : p.mode === "brisk" ? clamp(.53 + p.speed * .35, .90, 1.12)
        : clamp(.28 + p.speed * .44, .30, .80);
      p.stride += (stride - p.stride) * -Math.expm1(-12 * dt);
    }
    if (p.jump && p.jump.phase < 1) return p;
    if (moving) {
      if (!jumpLanded) p.phase = (p.phase + distance / p.stride) % 1;
    } else if (this.#stopDistance > 0) {
      const step = Math.min(this.#stopDistance, dt * 1.6);
      p.phase = (p.phase + step) % 1;
      this.#stopDistance -= step;
    }
    return p;
  }
}
