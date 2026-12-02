import { MathUtils, Quaternion, Vector3, type Object3D } from "three";
import type { ValleyFlightStance } from "./valley-flight";
import type { ElainaWalkAction } from "./elaina-walk";

export interface ValleyLocomotionPose {
  mode: "idle" | "walk" | "run";
  walkAction?: ElainaWalkAction;
  /** Phase and stride both describe a full left-to-left cycle. */
  phase: number;
  stride?: number;
  blend: number;
  runBlend?: number;
  lift: number;
  speed: number;
  rootX: number;
  rootY: number;
  rootZ: number;
  yaw: number;
  scale: number;
  groundAt?: (x: number, z: number, referenceY: number) => number;
  /** Phase reaches one at ground contact. Blend fades out while gait resumes. */
  jump?: { phase: number; blend: number; recovery: number; moving: number; lead: 0 | 1 };
  flight?: ValleyFlightStance;
  reset?: boolean;
}

type Joint = { node: Object3D; authored: Vector3; orientation: Quaternion };
type Chain = readonly [Joint, Joint, Joint];
type Pair<T> = readonly [T, T];
const UP = new Vector3(0, 1, 0), FORWARD = new Vector3(0, 0, 1), SIDE = new Vector3(1, 0, 0);
const TAU = Math.PI * 2, RAD_TO_DEG = 180 / Math.PI;
const FOOT_REACH = .68;
const WALK_STANCE_TRAVEL = .90, RUN_STANCE_TRAVEL = .66;
const STEP_UP = .24;
const STEP_DOWN = .28;
const clamp01 = (x: number) => MathUtils.clamp(x, 0, 1);
const ease = (x: number) => x * x * (3 - 2 * x);
const turnDelta = (target: number, from: number) => Math.atan2(Math.sin(target - from), Math.cos(target - from));

const style = {
  idle:   { stance: .64, stride: .56, clearance: .040, swing: .09, elbow: .15, lean: 0, armOffset: .014, kneeDrive: 0 },
  walk:   { stance: .60, stride: .70, clearance: .105, swing: .135, elbow: .17, lean: .008, armOffset: .014, kneeDrive: 0 },
  // Keep the chest open and the elbows loose while the arms counter-swing.
  run:    { stance: .30, stride: 3.30, clearance: .205, swing: .46, elbow: .42, lean: .19, armOffset: .014, kneeDrive: .45 },
};

class Limb {
  readonly first: Vector3;
  readonly last: Vector3;
  readonly a: number;
  readonly b: number;
  constructor(readonly chain: Chain) {
    const [top, middle, bottom] = chain;
    this.first = middle.authored.clone().sub(top.authored);
    this.last = bottom.authored.clone().sub(middle.authored);
    this.a = this.first.length();
    this.b = this.last.length();
    this.first.divideScalar(this.a);
    this.last.divideScalar(this.b);
  }
}

class Foot extends Limb {
  point = new Vector3();
  start = new Vector3();
  goal = new Vector3();
  idleGoal = new Vector3();
  ankle = new Vector3();
  takeoff = new Vector3();
  takeoffPitch = 0;
  planted = false;
  swinging = false;
  pitch = 0;
  kneeBend = 0;
  weight = 0;
  idleYaw = 0;
  yaw = 0;
  yawSin = 0;
  yawCos = 1;
  phase = 0;
  liftoff = 0;
}

class SpineJoint {
  readonly rest: Quaternion;
  readonly pitchAxis: Vector3;
  readonly twistAxis: Vector3;
  readonly rollAxis: Vector3;
  constructor(readonly joint: Joint, parent: Joint) {
    this.rest = parent.orientation.clone().invert().multiply(joint.orientation);
    const inverse = joint.orientation.clone().invert();
    this.pitchAxis = SIDE.clone().applyQuaternion(inverse);
    this.twistAxis = UP.clone().applyQuaternion(inverse);
    this.rollAxis = FORWARD.clone().applyQuaternion(inverse);
  }
}

export class ValleyGaitRig {
  private readonly feet: Pair<Foot>;
  private readonly arms: Pair<Limb>;
  private readonly spine: SpineJoint[];
  private readonly clavicles: Pair<SpineJoint>;
  private readonly toes: Pair<SpineJoint>;
  private readonly rootUp: Vector3;
  private readonly rootForward: Vector3;
  private readonly q = new Quaternion();
  private readonly parentRotation = new Quaternion();
  private readonly rotation = new Quaternion();
  private readonly sampledArm = new Quaternion();
  private readonly v = new Vector3();
  private readonly w = new Vector3();
  private readonly hip = new Vector3();
  private readonly knee = new Vector3();
  private readonly axis = new Vector3();
  private readonly pole = new Vector3();
  private readonly armRaises = [0, 0];
  private readonly armSpreads = [0, 0];
  private readonly settings = { ...style.idle };
  private x = 0;
  private z = 0;
  private ct = 1;
  private st = 0;
  private scale = 1;
  private pelvisY = 0;
  private pelvisForward = 0;
  private previousLift = 0;
  private torsoLean = 0;
  private idleTime = 0;
  private idleStep = -1;
  private idleSwing = -1;
  private idleLastFoot = -1;
  private idleTurn = false;
  private idleProgress = 1;
  private idleDuration = .18;
  private idleStartYaw = 0;
  private idleGoalYaw = 0;
  private idlePelvisYaw = 0;
  private previousYaw = 0;
  private wasIdle = true;
  private wasAirborne = false;
  private jumpLead: 0 | 1 | null = null;

