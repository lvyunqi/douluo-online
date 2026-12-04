import { AnimationMixer, Matrix4, Object3D, Quaternion, Vector3, type AnimationAction, type AnimationClip } from "three";
import { unit } from "../hero-motion";
import { avatarBoneCount, avatarJoints } from "./motion";
import { femaleAvatarBindPoint, femaleHeadOffsetY, femaleSoleY } from "./female-profile";
import { smooth } from "../locomotion";
import { AvatarHairSway } from "./hair-motion";
import { ValleyGaitRig, type ValleyLocomotionPose } from "./valley-locomotion";

export type { ValleyLocomotionPose } from "./valley-locomotion";

const transition = 0.18;
const wrap = (time: number, duration: number) => ((time % duration) + duration) % duration;
const locomotion = /^(Walk(?:_|$)|Jog(?:_|$)|Run$|Sprint(?:_Loop)?$)/;
const restPoint = (id: number) => new Vector3(...femaleAvatarBindPoint(id)).multiplyScalar(unit);
const one = new Vector3(1, 1, 1);
const skinMatrix = new Matrix4();
const cyclesByClip = new WeakMap<AnimationClip, number>();

export interface ValleyBindProfile {
  points: ReadonlyMap<string, Vector3>;
  soleY: number;
  soleCenter: number;
}

function rootTravel(clip: AnimationClip) {
  const cached = cyclesByClip.get(clip);
  if (cached !== undefined) return cached;
  const track = clip.tracks.find(({ name }) => name === "root.position");
  let distance = 0;
  if (track) {
    const { values } = track;
    // Only the horizontal motion contributes to the distance between steps.
    for (let i = 3; i < values.length; i += 3) {
      distance += Math.hypot(values[i] - values[i - 3], values[i + 2] - values[i - 1]);
    }
  }
  cyclesByClip.set(clip, distance);
  return distance;
}

function worldPoint(node: Object3D) {
  return new Vector3().setFromMatrixPosition(node.matrixWorld);
}

interface Joint {
  source: Object3D;
  node: Object3D;
  local: Vector3;
  authored: Vector3;
  orientation: Quaternion;
  inverseBind: Matrix4;
  outgoing: Quaternion;
  relaxed?: Quaternion;
  relaxWeight: number;
  flexion?: {
    inverseRest: Quaternion;
    axis: Vector3;
    gain: number;
    limit: number;
    jumpGain: number;
    jumpLimit: number;
  };
}

// Limb relaxation and sagittal posture are separate operations. Limit angles
// are degrees in the adapted bind frame, with more range for takeoff/landing.
const idleWeight: Readonly<Record<string,number>> = {
  clavicle_l:.56, clavicle_r:.52, upperarm_l:.46, upperarm_r:.50,
  lowerarm_l:.30, lowerarm_r:.34, thigh_l:.60, thigh_r:.55,
  calf_l:.54, calf_r:.48, foot_l:.40, foot_r:.40,
};
const flexionProfiles: Readonly<Record<string, { gain: number; limit: number; jumpGain: number; jumpLimit: number }>> = {
  pelvis:   { gain: .40, limit: 7,   jumpGain: .85, jumpLimit: 24 },
  spine_01: { gain: .24, limit: 4,   jumpGain: .70, jumpLimit: 18 },
  spine_02: { gain: .22, limit: 3.5, jumpGain: .65, jumpLimit: 12 },
  spine_03: { gain: .22, limit: 3,   jumpGain: .60, jumpLimit: 10 },
  neck_01:  { gain: .25, limit: 3,   jumpGain: .40, jumpLimit: 8 },
  Head:     { gain: .35, limit: 7,   jumpGain: .50, jumpLimit: 10 },
};

