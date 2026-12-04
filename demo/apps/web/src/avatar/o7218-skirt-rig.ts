import {
  Bone, Group, MathUtils, Matrix4, Quaternion, Skeleton, Vector3, type SkinnedMesh,
} from "three";
import { createUniformDrape, uniformLiningDown, uniformLiningPoint } from "./o7218-skirt";

const sectors = 16;
const links = 5;
const maxSwing = Math.PI * 0.38;
const fullCircle = Math.PI * 2;

export function createUniformSkirtRig(body: SkinnedMesh, pelvisJoint: number, legJoints: number[]) {
  const root = new Group();
  root.name = "O7218 衣摆骨架";
  root.matrixAutoUpdate = false;
  const baseIndex = body.skeleton.bones.length;
  const bones: Bone[] = [];
  const pelvisPose = new Matrix4();
  const legPoses = legJoints.map(() => new Matrix4());
  const inverseBind = body.skeleton.boneInverses[pelvisJoint];
  const drape = createUniformDrape(inverseBind.clone().invert(), pelvisPose, legPoses);
  const chains = Array.from({ length: sectors }, (_, sector) => {
    const angle = sector * fullCircle / sectors;
    const points = Array.from({ length: links + 1 }, (_, row) => uniformLiningPoint(new Vector3(), angle, row / links));
    let parent: Group | Bone = root;
    const joints = points.map((point, row) => {
      const bone = new Bone();
      bone.name = `O7218_skirt_${sector}_${row}`;
      bone.position.copy(point);
      if (row > 0) bone.position.sub(points[row - 1]);
      parent.add(bone);
      parent = bone;
      bones.push(bone);
      const direction = row < links ? points[row + 1].clone().sub(point) : new Vector3();
      const length = direction.length();
      return { bone, direction: direction.normalize(), length, target: new Vector3() };
    });
    return { angle, joints, origin: points[0] };
  });
  root.updateMatrixWorld(true);
  // Attached meshes update bindMatrixInverse with the current world matrix.
  // The added bones need inverses from the original bind pose.
  const inverseBodyBind = body.bindMatrix.clone().invert();
  const skeleton = new Skeleton([...body.skeleton.bones, ...bones], [
    ...body.skeleton.boneInverses,
    ...bones.map(bone => bone.matrixWorld.clone().invert().multiply(inverseBodyBind)),
  ]);
  const inverseBody = new Matrix4();

  let animated = false;
  const pelvisRotation = new Quaternion(), parentRotation = new Quaternion(), orientation = new Quaternion();
  const swing = new Quaternion(), identity = new Quaternion();
  const anchor = new Vector3(), restDirection = new Vector3(), desiredDirection = new Vector3();
  const lining = new Vector3(), outward = new Vector3(), span = new Vector3(), probe = new Vector3();
  const boneIndex = (sector: number, row: number) => row === 0
    ? pelvisJoint : baseIndex + (sector % sectors) * (links + 1) + row;
  return {
    root, skeleton, count: bones.length,
    bindVertex(x: number, y: number, z: number, indices: Uint16Array, weights: Float32Array, offset: number) {
      const down = uniformLiningDown(y);
      if (!down) return;
      uniformLiningPoint(lining, Math.PI / 4, down);
      const angle = Math.atan2(z / lining.z, x / lining.x);
      const column = MathUtils.euclideanModulo(angle / fullCircle * sectors, sectors);
      const row = down * links;
      const c0 = Math.floor(column), r0 = Math.min(Math.floor(row), links - 1);
      const u = column - c0, v = row - r0;
      indices.set([boneIndex(c0, r0), boneIndex(c0 + 1, r0), boneIndex(c0, r0 + 1), boneIndex(c0 + 1, r0 + 1)], offset);
      weights.set([(1 - u) * (1 - v), u * (1 - v), (1 - u) * v, u * v], offset);
    },
    setAnimated(next: boolean) {
      if (animated === next) return;
      animated = next;
      drape.reset();
      if (next) return;
      root.matrix.identity();
      root.matrixWorldNeedsUpdate = true;
      for (const bone of bones) bone.quaternion.identity();
    },
    sample(dt: number, reset: boolean, heading: number) {
      inverseBody.copy(body.matrixWorld).invert();
      pelvisPose.multiplyMatrices(inverseBody, body.skeleton.bones[pelvisJoint].matrixWorld);
      legJoints.forEach((joint, index) => legPoses[index].multiplyMatrices(inverseBody, body.skeleton.bones[joint].matrixWorld));
      drape.update(dt, reset, heading, 0);
      root.matrix.multiplyMatrices(pelvisPose, inverseBind);
      root.matrixWorldNeedsUpdate = true;
      pelvisRotation.setFromRotationMatrix(root.matrix).normalize();

      for (const { angle, joints } of chains) {
        for (let row = 1; row <= links; row++) drape.targetForJoint(angle, row / links, joints[row].target);
      }
      chains.forEach(({ joints, origin }, sector) => {
        const previous = chains[(sector + sectors - 1) % sectors].joints;
        const next = chains[(sector + 1) % sectors].joints;
        anchor.copy(origin).applyMatrix4(root.matrix);
        parentRotation.copy(pelvisRotation);
        outward.copy(origin).setY(0).normalize().applyQuaternion(pelvisRotation);
        for (let row = 0; row < links; row++) {
          const { bone, direction, length } = joints[row];
          const end = row + 1;
          desiredDirection.copy(joints[end].target).multiplyScalar(.7)
            .addScaledVector(previous[end].target, .15)
            .addScaledVector(next[end].target, .15)
            .sub(anchor).normalize();
          restDirection.copy(direction).applyQuaternion(pelvisRotation);
          // Check the actual arc, including the span between joints. Lift the
          // segment around the knee using rotations and preserve its length.
          for (let pass = 0; ; pass++) {
            swing.setFromUnitVectors(restDirection, desiredDirection);
            swing.rotateTowards(identity, Math.max(0, swing.angleTo(identity) - maxSwing));
            span.copy(restDirection).applyQuaternion(swing);
            if (row < 2 || pass >= 3) break;
            probe.copy(anchor).addScaledVector(span, length).addScaledVector(outward, -.028);
            const endPush = drape.clearanceForJoint(probe, outward);
            probe.addScaledVector(span, -.45 * length);
            const midPush = drape.clearanceForJoint(probe, outward);
            const push = Math.max(endPush, midPush * 1.5);
            if (push < .001) break;
            desiredDirection.copy(span).addScaledVector(outward, Math.min(push / length, .7)).normalize();
          }
          orientation.copy(pelvisRotation).premultiply(swing);
          bone.quaternion.copy(parentRotation.invert().multiply(orientation));
          anchor.addScaledVector(span, length);
          parentRotation.copy(orientation);
        }
      });
    },
    dispose() { drape.dispose(); },
  };
}