  constructor(root: Joint, private readonly pelvis: Joint, spine: readonly Joint[], clavicles: Pair<Joint>,
    legs: Pair<Chain>, arms: Pair<Chain>, toes: Pair<Joint>, private readonly soleY: number, private readonly soleCenter: number) {
    this.feet = [new Foot(legs[0]), new Foot(legs[1])];
    this.arms = [new Limb(arms[0]), new Limb(arms[1])];
    this.spine = [pelvis, ...spine].map((joint, index, list) => new SpineJoint(joint, list[index - 1] ?? root));
    const chest = spine[2];
    this.clavicles = [new SpineJoint(clavicles[0], chest), new SpineJoint(clavicles[1], chest)];
    this.toes = [new SpineJoint(toes[0], legs[0][2]), new SpineJoint(toes[1], legs[1][2])];
    const inverseRoot = root.orientation.clone().invert();
    this.rootUp = UP.clone().applyQuaternion(inverseRoot);
    this.rootForward = FORWARD.clone().applyQuaternion(inverseRoot);
  }

  private toWorld(out: Vector3, lateral: number, forward: number, height: number) {
    return out.set(this.x + this.ct * lateral + this.st * forward, height,
      this.z - this.st * lateral + this.ct * forward);
  }

  private ground(pose: ValleyLocomotionPose, x: number, z: number) {
    const y = pose.groundAt?.(x, z, pose.rootY) ?? pose.rootY;
    const rise = y - pose.rootY;
    // A separately walkable upper storey is an invalid foot target from the lower floor.
    return Number.isFinite(y) && rise <= STEP_UP && rise >= -STEP_DOWN ? y : pose.rootY;
  }

  private setGround(pose: ValleyLocomotionPose, point: Vector3) {
    point.y = this.ground(pose, point.x, point.z);
  }

  private idleTargets(pose: ValleyLocomotionPose, dt: number, reset: boolean) {
    const turn = !reset && dt > 0 ? turnDelta(pose.yaw, this.previousYaw) / dt : 0;
    const turning = Math.abs(turn) > .14;
    this.idleTime = this.wasIdle && !reset && !turning ? this.idleTime + dt : 0;
    const entering = reset || !this.wasIdle;
    if (entering) {
      this.idleStep = this.idleSwing = this.idleLastFoot = -1;
      this.idleTurn = false;
      for (const foot of this.feet) foot.idleYaw = reset ? pose.yaw : this.previousYaw;
    }
    let step = -1;
    let highest = .065;
    for (let i = 0; i < 2; i++) {
      const foot = this.feet[i];
      const lateral = foot.chain[2].authored.x * pose.scale;
      const forward = this.soleCenter * pose.scale;
      this.toWorld(foot.goal, lateral, forward, pose.rootY);
      this.setGround(pose, foot.goal);
      if (this.idleTime < .15 || !pose.groundAt || (this.idleStep >= 0 && this.idleStep !== i)) continue;
      // Probe the heel and toe of a reachable tread. Walls and very narrow edges fail the test.
      const reach = .23;
      const probe = this.toWorld(this.v, lateral * 1.13, forward + reach, pose.rootY);
      const heel = this.ground(pose, probe.x - this.st * .060, probe.z - this.ct * .060);
      const toe = this.ground(pose, probe.x + this.st * .060, probe.z + this.ct * .060);
      const rise = Math.min(heel, toe) - foot.goal.y;
      const otherLateral = this.feet[1 - i].chain[2].authored.x * pose.scale;
      const other = this.toWorld(this.w, otherLateral, forward, pose.rootY);
      if (rise > highest && Math.abs(heel - toe) < .045 &&
          Math.abs(this.ground(pose, other.x, other.z) - pose.rootY) < .065) {
        highest = rise;
        step = i;
      }
    }
    this.idleStep = step;
    for (let i = 0; i < 2; i++) {
      const foot = this.feet[i];
      if (i === step) {
        this.toWorld(foot.goal, foot.chain[2].authored.x * pose.scale * 1.13, this.soleCenter * pose.scale + .23, pose.rootY);
        foot.goal.y += highest;
      }
      if (reset) {
        foot.point.copy(foot.goal);
        foot.planted = true;
      }
    }

    if (!reset && this.idleSwing < 0) {
      const [right, left] = this.feet;
      const errorR = right.point.distanceToSquared(right.goal), errorL = left.point.distanceToSquared(left.goal);
      const turnR = Math.abs(turnDelta(pose.yaw, right.idleYaw)) > .25;
      const turnL = Math.abs(turnDelta(pose.yaw, left.idleYaw)) > .25;
      const moveR = !right.planted || errorR > .04 ** 2 || turnR;
      const moveL = !left.planted || errorL > .04 ** 2 || turnL;
      if (moveR || moveL) {
        const outside = Number((left.chain[2].authored.x - right.chain[2].authored.x) * turn > 0);
        const i = right.planted !== left.planted ? Number(right.planted) : !moveR ? 1 : !moveL ? 0 :
          this.idleLastFoot >= 0 ? 1 - this.idleLastFoot : turning ? outside : Number(errorR < errorL);
        const foot = this.feet[i], support = this.feet[1 - i];
        if (!support.planted) {
          this.setGround(pose, support.point);
          support.planted = true;
        }
        this.idleSwing = i;
        this.idleTurn = turning || (i === 0 ? turnR : turnL);
        this.idleProgress = 0;
        this.idleDuration = this.idleTurn ? MathUtils.clamp(.19 - .017 * Math.abs(turn), .13, .18) : .21;
        const lead = this.idleTurn ? MathUtils.clamp(turn * this.idleDuration, -.60, .60) : 0;
        this.idleStartYaw = foot.idleYaw;
        this.idleGoalYaw = foot.idleYaw + turnDelta(pose.yaw + lead, foot.idleYaw);
        foot.start.copy(foot.point);
        const x = foot.goal.x - this.x, z = foot.goal.z - this.z;
        const c = Math.cos(lead), s = Math.sin(lead);
        foot.idleGoal.set(this.x + c * x + s * z, foot.goal.y, this.z - s * x + c * z);
        if (lead) this.setGround(pose, foot.idleGoal);
      }
    }

    if (this.idleSwing >= 0) {
      // Finish the committed swing before swapping support, even while yaw keeps changing.
      const foot = this.feet[this.idleSwing];
      const t = this.idleProgress = Math.min(1, this.idleProgress + dt / this.idleDuration);
      const blend = ease(t);
      foot.point.lerpVectors(foot.start, foot.idleGoal, blend);
      const reach = foot.start.distanceTo(foot.idleGoal);
      const clearance = this.idleTurn ? Math.min(.043, .013 + .11 * reach) : Math.min(.095, .018 + .17 * reach);
      const arc = 4 * t * (1 - t);
      foot.point.y = Math.max(foot.point.y, this.ground(pose, foot.point.x, foot.point.z)) + arc * arc * clearance;
      foot.idleYaw = MathUtils.lerp(this.idleStartYaw, this.idleGoalYaw, blend);
      foot.planted = t === 1;
      if (foot.planted) {
        this.idleLastFoot = this.idleSwing;
        this.idleSwing = -1;
        this.idleTurn = false;
      }
    }

    const pitchDecay = reset ? 0 : Math.exp(-16 * dt);
    for (const foot of this.feet) {
      const yaw = foot.idleYaw - pose.yaw;
      foot.yawSin = Math.sin(yaw);
      foot.yawCos = Math.cos(yaw);
      foot.yaw = Math.atan2(foot.yawSin, foot.yawCos);
      foot.pitch *= pitchDecay;
      foot.swinging = false;
      foot.weight = foot.planted ? 1 : .25;
    }
  }

