import { MathUtils, Quaternion, Vector3, type Object3D } from "three";

export interface ValleyLocomotionPose {
  mode: "idle" | "walk" | "brisk" | "launch" | "run";
  /** Phase and stride both describe a full left-to-left cycle. */
  phase: number;
  stride?: number;
  blend: number;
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
  reset?: boolean;
}

type Joint = { node: Object3D; authored: Vector3; orientation: Quaternion };
type Chain = readonly [Joint, Joint, Joint];
type Pair<T> = readonly [T, T];
const UP = new Vector3(0, 1, 0), FORWARD = new Vector3(0, 0, 1), SIDE = new Vector3(1, 0, 0);
const TAU = Math.PI * 2, RAD_TO_DEG = 180 / Math.PI;
const FOOT_REACH = .68;
const MAX_STANCE_TRAVEL = .66;
const STEP_UP = .24;
const STEP_DOWN = .28;
const clamp01 = (x: number) => MathUtils.clamp(x, 0, 1);
const ease = (x: number) => x * x * (3 - 2 * x);

const style = {
  idle:   { stance: .64, stride: .56, clearance: .040, swing: .09, elbow: .15, lean: 0, armOffset: .014 },
  walk:   { stance: .64, stride: .70, clearance: .043, swing: .135, elbow: .17, lean: .008, armOffset: .014 },
  brisk:  { stance: .47, stride: 1.52, clearance: .050, swing: .31, elbow: .36, lean: .053, armOffset: .108 },
  launch: { stance: .42, stride: 1.50, clearance: .055, swing: .19, elbow: .28, lean: .084, armOffset: .085 },
  run:    { stance: .25, stride: 2.40, clearance: .076, swing: .26, elbow: .47, lean: .195, armOffset: -.25 },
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
  idleProgress = 1;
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
  private idleSupport = -1;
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
    this.idleTime = this.wasIdle && !reset ? this.idleTime + dt : 0;
    if (reset || !this.wasIdle) this.idleStep = -1;
    if (reset) this.idleSupport = -1;
    else if (!this.wasIdle) this.idleSupport = this.feet[0].planted ? 0 : this.feet[1].planted ? 1 : -1;
    else if (this.idleSupport >= 0 && this.feet[1 - this.idleSupport].idleProgress === 1) this.idleSupport = -1;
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
      } else if (i === this.idleSupport) {
        // Let the lifted foot find the floor before the supporting foot steps home.
        foot.goal.copy(foot.point);
      }
      if (reset) {
        foot.point.copy(foot.goal);
        foot.idleGoal.copy(foot.goal);
        foot.start.copy(foot.goal);
        foot.idleProgress = 1;
      } else if (!this.wasIdle || foot.idleGoal.distanceToSquared(foot.goal) > .000225) {
        foot.start.copy(foot.point);
        foot.idleGoal.copy(foot.goal);
        foot.idleProgress = foot.start.distanceToSquared(foot.idleGoal) > .000001 ? 0 : 1;
      }
      const t = foot.idleProgress = Math.min(1, foot.idleProgress + 4.8 * dt);
      foot.point.lerpVectors(foot.start, foot.idleGoal, ease(t));
      const shift = Math.min(.095, .19 * foot.start.distanceTo(foot.idleGoal));
      foot.point.y += 4 * t * (1 - t) * shift;
      foot.pitch *= reset ? 0 : Math.exp(-16 * dt);
      foot.planted = t === 1 || i === this.idleSupport;
      foot.swinging = false;
      foot.weight = 1;
    }
  }

  private stepTargets(pose: ValleyLocomotionPose, settings: typeof style.walk, reset: boolean) {
    const walking = pose.mode !== "run";
    const blend = clamp01(pose.blend);
    const stride = pose.stride ?? settings.stride;
    // Limit how far the hips travel over a planted foot before the paired gait
    // reaches toe-off. Keeping the limit in distance avoids an overextended knee.
    const duty = Math.min(settings.stance, MAX_STANCE_TRAVEL / stride);
    const touchdown = stride * duty * .5;
    const flying = pose.lift > .002;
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
      if (phase < duty && !flying && (reset || newCycle || (!foot.swinging && !outOfReach))) {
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
          if (reset || (newCycle && !flying)) {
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
        const t = ease(swing);
        const arc = 4 * swing * (1 - swing);
        foot.point.lerpVectors(foot.start, foot.goal, t);
        if (flying) {
          const ahead = phase < .5 ? .20 : -.14;
          this.toWorld(this.v, lateral, center + ahead, pose.rootY);
          foot.point.lerp(this.v, clamp01(pose.lift / .064));
        }
        // A fast switch of stride or heading can otherwise drag a swinging foot
        // behind the hip until the solver clips its length and lifts the heel.
        const forward = this.st * (foot.point.x - pose.rootX) + this.ct * (foot.point.z - pose.rootZ) - center;
        const correction = MathUtils.clamp(forward, -.40, .41) - forward;
        foot.point.x += this.st * correction;
        foot.point.z += this.ct * correction;
        foot.point.y = Math.max(foot.point.y, this.ground(pose, foot.point.x, foot.point.z)) +
          settings.clearance * Math.max(.3, blend) * arc + pose.lift;
        foot.pitch = Math.sin(swing * TAU) * (walking ? .11 : .24) * blend;
        foot.weight = 1 - .82 * arc;
        foot.planted = false;
        foot.swinging = true;
      }
    }
  }

  private jumpTargets(pose: ValleyLocomotionPose, jump: NonNullable<ValleyLocomotionPose["jump"]>, reset: boolean) {
    const touchingDown = jump.phase >= 1;
    const spread = ease(clamp01(jump.phase / .33));
    const land = ease(clamp01((jump.phase - .65) / .35));
    const center = this.soleCenter * this.scale;
    const extent = Math.sqrt(jump.moving);
    this.idleTime = 0;
    this.idleStep = this.idleSupport = -1;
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
    return foot.ankle.set((this.ct * dx - this.st * dz) / this.scale,
      (foot.point.y - pose.rootY) / this.scale + cp * depth + sp * pivot,
      (this.st * dx + this.ct * dz) / this.scale + sp * depth - cp * pivot);
  }

  private solveFoot(foot: Foot) {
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
    this.pole.copy(FORWARD).addScaledVector(this.axis, -this.axis.z).normalize();
    this.knee.copy(this.hip).addScaledVector(this.axis, along).addScaledVector(this.pole, height);
    this.aim(thigh, foot.first, this.v.subVectors(this.knee, this.hip));
    this.aim(calf, foot.last, this.v.copy(this.hip).addScaledVector(this.axis, d).sub(this.knee));
    this.setWorldRotation(ankle, this.rotation.setFromAxisAngle(SIDE, foot.pitch).multiply(ankle.orientation));
    const bend = (d * d - foot.a * foot.a - foot.b * foot.b) / (2 * foot.a * foot.b);
    foot.kneeBend = MathUtils.clamp(bend, -1, 1);
  }

  apply(pose: ValleyLocomotionPose, dt: number, reset: boolean) {
    reset ||= Boolean(pose.reset);
    this.x = pose.rootX;
    this.z = pose.rootZ;
    this.ct = Math.cos(pose.yaw);
    this.st = Math.sin(pose.yaw);
    this.scale = pose.scale;
    const target = style[pose.mode], settings = this.settings;
    const mix = reset ? 1 : -Math.expm1(-14 * dt);
    settings.stance = MathUtils.lerp(settings.stance, target.stance, mix);
    settings.stride = MathUtils.lerp(settings.stride, target.stride, mix);
    settings.clearance = MathUtils.lerp(settings.clearance, target.clearance, mix);
    settings.swing = MathUtils.lerp(settings.swing, target.swing, mix);
    settings.elbow = MathUtils.lerp(settings.elbow, target.elbow, mix);
    settings.lean = MathUtils.lerp(settings.lean, target.lean, mix);
    settings.armOffset = MathUtils.lerp(settings.armOffset, target.armOffset, mix);
    const idle = pose.mode === "idle";
    const blend = clamp01(pose.blend);
    const jump = pose.jump;
    this.jumpLead = jump?.lead ?? null;
    if (reset || !jump) this.wasAirborne = false;
    const jumping = jump && (jump.phase < 1 || this.wasAirborne);
    if (jumping) this.jumpTargets(pose, jump, reset);
    else if (idle) this.idleTargets(pose, dt, reset);
    else this.stepTargets(pose, settings, reset);
    this.wasIdle = idle && !jumping;

    const jumpMix = clamp01(jump?.blend ?? 0);
    const movingJump = jump?.moving ?? 0;
    const angle = pose.phase * TAU;
    const wave = Math.cos(angle) * blend;
    const twistWave = wave * (1 - jumpMix);
    const rollWave = Math.sin(angle) * blend * (1 - jumpMix);
    const float = jump ? ease(clamp01((jump.phase - .43) / .32)) * (1 - .35 * ease(clamp01((jump.phase - .86) / .14))) : 0;
    const brace = jump ? ease(clamp01((jump.phase - .84) / .16)) * jumpMix : 0;
    const recovery = jump?.recovery ?? 0;
    // The support leg absorbs the impact, then straightens with zero terminal velocity.
    const compression = 6.75 * recovery * (1 - recovery) ** 2;
    const lean = MathUtils.lerp(settings.lean * blend, .022 + movingJump * (.076 - .065 * float), jumpMix) + brace * .045 + compression * .045;
    this.torsoLean = lean;
    for (let i = 0; i < this.spine.length; i++) {
      const { joint, rest, pitchAxis, rollAxis, twistAxis } = this.spine[i];
      const pitch = lean * (i === 0 ? .55 : i < 4 ? .24 : -.11);
      const twist = (i === 0 ? .029 : i === 3 ? -.066 : 0) * twistWave;
      const roll = (i === 0 ? .012 : i === 3 ? -.016 : 0) * rollWave;
      joint.node.quaternion.slerp(rest, i > 3 ? .90 + .1 * jumpMix : 1)
        .multiply(this.q.setFromAxisAngle(pitchAxis, pitch))
        .multiply(this.q.setFromAxisAngle(twistAxis, twist))
        .multiply(this.q.setFromAxisAngle(rollAxis, roll));
    }
    for (const { joint, rest } of this.clavicles) joint.node.quaternion.copy(rest);
    for (const { joint, rest } of this.toes) joint.node.quaternion.copy(rest);

    const balance = jump ? this.jumpBalance(jump) : 0;
    this.pelvisForward = reset ? balance : MathUtils.lerp(this.pelvisForward, balance, -Math.expm1(-20 * dt));
    this.pelvis.node.position.addScaledVector(this.rootForward, this.pelvisForward / this.scale);
    this.pelvis.node.updateWorldMatrix(false, false);
    let bodyY = pose.lift + (this.idleStep < 0 ? 0 : .031) - brace * (.012 + .007 * movingJump) - compression * (.042 + .025 * movingJump);
    let reachY = Infinity;
    let plantedY = Infinity;
    for (const foot of this.feet) {
      foot.chain[0].node.updateWorldMatrix(false, false);
      this.hip.setFromMatrixPosition(foot.chain[0].node.matrixWorld);
      this.localSole(foot, pose);
      const dx = foot.ankle.x - this.hip.x, dz = foot.ankle.z - this.hip.z;
      const extension = foot.a + foot.b - .012;
      const vertical = Math.sqrt(Math.max(extension ** 2 * .12, extension ** 2 - dx * dx - dz * dz));
      // Release the extra pelvis correction as the other foot swings forward.
      const ceiling = (foot.ankle.y + vertical - this.hip.y) * pose.scale;
      reachY = Math.min(reachY, MathUtils.lerp(bodyY, ceiling, foot.weight));
      if (foot.planted) plantedY = Math.min(plantedY, ceiling);
    }
    bodyY = Math.max(pose.lift - .12, Math.min(bodyY, reachY));
    const previousY = this.pelvisY + (jump ? pose.lift - this.previousLift : 0);
    this.pelvisY = reset ? bodyY : MathUtils.lerp(previousY, bodyY, -Math.expm1(-22 * dt));
    this.previousLift = pose.lift;
    this.pelvisY = Math.min(this.pelvisY, Math.max(pose.lift - .125, plantedY));
    this.pelvis.node.position.addScaledVector(this.rootUp, this.pelvisY / this.scale);
    this.pelvis.node.updateWorldMatrix(false, false);
    for (let i = 1; i < this.spine.length; i++) this.spine[i].joint.node.updateWorldMatrix(false, false);
    for (const { joint } of this.clavicles) joint.node.updateWorldMatrix(false, false);

    for (let i = 0; i < 2; i++) {
      this.solveFoot(this.feet[i]);
      const arm = this.arms[i];
      const [shoulder, elbow, wrist] = arm.chain;
      // Let the arms trail on the run and counterbalance from the front during a jump.
      const sign = i * 2 - 1;
      const depth = sign * wave;
      const airborneRaise = .29 + (.12 + (i === this.jumpLead ? -.075 : .09) * (1 - .55 * float)) * movingJump
        + float * (.075 + .16 * movingJump);
      const airborneSpread = .16 + .052 * movingJump + float * (.10 + .44 * movingJump);
      const raise = MathUtils.lerp(.014 + (settings.armOffset - .014) * blend + settings.swing * depth, airborneRaise, jumpMix);
      const spread = MathUtils.lerp(.108 + .027 * blend + .018 * Math.max(0, -depth), airborneSpread, jumpMix);
      this.aim(shoulder, arm.first, this.v.set(sign * spread, -Math.cos(raise), Math.sin(raise)));
      const flexion = raise + MathUtils.lerp(settings.elbow + Math.max(0, depth) * .13, .35 - .20 * float, jumpMix);
      this.aim(elbow, arm.last, this.v.set(sign * (spread * .57 - .035), -Math.cos(flexion), Math.sin(flexion)));
      this.rotation.setFromUnitVectors(arm.last, this.v).multiply(wrist.orientation);
      this.setWorldRotation(wrist, this.rotation);
      this.armRaises[i] = raise;
      this.armSpreads[i] = Math.atan(spread);
    }
  }

  inspect() {
    return {
      feet: this.feet.map((foot) => {
        const ankle = foot.chain[2].node.matrixWorld.elements;
        const depth = foot.chain[2].authored.y - this.soleY;
        const pitch = foot.pitch;
        const forward = (ankle[14] - Math.sin(pitch) * depth + Math.cos(pitch) *
          (this.soleCenter - foot.chain[2].authored.z)) * this.scale;
        const lateral = ankle[12] * this.scale;
        const y = foot.point.y + ((ankle[13] - foot.ankle.y) * this.scale);
        return { x: this.x + this.ct * lateral + this.st * forward, y, ahead: forward - this.soleCenter * this.scale,
          z: this.z - this.st * lateral + this.ct * forward, planted: foot.planted,
          kneeBend: Math.acos(foot.kneeBend) * RAD_TO_DEG };
      }),
      arms: this.armRaises.map((raise, i) => ({ raise: raise * RAD_TO_DEG, abduction: this.armSpreads[i] * RAD_TO_DEG })),
      stepFoot: this.idleStep < 0 ? null : this.idleStep,
      jumpLead: this.jumpLead,
      pelvisOffset: this.pelvisY,
      pelvisForward: this.pelvisForward,
      torsoLean: this.torsoLean * RAD_TO_DEG,
    };
  }
}
