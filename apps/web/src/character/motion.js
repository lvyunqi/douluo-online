import { MathUtils, Matrix4, Quaternion, Vector3 } from "three";
import { ValleyAvatarRig } from "../../../../demo/apps/web/src/avatar/valley-rig";
import { createCharacterGroundMotion } from "./ground-motion.js";

const rigUnits = new Matrix4().makeScale(10, 10, 10);
const modelUnits = rigUnits.clone().invert();

function driverJoint(name) {
  if (name === "head") return "Head";
  if (name === "neck") return "neck_01";
  if (name.startsWith("spine")) return name.replace("spine", "spine_");
  if (name === "pelvis") return name;
  const side = name.slice(-1).toLowerCase();
  const joint = name.slice(0, -2);
  if (["clavicle", "upperarm", "lowerarm", "hand", "thigh", "calf", "foot", "toes"].includes(joint))
    return `${joint === "toes" ? "ball" : joint}_${side}`;
  const finger = /^(index|middle|ring|pinky|thumb)0([123])$/.exec(joint);
  return finger ? `${finger[1]}_0${finger[2]}_${side}` : undefined;
}

export function createCharacterMotion(model, bones, clips, flightAsset, floor, scale, scope) {
  const ground = createCharacterGroundMotion(model, clips, scope);

  const bound = new Map();
  const points = new Map();
  for (const bone of bones) {
    const name = driverJoint(bone.name);
    if (!name) continue;
    points.set(name, bone.getWorldPosition(new Vector3()).multiplyScalar(10));
    bound.set(bone, { name, rest: bone.matrixWorld.clone(), world: new Matrix4(), parentOffset: new Matrix4() });
  }
  for (const [bone, joint] of bound) {
    let parent = bone.parent;
    while (parent && !bound.has(parent)) parent = parent.parent;
    joint.parent = bound.get(parent);
    joint.parentOffset.copy(bone.parent.matrixWorld).invert();
    if (parent) joint.parentOffset.multiply(parent.matrixWorld);
  }
  const air = scope.own(new ValleyAvatarRig(flightAsset.scene, flightAsset.animations, undefined, {
    points, soleY: floor * 10, soleCenter: 1.05,
  }));
  const armJoints = new Map([...bones].map(bone => [bone.name, bone]));
  // The imported idle pose lets both hands fall behind the long skirt.
  const idleArmCorrections = [
    ["upperarm_L", new Vector3(1, 0, 0), 0.03], ["upperarm_R", new Vector3(1, 0, 0), 0.03],
    ["lowerarm_L", new Vector3(1, 0, 0), 0.38], ["lowerarm_R", new Vector3(1, 0, 0), 0.28],
  ];
  const driverPose = {};
  const skin = new Matrix4(), local = new Matrix4(), parentInverse = new Matrix4();
  const position = new Vector3(), rotation = new Quaternion(), stretch = new Vector3();
  const idleArmOffset = new Quaternion();
  let clip = "idle", clipTime = 0, airborne = false;

  return {
    turnInPlace: ground.turnInPlace,
    sample({ seconds, dt, reset, flying, locomotionPose: pose }) {
      const airWeight = flying ? 1 : MathUtils.clamp(pose?.jump?.blend ?? 0, 0, 1);
      ({ clip, clipTime } = ground.sample({ seconds, dt, pose, reset: reset || pose?.reset, airborne: flying || !!pose?.jump }));
      if (airborne && !airWeight) {
        for (const bone of bound.keys()) bone.matrixAutoUpdate = true;
      }
      airborne = airWeight > 0;
      if (airborne) {
        Object.assign(driverPose, pose, { scale: scale / 10 });
        air.sample("Idle", seconds, dt, 1, pose.yaw, true, reset, 0, undefined, driverPose);
        for (const [bone, joint] of bound) {
          if (!air.jointSkinMatrix(joint.name, skin)) continue;
          joint.world.multiplyMatrices(modelUnits, skin).multiply(rigUnits).multiply(joint.rest);
          local.copy(joint.parentOffset);
          if (joint.parent) local.multiply(parentInverse.copy(joint.parent.world).invert());
          local.multiply(joint.world).decompose(position, rotation, stretch);
          position.lerp(bone.position, 1 - airWeight);
          rotation.slerp(bone.quaternion, 1 - airWeight);
          bone.matrixAutoUpdate = false;
          bone.matrix.compose(position, rotation, bone.scale);
          bone.matrixWorldNeedsUpdate = true;
        }
        if (airWeight > .5) { clip = air.clip; clipTime = air.time; }
        return;
      }
      const idleWeight = 1 - MathUtils.smoothstep(pose?.blend ?? 0, 0, 0.2);
      if (idleWeight > 0) {
        for (const [name, axis, angle] of idleArmCorrections) {
          const bone = armJoints.get(name);
          if (!bone) continue;
          idleArmOffset.setFromAxisAngle(axis, angle * idleWeight);
          bone.quaternion.premultiply(idleArmOffset).normalize();
        }
      }
    },
    inspect: () => ({ clip, clipTime, motionSet: airborne ? "valley" : "motion-room", motionStatus: "就绪",
      footPlacement: airborne ? air.locomotionState() : undefined }),
  };
}