  private alignIdlePelvis(dt: number, reset: boolean) {
    const target = this.wasIdle ? .85 * MathUtils.clamp((this.feet[0].yaw + this.feet[1].yaw) * .5, -1.4, 1.4) : 0;
    // Let the chest lead the turn while the hips follow the stance of the feet.
    const yaw = this.wasIdle || reset ? target : MathUtils.damp(this.idlePelvisYaw, target, 22, dt);
    this.idlePelvisYaw = Math.abs(yaw) < .001 ? 0 : yaw;
    if (!this.idlePelvisYaw) return;
    const hips = this.spine[0], chest = this.spine[3];
    hips.joint.node.quaternion.multiply(this.q.setFromAxisAngle(hips.twistAxis, yaw));
    chest.joint.node.quaternion.multiply(this.q.setFromAxisAngle(chest.twistAxis, -.44 * yaw));
  }

  private stepTargets(pose: ValleyLocomotionPose, settings: typeof style.walk, reset: boolean) {
    const blend = clamp01(pose.blend);
    const runBlend = clamp01(pose.runBlend ?? Number(pose.mode === "run"));
    const walkBlend = 1 - runBlend;
    const pitchRange = .11 + .105 * walkBlend + .025 * runBlend;
    const stride = pose.stride ?? settings.stride;
    // Limit how far the hips travel over a planted foot before the paired gait
    // reaches toe-off. Keeping the limit in distance avoids an overextended knee.
    const reach = MathUtils.lerp(WALK_STANCE_TRAVEL, RUN_STANCE_TRAVEL, runBlend);
    const duty = Math.min(settings.stance, reach / stride);
    const touchdown = stride * duty * .5;
    this.idleTime = 0;
    this.idleStep = -1;
    for (let i = 0; i < 2; i++) {
      const foot = this.feet[i];
      const phase = (pose.phase + i * .5) % 1;
      const lateral = foot.chain[2].authored.x * pose.scale;
      const center = this.soleCenter * pose.scale;
      const dx = foot.point.x - pose.rootX, dz = foot.point.z - pose.rootZ;
      const newCycle = phase < foot.phase;
      const outOfReach = foot.planted && dx * dx + dz * dz > (.48 ** 2);
      foot.phase = phase;
      // Once a foot swings, only its next cycle can start a new stance.
      // Both legs keep the same half-cycle spacing while the duty ratio changes.
      if (phase < duty && (reset || newCycle || (!foot.swinging && !outOfReach))) {
        if (!foot.planted || reset || newCycle) {
          this.toWorld(foot.point, lateral, center + touchdown - stride * phase, pose.rootY);
          this.setGround(pose, foot.point);
        }
        foot.planted = true;
        foot.swinging = false;
        foot.pitch = 0;
        foot.weight = 1;
      } else {
        if (!foot.swinging || reset || newCycle) {
          if (reset || newCycle) {
            // A long frame can skip a whole stance. Reconstruct its planted
            // position so that the new swing does not start from the old one.
            const forward = reset ? center - touchdown : center + touchdown - stride * phase;
            this.toWorld(foot.point, lateral, forward, pose.rootY);
            this.setGround(pose, foot.point);
          }
          foot.start.copy(foot.point);
          foot.liftoff = Math.min(duty, phase);
        }
        const swing = clamp01((phase - foot.liftoff) / (1 - foot.liftoff));
        this.toWorld(foot.goal, lateral, center + touchdown + stride * (1 - phase), pose.rootY);
        this.setGround(pose, foot.goal);
        const arc = 4 * swing * (1 - swing);
        const mid = 2 * swing - 1;
        // Zero ground speed at contact and release, with most of the travel
        // spread over mid-swing rather than concentrated in the passing pose.
        const glide = swing + swing * (1 - swing) * mid * mid * mid;
        const t = MathUtils.lerp(glide, ease(swing + .14 * settings.kneeDrive * arc), settings.kneeDrive);
        // Clear the ground early, then lower the foot with the toe raised for contact.
        const toeClearance = arc * arc * (1 + .43 * walkBlend * (.5 - swing));
        // Gather the heel into a high knee on the forward swing. The squared
        // arc keeps vertical velocity at zero when the sprint foot meets ground.
        const liftArc = MathUtils.lerp(toeClearance, arc * arc * (.82 + .36 * swing), settings.kneeDrive);
        foot.point.lerpVectors(foot.start, foot.goal, t);
        // A fast switch of stride or heading can otherwise drag a swinging foot
        // behind the hip until the solver clips its length and lifts the heel.
        const forward = this.st * (foot.point.x - pose.rootX) + this.ct * (foot.point.z - pose.rootZ) - center;
        const correction = MathUtils.clamp(forward, -.40, .41) - forward;
        foot.point.x += this.st * correction;
        foot.point.z += this.ct * correction;
        foot.point.y = Math.max(foot.point.y, this.ground(pose, foot.point.x, foot.point.z)) +
          settings.clearance * Math.max(.3, blend) * liftArc;
        foot.pitch = Math.sin(swing * TAU) * pitchRange * blend;
        foot.weight = 1 - .82 * arc;
        foot.planted = false;
        foot.swinging = true;
      }
    }
    return MathUtils.lerp(this.walkBalance(duty, walkBlend), .105 * settings.lean, runBlend);
  }