/** Retargets the source hierarchy and local clip axes to the female bind dimensions. */
export class ValleyAvatarRig {
  private readonly source: Object3D;
  private readonly mixer: AnimationMixer;
  private readonly joints = new Map<string, Joint>();
  private readonly palette: Joint[] = [];
  private readonly actions = new Map<string, AnimationClip>();
  private readonly p = new Vector3();
  private readonly q = new Quaternion();
  private readonly flexionDelta = new Quaternion();
  private readonly correction = new Matrix4();
  private readonly outgoingHip = new Vector3();
  private readonly hairSway = new AvatarHairSway(femaleHeadOffsetY);
  private readonly footLayer: ValleyGaitRig;
  private readonly hips: Joint;
  private readonly root: Joint;
  private readonly scale: number;
  private playing?: AnimationAction;
  private fadeTime = transition;
  private fadeDuration = transition;
  private authoredGait = false;
  private outgoingAuthoredGait = false;
  private height = 0;
  private outgoingHeight = 0;
  private heading = 0;
  private procedural = false;
  private readonly leftSole: number;
  private readonly rightSole: number;
  private readonly soleY: number;

  constructor(scene: Object3D, clips: readonly AnimationClip[], readonly matrices = new Float32Array(avatarBoneCount * 16),
    private readonly bindProfile?: ValleyBindProfile) {
    this.source = scene.clone(true);
    this.mixer = new AnimationMixer(this.source);
    for (const clip of clips) this.actions.set(clip.name, clip);
    const rest = this.actions.get("TPose");
    const root = this.source.getObjectByName("root");
    if (!rest || !root) throw new Error("Painted Valley is missing its reference pose or rig root");
    const tPose = this.mixer.clipAction(rest).play();
    this.mixer.update(0);
    this.source.updateMatrixWorld(true);
    root.traverse(source => {
      const node = new Object3D();
      node.name = source.name;
      this.joints.get(source.parent?.name ?? "")?.node.add(node);
      this.joints.set(source.name, {
        source, node, local: source.position.clone(), authored: worldPoint(source),
        orientation: source.getWorldQuaternion(new Quaternion()), inverseBind: new Matrix4(), outgoing: new Quaternion(),
        relaxWeight: idleWeight[source.name] ?? 0,
      });
    });
    this.root = this.joint("root");
    this.hips = this.joint("pelvis");
    const sourceLeg = this.joint("thigh_l").authored.distanceTo(this.joint("foot_l").authored);
    const { pelvis, chest, head, neck, arms, legs, hair, hem, extra } = avatarJoints;
    this.leftSole = legs[0][2];
    this.rightSole = legs[1][2];
    this.soleY = bindProfile?.soleY ?? femaleSoleY * unit;
    const pointFor = (id: number, name: string) => bindProfile?.points.get(name) ?? restPoint(id);
    this.scale = pointFor(legs[0][0], "thigh_r").distanceTo(pointFor(this.leftSole, "foot_r")) / sourceLeg;
    for (const joint of this.joints.values()) joint.authored.multiplyScalar(this.scale);
    const bind = (id: number, name: string, point = pointFor(id, name)) => {
      const joint = this.joint(name);
      joint.authored.copy(point);
      this.palette[id] = joint;
      return joint;
    };
    bind(pelvis, "pelvis");
    bind(chest, "spine_03");
    bind(neck, "neck_01");
    bind(head, "Head");
    for (const [i, name] of ["spine_01", "spine_02"].entries()) {
      bind(extra.spine[i], name);
    }
    // The original Douluo template labels sides as viewed from the front.
    for (const [i, side] of ["r", "l"].entries()) {
      const [shoulder, elbow, hand] = arms[i];
      const upper = this.joint(`upperarm_${side}`);
      const lower = this.joint(`lowerarm_${side}`);
      const sourceArm = lower.authored.clone().sub(upper.authored).normalize();
      const down = pointFor(elbow, lower.source.name).clone().sub(pointFor(shoulder, upper.source.name)).normalize();
      const lowerArm = new Quaternion().setFromUnitVectors(sourceArm, down);
      bind(26 + i, `clavicle_${side}`);
      bind(shoulder, upper.source.name).orientation.premultiply(lowerArm);
      bind(elbow, lower.source.name).orientation.premultiply(lowerArm);
      const palm = this.joint(`hand_${side}`);
      const wrist = pointFor(hand, palm.source.name);
      const original = palm.authored.clone();
      bind(hand, palm.source.name, wrist).orientation.premultiply(lowerArm);
      palm.source.traverse(node => {
        if (node === palm.source) return;
        const finger = this.joint(node.name);
        finger.authored.sub(original).multiplyScalar(0.56).applyQuaternion(lowerArm).add(wrist);
        finger.orientation.premultiply(lowerArm);
      });
      this.palette[extra.forearms[i]] = lower;
      const [thigh, shin, ankle] = legs[i];
      bind(thigh, `thigh_${side}`);
      bind(shin, `calf_${side}`);
      bind(ankle, `foot_${side}`);
      const toeName = `ball_${side}`;
      const toe = bind(extra.toes[i], toeName, bindProfile?.points.get(toeName)
        ?? restPoint(ankle).add(new Vector3(0, -3.8 * unit, 3 * unit)));
      this.joint(`ball_leaf_${side}`).authored.copy(toe.authored).z += 1.8 * unit;
    }
    for (const chain of hair) for (const id of chain) this.palette[id] = this.joint("Head");
    for (const chain of hem) for (const id of chain) this.palette[id] = this.hips;
    for (const id of [...extra.fringe, extra.tail]) this.palette[id] = this.joint("Head");
    for (const id of extra.hems) this.palette[id] = this.hips;
    if (bindProfile) for (const [name, point] of bindProfile.points) this.joint(name).authored.copy(point);
    for (let i = 0; i < avatarBoneCount; i++) {
      if (!this.palette[i]) throw new Error(`Missing avatar skin matrix: ${i}`);
    }
    for (const joint of this.joints.values()) {
      joint.inverseBind.compose(joint.authored, joint.orientation, one).invert();
      const parent = this.joints.get(joint.source.parent?.name ?? "");
      if (parent) joint.node.position.copy(joint.authored).sub(parent.authored)
        .applyQuaternion(this.q.copy(parent.orientation).invert());
      else joint.node.position.copy(joint.authored);
      if (joint.relaxWeight && parent) joint.relaxed=parent.orientation.clone().invert().multiply(joint.orientation);
      const profile = flexionProfiles[joint.source.name];
      if (profile && parent) {
        joint.flexion = {
          ...profile,
          inverseRest: joint.orientation.clone().invert().multiply(parent.orientation),
          axis: new Vector3(1, 0, 0).applyQuaternion(joint.orientation.clone().invert()),
          limit: profile.limit * Math.PI / 180,
          jumpLimit: profile.jumpLimit * Math.PI / 180,
        };
      }
    }
    const sideJoints = (name: string) => [this.joint(`${name}_r`), this.joint(`${name}_l`)] as const;
    const leg = (side: string) => [this.joint(`thigh_${side}`), this.joint(`calf_${side}`), this.joint(`foot_${side}`)] as const;
    const arm = (side: string) => [this.joint(`upperarm_${side}`), this.joint(`lowerarm_${side}`), this.joint(`hand_${side}`)] as const;
    this.footLayer = new ValleyGaitRig(this.root, this.hips,
      ["spine_01", "spine_02", "spine_03", "neck_01", "Head"].map(name => this.joint(name)),
      sideJoints("clavicle"), [leg("r"), leg("l")], [arm("r"), arm("l")], sideJoints("ball"), this.soleY, bindProfile?.soleCenter ?? 1.75 * unit);
    tPose.stop();
  }

