import { Matrix4, Quaternion, Vector3 } from "three";
import { boneCount, boneSegmentCount, heroBindPoint, heroJoints as rig, unit, type HeroMotion } from "../hero-motion";

const extra = {
  forearms: [boneCount, boneCount + 1],
  toes: [boneCount + 2, boneCount + 3],
  fringe: [boneCount + 4, boneCount + 5],
  tail: boneCount + 6,
  hems: [boneCount + 7, boneCount + 8],
  spine: [boneCount + 9, boneCount + 10],
} as const;
export const avatarJoints = { ...rig, extra };
export const avatarBoneCount = boneCount + 11;
export const avatarBoneSegmentCount = boneSegmentCount + 11;

export function avatarBindPoint(id: number): readonly [number, number, number] {
  const index = extra.spine.indexOf(id as typeof extra.spine[number]);
  if (index < 0) return heroBindPoint(id);
  const hip = heroBindPoint(rig.pelvis), fraction = (index + 1) / 3;
  return [hip[0], hip[1] + (73 - hip[1]) * fraction, hip[2]];
}

function offset(joint: number, dx: number, dy: number, dz: number) {
  const [x, y, z] = heroBindPoint(joint);
  return new Vector3(x + dx, y + dy, z + dz).multiplyScalar(unit);
}
const parents = [rig.arms[0][1], rig.arms[1][1], rig.legs[0][2], rig.legs[1][2], rig.hair[0][1], rig.hair[1][1], rig.hair[2][1], rig.hem[0][1], rig.hem[1][1]];
const anchors = [
  offset(parents[0], -1.7, -8, 0.5), offset(parents[1], 1.5, -8, 0.5),
  offset(parents[2], 0, -3.8, 3.0), offset(parents[3], 0, -3.8, 3.0),
  offset(parents[4], 5.4, 29, 13), offset(parents[5], -4.6, 29, 13),
  offset(parents[6], 9.1, 21, -4.3), offset(parents[7], 1, -1.5, 2.4), offset(parents[8], -1, -1.5, 2.4),
];
const parentAnchors = parents.map((joint) => offset(joint, 0, 0, 0));

/** Extra local detail joints sit on the game's pose and do not alter its gameplay rig. */
export class AvatarMotion {
  readonly matrices = new Float32Array(avatarBoneCount * 16);
  private readonly base = new Matrix4();
  private readonly rotation = new Matrix4();
  private readonly point = new Vector3();
  private readonly angles = new Float32Array(anchors.length);
  private readonly hipRotation = new Quaternion();
  private readonly chestRotation = new Quaternion();
  private readonly spineRotation = new Quaternion();
  private readonly hipTranslation = new Vector3();
  private readonly chestTranslation = new Vector3();
  private readonly scale = new Vector3(1, 1, 1);

  constructor(readonly source: HeroMotion) {}

  update() {
    const motion = this.source;
    const angles = this.angles;
    const stride = Math.sin(motion.phase);
    angles[0] = stride * motion.gait * 0.10;
    angles[1] = -angles[0];
    angles[2] = motion.contacts & 1 ? 0 : Math.max(0, stride) * motion.gait * 0.11;
    angles[3] = motion.contacts & 2 ? 0 : Math.max(0, -stride) * motion.gait * 0.11;
    angles[4] = motion.hairTip * 0.31;
    angles[5] = motion.hairTip * 0.26;
    angles[6] = motion.hairTip * 0.43;
    angles[7] = motion.skirtHem * 0.35 + stride * motion.gait * 0.045;
    angles[8] = motion.skirtHem * 0.35 - stride * motion.gait * 0.045;
    this.matrices.set(motion.matrices);
    for (let i = 0; i < anchors.length; i++) {
      const anchor = anchors[i];
      if (i < 2) this.rotation.makeRotationY(angles[i]);
      else if (i < 4) this.rotation.makeRotationX(angles[i]);
      else this.rotation.makeRotationZ(angles[i]);
      this.point.copy(anchor).applyMatrix4(this.rotation);
      this.rotation.setPosition(this.point.sub(anchor).negate());
      this.base.fromArray(motion.matrices, parents[i] * 16).multiply(this.rotation).toArray(this.matrices, (boneCount + i) * 16);
    }
    this.base.fromArray(motion.matrices, rig.pelvis * 16);
    this.hipRotation.setFromRotationMatrix(this.base);
    this.hipTranslation.setFromMatrixPosition(this.base);
    this.base.fromArray(motion.matrices, rig.chest * 16);
    this.chestRotation.setFromRotationMatrix(this.base);
    this.chestTranslation.setFromMatrixPosition(this.base);
    for (const [index, id] of extra.spine.entries()) {
      const fraction = (index + 1) / 3;
      this.spineRotation.slerpQuaternions(this.hipRotation, this.chestRotation, fraction);
      this.point.lerpVectors(this.hipTranslation, this.chestTranslation, fraction);
      this.base.compose(this.point, this.spineRotation, this.scale).toArray(this.matrices, id * 16);
    }
  }

  writeBoneSegments(out: Float32Array) {
    this.source.writeBoneSegments(out);
    let at = boneSegmentCount * 6;
    for (let i = 0; i < anchors.length; i++) {
      this.point.copy(parentAnchors[i]).applyMatrix4(this.base.fromArray(this.matrices, parents[i] * 16)).toArray(out, at);
      this.point.copy(anchors[i]).applyMatrix4(this.base.fromArray(this.matrices, (boneCount + i) * 16)).toArray(out, at + 3);
      at += 6;
    }
    let parent: number = rig.pelvis;
    for (const id of extra.spine) {
      this.point.set(...avatarBindPoint(parent)).multiplyScalar(unit)
        .applyMatrix4(this.base.fromArray(this.matrices, parent * 16)).toArray(out, at);
      this.point.set(...avatarBindPoint(id)).multiplyScalar(unit)
        .applyMatrix4(this.base.fromArray(this.matrices, id * 16)).toArray(out, at + 3);
      parent = id;
      at += 6;
    }
  }
}