  private flightTargets(pose: ValleyLocomotionPose, air: ValleyFlightStance) {
    this.idleTime = 0;
    this.idleStep = this.idleSwing = -1;
    this.idlePelvisYaw = 0;
    for (let i = 0; i < 2; i++) {
      const foot = this.feet[i];
      const side = i * 2 - 1, lead = i === air.lead ? 1 : -1;
      const lift = .09 + .10 * air.drive + .055 * air.climb + lead * (.045 + .015 * air.breath) - side * air.bank * .038;
      const ahead = lead * (.055 + .04 * air.climb) - .25 * air.drive + .17 * air.brake;
      this.toWorld(foot.point, foot.chain[2].authored.x * this.scale + side * .032 * air.weight,
        this.soleCenter * this.scale + ahead * air.weight, pose.rootY + Math.max(.015, lift) * air.weight);
      foot.pitch = (.12 + .27 * air.drive - .12 * air.brake) * air.weight;
      foot.planted = false;
      foot.swinging = true;
      foot.weight = 0;
    }
  }

  private jumpTargets(pose: ValleyLocomotionPose, jump: NonNullable<ValleyLocomotionPose["jump"]>, reset: boolean) {
    const touchingDown = jump.phase >= 1;
    const spread = ease(clamp01(jump.phase / .33));
    const land = ease(clamp01((jump.phase - .65) / .35));
    const center = this.soleCenter * this.scale;
    const extent = Math.sqrt(jump.moving);
    this.idleTime = 0;
    this.idleStep = -1;
    for (let i = 0; i < 2; i++) {
      const foot = this.feet[i];
      const lead = i === jump.lead;
      const lateral = foot.chain[2].authored.x * this.scale;
      if (!this.wasAirborne) {
        const dx = foot.point.x - this.x, dz = foot.point.z - this.z;
        if (reset) foot.takeoff.set(lateral, 0, center);
        else foot.takeoff.set(this.ct * dx - this.st * dz, foot.point.y - pose.rootY, this.st * dx + this.ct * dz);
        foot.takeoffPitch = reset ? 0 : foot.pitch;
      }
      // Project the leading heel forward while the other leg trails from the hip.
      const airborneAhead = center + (lead ? .42 : -.31) * extent;
      const landingAhead = center + (lead ? .20 : -.15) * extent;
      const forward = MathUtils.lerp(MathUtils.lerp(foot.takeoff.z, airborneAhead, spread), landingAhead, land);
      this.toWorld(foot.point, MathUtils.lerp(foot.takeoff.x, lateral, spread), forward, pose.rootY);
      const ground = this.ground(pose, foot.point.x, foot.point.z);
      const airborneHeight = .10 + (lead ? -.01 : .025) * extent;
      const landingHeight = ground - pose.rootY + (lead ? 0 : .044 * extent);
      foot.point.y += pose.lift + MathUtils.lerp(MathUtils.lerp(foot.takeoff.y, airborneHeight, spread), landingHeight, land);
      foot.point.y = Math.max(ground, foot.point.y);
      foot.pitch = MathUtils.lerp(MathUtils.lerp(foot.takeoffPitch, (lead ? -.10 : .23) * extent, spread), 0, land);
      foot.planted = touchingDown && (lead || extent === 0);
      foot.weight = Number(foot.planted);
      foot.swinging = !foot.planted;
      if (touchingDown) {
        foot.phase = (pose.phase + i * .5) % 1;
        // The trailing foot starts its next swing from the landing pose.
        foot.liftoff = foot.phase;
        foot.start.copy(foot.point);
      }
    }
    this.wasAirborne = !touchingDown;
  }