  private joint(name: string) {
    const joint = this.joints.get(name);
    if (!joint) throw new Error(`Painted Valley joint not found: ${name}`);
    return joint;
  }

  get readyClips() { return this.actions.size; }
  get boneCount() { return this.joints.size; }
  get clip() { return this.playing?.getClip().name ?? "Idle"; }
  get time() { return this.playing?.time ?? 0; }
  get duration() { return this.playing?.getClip().duration ?? 0; }
  get cycleDistance() { return this.playing && locomotion.test(this.clip) ? rootTravel(this.playing.getClip()) * this.scale : 0; }

  sample(clip: string | AnimationClip, seconds: number, dt: number, speed: number, heading: number, loop: boolean, reset: boolean, wind: number,
    distance?: number, pose?: ValleyLocomotionPose, authoredPhase?: number) {
    reset ||= Boolean(pose) !== this.procedural || Boolean(pose?.reset);
    this.procedural = Boolean(pose);
    const previous = this.playing;
    const imported = typeof clip !== "string";
    const next = imported ? clip : this.actions.get(clip);
    if (!next) throw new Error(`Painted Valley clip not found: ${clip}`);
    const name = next.name;
    const cycle = distance !== undefined && locomotion.test(name) ? rootTravel(next) * this.scale : 0;
    const changed = previous?.getClip() !== next || reset;
    if (changed) {
      this.outgoingAuthoredGait = this.authoredGait;
      this.authoredGait = imported && pose !== undefined;
      const jumpCut = (this.authoredGait || this.outgoingAuthoredGait)
        && (name.startsWith("Jump_") || previous?.getClip().name.startsWith("Jump_"));
      this.fadeDuration = jumpCut ? .085 : transition;
      this.fadeTime = previous && !reset ? 0 : this.fadeDuration;
      if (this.fadeTime === 0) {
        for (const { node, outgoing } of this.joints.values()) outgoing.copy(node.quaternion);
        this.outgoingHip.copy(this.hips.node.position);
        this.outgoingHeight = this.height;
        this.hairSway.beginTransition();
      }
      const previousClip = previous?.getClip();
      const phase = previous && previousClip ? previous.time / previousClip.duration : 0;
      previous?.stop();
      this.playing = this.mixer.clipAction(next).reset().play();
      this.playing.time = reset || !previous
        ? cycle > 0 ? 0 : loop ? wrap(seconds * speed, next.duration) : Math.min(seconds * speed, next.duration)
        : locomotion.test(name) && locomotion.test(previousClip!.name) ? phase * next.duration : 0;
    }
    const playing = this.playing!;
    const advance = cycle > 0 && distance !== undefined ? distance / cycle * next.duration : dt * speed;
    const airborne = pose?.jump && pose.jump.phase < 1;
    const phase = authoredPhase ?? (pose && pose.mode !== "idle" ? pose.phase : undefined);
    const time = phase === undefined ? playing.time + (airborne ? 0 : advance) : phase * next.duration;
    playing.time = loop ? wrap(time, next.duration) : Math.min(time, next.duration);
    this.mixer.update(0);
    this.fadeTime = Math.min(this.fadeDuration, this.fadeTime + dt);
    const fade = smooth(0, this.fadeDuration, this.fadeTime);

    const relaxedIdle = name === "Idle" || name === "AM_Idle";
    const jumping = name.startsWith("Jump_");
    for (const { source, node, outgoing, relaxed, relaxWeight, flexion } of this.joints.values()) {
      node.quaternion.copy(source.quaternion);
      if (relaxedIdle && relaxed) node.quaternion.slerp(relaxed,relaxWeight);
      if (flexion && !imported) {
        const delta = this.flexionDelta.copy(flexion.inverseRest).multiply(node.quaternion);
        // q = swing * twist. Shorten only bind-relative sagittal twist, so
        // turning and lateral balance retain their authored rotations.
        const projection = delta.x * flexion.axis.x + delta.y * flexion.axis.y + delta.z * flexion.axis.z;
        const hemisphere = delta.w < 0 ? -1 : 1;
        const angle = Math.hypot(projection, delta.w) > 1e-8
          ? 2 * Math.atan2(projection * hemisphere, delta.w * hemisphere) : 0;
        const gain = jumping ? flexion.jumpGain : flexion.gain;
        const limit = jumping ? flexion.jumpLimit : flexion.limit;
        const target = limit * Math.tanh(angle * gain / limit);
        node.quaternion.multiply(this.q.setFromAxisAngle(flexion.axis, target - angle));
      }
      if (fade < 1) node.quaternion.slerp(outgoing, 1 - fade);
    }
    this.hips.node.position.copy(this.hips.authored).sub(this.root.authored)
      .applyQuaternion(this.q.copy(this.root.orientation).invert());
    const angle = Math.atan2(Math.sin(heading - this.heading), Math.cos(heading - this.heading));
    this.heading = reset || !previous ? heading : this.heading + angle * -Math.expm1(-14 * dt);
    if (pose) {
      this.root.node.position.set(0, -this.soleY, 0);
      this.root.node.quaternion.copy(this.root.orientation);
      this.root.node.updateWorldMatrix(false, false);
      const authoredWeight = this.authoredGait ? (this.outgoingAuthoredGait ? 1 : fade)
        : this.outgoingAuthoredGait ? 1 - fade : 0;
      const authoredHeight = this.authoredGait
        ? this.p.copy(this.hips.source.position).sub(this.hips.local).applyQuaternion(this.root.orientation).y * this.scale * pose.scale
        : 0;
      // On the wider MB-Lab bind stance, keep the procedural arm target in
      // the blend when the jump clip spreads both arms at takeoff.
      const poseWeight = this.bindProfile && pose.jump ? authoredWeight * .45 : authoredWeight;
      this.footLayer.apply(pose, dt, reset, poseWeight, authoredHeight);
      this.root.node.updateMatrixWorld(true);
      this.height = 0;
    } else {
      // On the stand the original clips keep their local hip motion.
      this.hips.node.position.addScaledVector(this.p.copy(this.hips.source.position).sub(this.hips.local), this.scale);
      if (fade < 1) this.hips.node.position.lerp(this.outgoingHip, 1 - fade);
      this.root.node.position.set(0, this.root.source.position.y * this.scale, 0);
      this.root.node.updateMatrixWorld(true);
      let sole = Infinity;
      for (const id of [this.leftSole, this.rightSole]) {
        const foot = this.palette[id];
        skinMatrix.multiplyMatrices(foot.node.matrixWorld, foot.inverseBind);
        const [x, , z] = femaleAvatarBindPoint(id);
        sole = Math.min(sole, this.p.set(x * unit, femaleSoleY * unit, (z - 2) * unit).applyMatrix4(skinMatrix).y,
          this.p.set(x * unit, femaleSoleY * unit, (z + 5.6) * unit).applyMatrix4(skinMatrix).y);
      }
      const floor = -Math.min(sole, femaleSoleY * unit + 0.52);
      this.height = floor + (this.outgoingHeight - floor) * (1 - fade);
    }
    const correction = this.correction.makeTranslation(0, this.height, 0);
    for (let i = 0; i < this.palette.length; i++) {
      const joint = this.palette[i];
      if (pose) skinMatrix.multiplyMatrices(joint.node.matrixWorld, joint.inverseBind);
      else skinMatrix.multiplyMatrices(correction, joint.node.matrixWorld).multiply(joint.inverseBind);
      skinMatrix.toArray(this.matrices, i * 16);
    }
    const fast = name === "Run" || name === "Sprint" || name === "Sprint_Loop";
    const activity = pose?.flight?.drive ?? (pose ? Math.min(1, pose.speed / 5) : fast ? 1 : locomotion.test(name) ? 0.48 : 0);
    this.hairSway.sample(this.matrices, seconds, wind, 2 * Math.PI * playing.time / next.duration, activity, fade);
  }

  get yaw() { return this.heading; }
  get floorCorrection() { return this.height; }
  locomotionState() { return this.procedural ? this.footLayer.inspect() : undefined; }

  jointSkinMatrix(name: string, out: Matrix4) {
    const joint = this.joints.get(name);
    return joint && out.multiplyMatrices(joint.node.matrixWorld, joint.inverseBind);
  }

  writeBoneSegments(out: Float32Array) {
    let at = 0;
    for (const { node } of this.joints.values()) {
      if (!node.parent) continue;
      for (const matrix of [node.parent.matrixWorld, node.matrixWorld]) {
        const m = matrix.elements;
        out[at++] = m[12];
        out[at++] = m[13] + this.height;
        out[at++] = m[14];
      }
    }
  }

  dispose() {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.source);
  }
}