  private jumpBalance(jump: NonNullable<ValleyLocomotionPose["jump"]>) {
    const lead = this.feet[jump.lead].point, trail = this.feet[1 - jump.lead].point;
    const center = this.soleCenter * this.scale;
    const settle = ease(clamp01((jump.phase - .68) / .32));
    const weight = .50 + .20 * settle * jump.moving;
    const x = MathUtils.lerp(trail.x, lead.x, weight) - this.x;
    const z = MathUtils.lerp(trail.z, lead.z, weight) - this.z;
    return MathUtils.clamp(this.st * x + this.ct * z - center, -.08, .13) * jump.blend;
  }

  private walkBalance(stance: number, slowWalk: number) {
    const [left, right] = this.feet;
    if (!left.planted && !right.planted) return 0;
    const support = (left.planted ? left : right).point;
    let { x, z } = support;
    if (left.planted && right.planted) {
      const front = left.phase < right.phase ? left : right;
      const back = front === left ? right : left;
      // Transfer the load across double support as the front foot makes contact.
      const transfer = ease(clamp01(front.phase / Math.max(.02, stance - .5)));
      x = MathUtils.lerp(back.point.x, front.point.x, transfer);
      z = MathUtils.lerp(back.point.z, front.point.z, transfer);
    }
    const offset = this.st * (x - this.x) + this.ct * (z - this.z) - this.soleCenter * this.scale;
    return MathUtils.clamp(MathUtils.lerp(.20, .53, slowWalk) * offset, -.13, .14);
  }

  private setWorldRotation(joint: Joint, world: Quaternion) {
    const parent = joint.node.parent!;
    this.parentRotation.setFromRotationMatrix(parent.matrixWorld).invert();
    joint.node.quaternion.copy(this.parentRotation.multiply(world));
    joint.node.updateWorldMatrix(false, false);
  }

  private aim(joint: Joint, base: Vector3, target: Vector3) {
    this.rotation.setFromUnitVectors(base, target.normalize()).multiply(joint.orientation);
    this.setWorldRotation(joint, this.rotation);
  }

  private localSole(foot: Foot, pose: ValleyLocomotionPose) {
    const dx = foot.point.x - pose.rootX, dz = foot.point.z - pose.rootZ;
    const depth = foot.chain[2].authored.y - this.soleY;
    const cp = Math.cos(foot.pitch), sp = Math.sin(foot.pitch);
    const pivot = this.soleCenter - foot.chain[2].authored.z;
    const heel = sp * depth - cp * pivot;
    return foot.ankle.set((this.ct * dx - this.st * dz) / this.scale + foot.yawSin * heel,
      (foot.point.y - pose.rootY) / this.scale + cp * depth + sp * pivot,
      (this.st * dx + this.ct * dz) / this.scale + foot.yawCos * heel);
  }

  private solveFoot(foot: Foot, authoredWeight: number) {
    const [thigh, calf, ankle] = foot.chain;
    thigh.node.updateWorldMatrix(false, false);
    this.hip.setFromMatrixPosition(thigh.node.matrixWorld);
    this.axis.subVectors(foot.ankle, this.hip);
    const length = this.axis.length();
    if (length < 1e-6) return;
    this.axis.divideScalar(length);
    const d = MathUtils.clamp(length, Math.abs(foot.a - foot.b) + .015, foot.a + foot.b - .001);
    const along = (foot.a ** 2 - foot.b ** 2 + d * d) / (2 * d);
    const height = Math.sqrt(Math.max(0, foot.a ** 2 - along * along));
    this.pole.set(foot.yawSin, 0, foot.yawCos);
    this.pole.addScaledVector(this.axis, -this.pole.dot(this.axis)).normalize();
    if (authoredWeight > 0) {
      // Keep the ground target and transfer only some of the authored knee
      // direction. A near-straight leg has no stable direction to transfer.
      const bend = this.v.copy(foot.first).applyQuaternion(this.q.copy(thigh.orientation).invert())
        .transformDirection(thigh.node.matrixWorld);
      bend.addScaledVector(this.axis, -bend.dot(this.axis));
      if (bend.lengthSq() > .01 && bend.normalize().dot(this.pole) > -.3)
        this.pole.lerp(bend, authoredWeight * (foot.planted ? .18 : .52)).normalize();
    }
    this.knee.copy(this.hip).addScaledVector(this.axis, along).addScaledVector(this.pole, height);
    this.aim(thigh, foot.first, this.v.subVectors(this.knee, this.hip));
    this.aim(calf, foot.last, this.v.copy(this.hip).addScaledVector(this.axis, d).sub(this.knee));
    this.rotation.setFromAxisAngle(SIDE, foot.pitch).multiply(ankle.orientation);
    if (foot.yaw) this.rotation.premultiply(this.q.setFromAxisAngle(UP, foot.yaw));
    this.setWorldRotation(ankle, this.rotation);
    const bend = (d * d - foot.a * foot.a - foot.b * foot.b) / (2 * foot.a * foot.b);
    foot.kneeBend = MathUtils.clamp(bend, -1, 1);
  }

  apply(pose: ValleyLocomotionPose, dt: number, reset: boolean, authoredWeight = 0, authoredHeight = 0) {
    reset ||= Boolean(pose.reset);
    this.x = pose.rootX;
    this.z = pose.rootZ;
    this.ct = Math.cos(pose.yaw);
    this.st = Math.sin(pose.yaw);
    this.scale = pose.scale;
    const settings = this.settings;
    const idle = pose.mode === "idle";
    const runBlend = idle ? 0 : clamp01(pose.runBlend ?? Number(pose.mode === "run"));
    const base = idle ? style.idle : style.walk;
    const mix = reset ? 1 : -Math.expm1(-9 * dt);
    settings.stance = MathUtils.lerp(settings.stance, MathUtils.lerp(base.stance, style.run.stance, runBlend), mix);
    settings.stride = MathUtils.lerp(settings.stride, MathUtils.lerp(base.stride, style.run.stride, runBlend), mix);
    settings.clearance = MathUtils.lerp(settings.clearance, MathUtils.lerp(base.clearance, style.run.clearance, runBlend), mix);
    settings.swing = MathUtils.lerp(settings.swing, MathUtils.lerp(base.swing, style.run.swing, runBlend), mix);
    settings.elbow = MathUtils.lerp(settings.elbow, MathUtils.lerp(base.elbow, style.run.elbow, runBlend), mix);
    settings.lean = MathUtils.lerp(settings.lean, MathUtils.lerp(base.lean, style.run.lean, runBlend), mix);
    settings.armOffset = MathUtils.lerp(settings.armOffset, MathUtils.lerp(base.armOffset, style.run.armOffset, runBlend), mix);
    settings.kneeDrive = MathUtils.lerp(settings.kneeDrive, MathUtils.lerp(base.kneeDrive, style.run.kneeDrive, runBlend), mix);
    const blend = clamp01(pose.blend);
    const jump = pose.jump;
    const air = pose.flight;
    this.jumpLead = jump?.lead ?? null;
    if (reset || !jump) this.wasAirborne = false;
    const jumping = jump && (jump.phase < 1 || this.wasAirborne);
    let groundBalance = .105 * settings.lean;
    if (air) this.flightTargets(pose, air);
    else if (jumping) this.jumpTargets(pose, jump, reset);
    else if (idle) this.idleTargets(pose, dt, reset);
    else groundBalance = this.stepTargets(pose, settings, reset);
    this.wasIdle = idle && !jumping && !air;
    this.previousYaw = pose.yaw;
    if (!this.wasIdle) for (const foot of this.feet) {
      foot.yaw = foot.yawSin = 0;
      foot.yawCos = 1;
    }

    const jumpMix = clamp01(jump?.blend ?? 0);
    const movingJump = jump?.moving ?? 0;
    // The arm and leg chains share the same side order. Lead with the opposite arm.
    const forwardArm = jump && movingJump > 0 ? 1 - jump.lead : -1;
    const jumpTwist = forwardArm < 0 ? 0 :
      -Math.sign(this.arms[forwardArm].chain[0].authored.x) * (.065 + .09 * movingJump) * jumpMix;
    const angle = pose.phase * TAU;
    const wave = Math.cos(angle) * blend;
    const twistWave = wave * (1 - jumpMix);
    const rollWave = Math.sin(angle) * blend * (1 - jumpMix);
    const float = jump ? ease(clamp01((jump.phase - .43) / .32)) * (1 - .35 * ease(clamp01((jump.phase - .86) / .14))) : 0;
    const brace = jump ? ease(clamp01((jump.phase - .84) / .16)) * jumpMix : 0;
    const recovery = jump?.recovery ?? 0;
    // The support leg absorbs the impact, then straightens with zero terminal velocity.
    const compression = 6.75 * recovery * (1 - recovery) ** 2;
    const jumpLean = movingJump > 0 ? .17 + movingJump * .17 - float * .035 : .022;
    const groundLean = settings.lean * blend * (1 - jumpMix);
    const lean = air ? (.035 + .17 * air.drive - .10 * air.brake) * air.weight
      : groundLean + jumpLean * jumpMix + brace * .045 + compression * .045;
    this.torsoLean = lean;
    // Account for the pitch split across the joints when targeting a chest angle.
    const proceduralSpine = 1 - .66 * authoredWeight;
    const spineLean = (lean + .39 * groundLean * settings.kneeDrive) * proceduralSpine;
    const lookAhead = clamp01(groundLean / .25);
    for (let i = 0; i < this.spine.length; i++) {
      const { joint, rest, pitchAxis, rollAxis, twistAxis } = this.spine[i];
      const pitchShare = i === 0 ? .54 : i < 4 ? .18
        : i === 4 ? MathUtils.lerp(-.17, -.58, lookAhead)
        : MathUtils.lerp(-.17, -.50, lookAhead);
      const pitch = spineLean * pitchShare - (air && i >= 4 ? .14 * air.drive * air.weight : 0);
      const twist = air ? (i >= 3 ? -.085 * air.bank * air.weight : 0)
        : (i === 0 ? .029 * twistWave - .24 * jumpTwist : i === 3 ? -.066 * twistWave + jumpTwist : 0) * proceduralSpine;
      const roll = air ? (i >= 4 ? -.10 * air.bank * air.weight : 0)
        : (i === 0 ? .012 : i === 3 ? -.016 : 0) * rollWave * proceduralSpine;
      joint.node.quaternion.slerp(rest, (i > 3 ? .90 + .1 * jumpMix : 1) * (1 - .64 * authoredWeight))
        .multiply(this.q.setFromAxisAngle(pitchAxis, pitch))
        .multiply(this.q.setFromAxisAngle(twistAxis, twist))
        .multiply(this.q.setFromAxisAngle(rollAxis, roll));
    }
    if (this.wasIdle || this.idlePelvisYaw) this.alignIdlePelvis(dt, reset);
    for (const { joint, rest } of this.clavicles) joint.node.quaternion.slerp(rest, 1 - authoredWeight);
    for (const { joint, rest } of this.toes) joint.node.quaternion.copy(rest);

    const balance = (jump ? this.jumpBalance(jump) : 0) + groundBalance * blend * (1 - jumpMix);
    this.pelvisForward = reset ? balance : MathUtils.damp(this.pelvisForward, balance, pose.mode === "walk" ? 14 : 24, dt);
    this.pelvis.node.position.addScaledVector(this.rootForward, this.pelvisForward / this.scale);
    this.pelvis.node.updateWorldMatrix(false, false);
    let bodyY = pose.lift + (this.idleStep < 0 ? 0 : .031) - brace * (.012 + .007 * movingJump) - compression * (.042 + .025 * movingJump);
    bodyY += MathUtils.clamp(.42 * authoredHeight, -.046, .035) * authoredWeight;
    let reachY = Infinity;
    let contactCeiling = Infinity;
    const groundWalk = !jump && pose.mode === "walk";
    if (groundWalk) {
      // Lower the hips ahead of double support, when the heels are farthest
      // apart. Scale the excursion with stride squared (pendulum sag).
      const stride = pose.stride ?? settings.stride;
      bodyY -= blend * (1 - runBlend) * (.008 + stride * stride * (.015 + .072 * wave * wave));
    }
    for (const foot of this.feet) {
      foot.chain[0].node.updateWorldMatrix(false, false);
      this.hip.setFromMatrixPosition(foot.chain[0].node.matrixWorld);
      this.localSole(foot, pose);
      const dx = foot.ankle.x - this.hip.x, dz = foot.ankle.z - this.hip.z;
      // Reserve a little flexion at full reach. Near a straight knee a small
      // change in heel distance otherwise causes a large change in joint angle.
      const extension = MathUtils.lerp((foot.a + foot.b) * .985, foot.a + foot.b - .012, runBlend);
      const vertical = Math.sqrt(Math.max(extension ** 2 * .12, extension ** 2 - dx * dx - dz * dz));
      // Release the extra pelvis correction as the other foot swings forward.
      const ceiling = (foot.ankle.y + vertical - this.hip.y) * pose.scale;
      reachY = Math.min(reachY, MathUtils.lerp(bodyY, ceiling, foot.weight));
      // During walking both heels must stay reachable, including the approaching
      // foot. Waiting until contact to lower the pelvis makes the leading knee pop.
      if (foot.planted || groundWalk) contactCeiling = Math.min(contactCeiling, ceiling);
    }
    bodyY = Math.max(pose.lift - .12, Math.min(bodyY, reachY));
    const previousY = this.pelvisY + (jump ? pose.lift - this.previousLift : 0);
    this.pelvisY = reset ? bodyY : MathUtils.lerp(previousY, bodyY, -Math.expm1(-22 * dt));
    this.previousLift = pose.lift;
    this.pelvisY = Math.min(this.pelvisY, Math.max(pose.lift - .125, contactCeiling));
    this.pelvis.node.position.addScaledVector(this.rootUp, this.pelvisY / this.scale);
    this.pelvis.node.updateWorldMatrix(false, false);
    for (let i = 1; i < this.spine.length; i++) this.spine[i].joint.node.updateWorldMatrix(false, false);
    for (const { joint } of this.clavicles) joint.node.updateWorldMatrix(false, false);

    for (let i = 0; i < 2; i++) {
      this.solveFoot(this.feet[i], authoredWeight);
      const arm = this.arms[i];
      const [shoulder, elbow, wrist] = arm.chain;
      if (authoredWeight >= 1) {
        shoulder.node.updateWorldMatrix(false, false);
        elbow.node.updateWorldMatrix(false, false);
        this.inspectArmDirection(shoulder, elbow, i);
        continue;
      }
      const sign = i * 2 - 1;
      const depth = sign * wave;
      const airborneRaise = forwardArm < 0 ? .29 + .075 * float
        : i === forwardArm ? .37 + .23 * movingJump + .055 * float
        : -.45 - .16 * movingJump + .09 * float;
      const airborneSpread = .16 + .052 * movingJump + float * (.10 + .44 * movingJump);
      const airborneElbow = forwardArm < 0 ? .35 - .20 * float
        : i === forwardArm ? .41 - .22 * float : .18 - .06 * float;
      const raise = air ? (.08 - .43 * air.drive - .18 * air.boost + .42 * air.brake
        + .17 * air.climb + sign * .13 * air.bank) * air.weight
        : MathUtils.lerp(.014 + (settings.armOffset - .014) * blend + settings.swing * depth, airborneRaise, jumpMix);
      const spread = air ? .108 + (.40 + .52 * air.drive - .40 * air.boost + .24 * air.brake
        + .18 * air.climb + sign * .32 * air.bank + .035 * air.breath) * air.weight
        : MathUtils.lerp(.108 + .027 * blend + .018 * Math.max(0, -depth), airborneSpread, jumpMix);
      this.sampledArm.copy(shoulder.node.quaternion);
      this.aim(shoulder, arm.first, this.v.set(sign * spread, -Math.cos(raise), Math.sin(raise)));
      this.blendArm(shoulder, authoredWeight);
      const elbowWave = depth + sign * .30 * rollWave;
      const flexion = raise + (air ? .22 + (.13 * air.boost + .20 * air.brake) * air.weight
        : MathUtils.lerp(settings.elbow + (elbowWave * .5 + .5) * .16 * blend, airborneElbow, jumpMix));
      this.sampledArm.copy(elbow.node.quaternion);
      this.aim(elbow, arm.last, this.v.set(sign * (spread * .57 - .035), -Math.cos(flexion), Math.sin(flexion)));
      this.blendArm(elbow, authoredWeight);
      this.sampledArm.copy(wrist.node.quaternion);
      this.rotation.setFromUnitVectors(arm.last, this.v).multiply(wrist.orientation);
      this.setWorldRotation(wrist, this.rotation);
      this.blendArm(wrist, authoredWeight);
      if (authoredWeight > 0) this.inspectArmDirection(shoulder, elbow, i);
      else {
        this.armRaises[i] = raise;
        this.armSpreads[i] = Math.atan(spread);
      }
    }
  }

  private blendArm(joint: Joint, authoredWeight: number) {
    if (authoredWeight <= 0) return;
    joint.node.quaternion.slerp(this.sampledArm, authoredWeight);
    joint.node.updateWorldMatrix(false, false);
  }

  private inspectArmDirection(shoulder: Joint, elbow: Joint, side: number) {
    const from = shoulder.node.matrixWorld.elements, to = elbow.node.matrixWorld.elements;
    const x = to[12] - from[12], y = to[13] - from[13], z = to[14] - from[14];
    this.armRaises[side] = Math.atan2(z, -y);
    this.armSpreads[side] = Math.atan2(Math.abs(x), Math.hypot(y, z));
  }

  inspect() {
    const hips = this.pelvis.node.matrixWorld.elements;
    const chest = this.spine[3].joint.node.matrixWorld.elements;
    const head = this.spine[this.spine.length - 1].joint;
    const gaze = this.v.copy(FORWARD).applyQuaternion(this.q.copy(head.orientation).invert()).transformDirection(head.node.matrixWorld);
    return {
      feet: this.feet.map((foot) => {
        const hip = foot.chain[0].node.matrixWorld.elements;
        const knee = foot.chain[1].node.matrixWorld.elements;
        const ankle = foot.chain[2].node.matrixWorld.elements;
        const depth = foot.chain[2].authored.y - this.soleY;
        const pitch = foot.pitch;
        const toe = Math.cos(pitch) * (this.soleCenter - foot.chain[2].authored.z) - Math.sin(pitch) * depth;
        const forward = (ankle[14] + toe * foot.yawCos) * this.scale;
        const lateral = (ankle[12] + toe * foot.yawSin) * this.scale;
        const y = foot.point.y + ((ankle[13] - foot.ankle.y) * this.scale);
        return { x: this.x + this.ct * lateral + this.st * forward, y, ahead: forward - this.soleCenter * this.scale,
          z: this.z - this.st * lateral + this.ct * forward, planted: foot.planted,
          kneeBend: Math.acos(foot.kneeBend) * RAD_TO_DEG,
          thighRaise: Math.atan2(knee[14] - hip[14], hip[13] - knee[13]) * RAD_TO_DEG };
      }),
      arms: this.arms.map(({ chain: [shoulder, , wrist] }, i) => ({
        raise: this.armRaises[i] * RAD_TO_DEG, abduction: this.armSpreads[i] * RAD_TO_DEG,
        ahead: (wrist.node.matrixWorld.elements[14] - shoulder.node.matrixWorld.elements[14]) * this.scale,
      })),
      stepFoot: this.idleStep < 0 ? null : this.idleStep,
      turnFoot: this.wasIdle && this.idleTurn ? this.idleSwing : null,
      jumpLead: this.jumpLead,
      pelvisOffset: this.pelvisY,
      pelvisForward: this.pelvisForward,
      torsoLean: this.torsoLean * RAD_TO_DEG,
      torsoAngle: Math.atan2(chest[14] - hips[14], chest[13] - hips[13]) * RAD_TO_DEG,
      headPitch: Math.asin(MathUtils.clamp(gaze.y, -1, 1)) * RAD_TO_DEG,
    };
  }
}
