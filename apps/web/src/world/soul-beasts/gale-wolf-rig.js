import {
  Bone, BufferAttribute, BufferGeometry, Group, LineBasicMaterial, LineSegments,
  Matrix4, Quaternion, Skeleton, Vector3,
} from "three";
import { createGaleWolfSkin } from "./gale-wolf-skin.js";
import { GALE_WOLF_ACTIONS, createGaleWolfActionPose, sampleGaleWolfAction } from "./gale-wolf-actions.js";

// Shoulder-height units, Y up, -Z forward. A four-beat lateral-sequence walk.
// Stance moves backwards at constant speed so adding forward root displacement
// leaves each supporting paw stationary in world space.
export const GALE_WOLF_WALK = Object.freeze({ period: 1.6, stance: 0.68, stride: 0.40 });
const tau = Math.PI * 2;
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const smooth = x => { const t = clamp(x); return t * t * (3 - 2 * t); };
const fraction = x => x - Math.floor(x);
const yAxis = new Vector3(0, 1, 0);
const xAxis = new Vector3(1, 0, 0);

export function createGaleWolfRig(blueprint, scope) {
  const object = new Group();
  object.name = "soul-beast-gale-wolf";
  // The solver works in model space, independently of the caller's placement.
  // The rendered skin, debug lines and wind anchor inherit object transforms.
  const root = new Group();
  const joints = {}, rest = {}, boneIds = {};
  const bones = [];
  function bone(id, parent, position) {
    const joint = new Bone();
    joint.name = id;
    const world = new Vector3(...position);
    joint.position.copy(world);
    if (parent) joint.position.sub(rest[parent]);
    (parent ? joints[parent] : root).add(joint);
    joints[id] = joint;
    rest[id] = world;
    boneIds[id] = bones.length;
    bones.push(joint);
  }
  bone("body", null, [0, 0, 0]);
  bone("pelvis", "body", [0, 0.87, 0.52]);
  bone("lumbar-rear", "pelvis", [0, 0.90, 0.34]);
  bone("lumbar-front", "lumbar-rear", [0, 0.91, 0.15]);
  bone("thoracic-rear", "lumbar-front", [0, 0.91, -0.03]);
  bone("thoracic-front", "thoracic-rear", [0, 0.92, -0.22]);
  bone("neck-base", "thoracic-front", [0, 0.96, -0.40]);
  bone("neck-upper", "neck-base", [0, 0.96, -0.49]);
  bone("head", "neck-upper", [0, 0.952, -0.570]);
  const jaw = blueprint.parts.find(part => part.id === "jaw");
  bone("jaw", "head", jaw.pivot.map((value, axis) => value + rest.head.getComponent(axis)));
  bone("left-ear", "head", [-0.11, 1.03, -0.57]);
  bone("right-ear", "head", [0.11, 1.03, -0.57]);
  const tailPositions = [[0, 0.771, 0.630], [0.025, 0.621, 0.960],
    [0.035, 0.482, 1.252], [0.025, 0.231, 1.253]];
  const tailIds = ["tail", "tail-1", "tail-2", "tail-3"];
  tailIds.forEach((id, index) => bone(id, tailIds[index - 1] ?? "pelvis", tailPositions[index]));

  const legs = blueprint.parts.filter(part => part.path).map(part => {
    const { id, at, path } = part;
    const fore = id.endsWith("foreleg"), side = at[0] < 0 ? -1 : 1;
    const sideName = side < 0 ? "right" : "left";
    const origin = new Vector3(...at);
    const toModel = p => new Vector3(...p).add(origin);
    const shoulder = new Vector3(side * (fore ? 0.16 : 0.14), fore ? 0.84 : 0.86,
      at[2] - (fore ? 0.02 : 0));
    const elbow = toModel(path[2]), ankle = toModel(path[4]), paw = toModel(part.paw);
    let parent = "pelvis", scapula;
    if (fore) {
      scapula = `${sideName}-scapula`;
      bone(scapula, "thoracic-front", [side * 0.15, 0.94, at[2] - 0.02]);
      parent = scapula;
    }
    const elbowId = `${id}-${fore ? "elbow" : "knee"}`;
    const ankleId = `${id}-${fore ? "wrist" : "hock"}`;
    const pawId = `${id}-paw`, toeId = `${id}-toes`;
    bone(id, parent, shoulder.toArray());
    bone(elbowId, id, elbow.toArray());
    bone(ankleId, elbowId, ankle.toArray());
    bone(pawId, ankleId, paw.toArray());
    bone(toeId, pawId, paw.clone().add(new Vector3(0, -0.014, -0.055)).toArray());
    return {
      id, fore, side, scapula, elbowId, ankleId, pawId, toeId, standing: part.standing,
      phase: fore ? (side > 0 ? 0.25 : 0.75) : (side > 0 ? 0 : 0.5),
      shoulder, elbow, ankle, paw,
      upper: elbow.clone().sub(shoulder), lower: ankle.clone().sub(elbow),
      ankleOffset: ankle.clone().sub(paw),
      foot: new Vector3(), knee: new Vector3(), targetAnkle: new Vector3(),
      actualFoot: new Vector3(), contact: true, phaseNow: 0,
    };
  });
  root.updateMatrixWorld(true);
  const skeleton = new Skeleton(bones);
  const bindPositions = bones.map(joint => joint.position.clone());
  const pointCount = blueprint.parts.reduce((sum, part) => sum + part.points.length, 0);
  const binding = {
    boneIndices: new Uint8Array(pointCount * 2),
    boneWeights: new Float32Array(pointCount),
    matrices: skeleton.boneMatrices,
    rotations: new Float32Array(bones.length * 4),
  };

  const points = [];
  function append(point, offset, first, second = first, weight = 1) {
    const index = points.length;
    points.push({ ...point, p: point.p.map((x, axis) => x + offset[axis]) });
    binding.boneIndices[index * 2] = boneIds[first];
    binding.boneIndices[index * 2 + 1] = boneIds[second];
    binding.boneWeights[index] = clamp(weight);
  }
  const spine = ["neck-upper", "neck-base", "thoracic-front", "thoracic-rear",
    "lumbar-front", "lumbar-rear", "pelvis"];
  function spinePair(z) {
    let index = 0;
    while (index < spine.length - 2 && z > rest[spine[index + 1]].z) index++;
    const a = spine[index], b = spine[index + 1];
    return [a, b, 1 - smooth((z - rest[a].z) / (rest[b].z - rest[a].z))];
  }
  const zero = [0, 0, 0], headOffset = [0, 0.952, -0.570];
  for (const part of blueprint.parts) {
    const offset = part.id.includes("ear") ? headOffset : part.at ?? zero;
    const leg = legs.find(candidate => candidate.id === part.id);
    for (const point of part.points) {
      const x = point.p[0] + offset[0], y = point.p[1] + offset[1], z = point.p[2] + offset[2];
      if (point.jawWeight !== undefined) {
        append(point, offset, "jaw", "head", point.jawWeight);
      } else if (leg) {
        // The upper cap disappears into the torso. Across each bending joint,
        // overlap the two weights while keeping pads, toes and claws rigid.
        const anchor = leg.fore ? "thoracic-front" : "pelvis";
        const cap = smooth((y - 0.79) / 0.17);
        if (cap > 0) append(point, offset, anchor, leg.id, cap);
        else if (y > leg.elbow.y + 0.075) append(point, offset, leg.id);
        else if (y > leg.elbow.y - 0.075) {
          append(point, offset, leg.id, leg.elbowId, smooth((y - leg.elbow.y + 0.075) / 0.15));
        } else if (y > leg.ankle.y + 0.045) append(point, offset, leg.elbowId);
        else if (y > leg.ankle.y - 0.040) {
          append(point, offset, leg.elbowId, leg.ankleId, smooth((y - leg.ankle.y + 0.040) / 0.085));
        } else if (z < leg.paw.z - 0.035 && y < 0.075) {
          append(point, offset, leg.toeId);
        } else append(point, offset, leg.pawId);
      } else if (part.id === "body") {
        let [a, b, weight] = spinePair(z);
        // Shoulder surface shares the scapular glide with the upper leg.
        const shoulder = smooth((Math.abs(x) - 0.09) / 0.10)
          * Math.exp(-(((z + 0.20) / 0.16) ** 2)) * (1 - smooth((y - 0.90) / 0.22));
        if (shoulder > 0.03) {
          a = "thoracic-front";
          b = x < 0 ? "right-scapula" : "left-scapula";
          weight = 1 - shoulder * 0.70;
        }
        append(point, offset, a, b, weight);
      } else if (part.id === "tail") {
        // Closest segment on the curved tail, with arc-length weights.
        let distance = Infinity, segment = 0, t = 0;
        for (let k = 0; k < tailPositions.length - 1; k++) {
          const a = rest[tailIds[k]], b = rest[tailIds[k + 1]];
          const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
          const u = clamp(((x - a.x) * dx + (y - a.y) * dy + (z - a.z) * dz) / (dx * dx + dy * dy + dz * dz));
          const d = (x - a.x - u * dx) ** 2 + (y - a.y - u * dy) ** 2 + (z - a.z - u * dz) ** 2;
          if (d < distance) { distance = d; segment = k; t = u; }
        }
        append(point, offset, tailIds[segment], tailIds[segment + 1], 1 - smooth(t));
      } else if (part.id === "head") {
        append(point, offset, "head", "neck-upper", 1 - 0.45 * smooth((z + 0.50) / 0.14));
      } else append(point, offset, part.id);
    }
  }
  const skin = createGaleWolfSkin(points, binding, scope);
  object.add(skin.mesh);
  const windAnchor = new Group();
  object.add(windAnchor);
  windAnchor.matrixAutoUpdate = false;

  const lines = new Float32Array((bones.length - 2) * 6);
  const geometry = scope.own(new BufferGeometry());
  geometry.setAttribute("position", new BufferAttribute(lines, 3));
  const material = scope.own(new LineBasicMaterial({
    color: "#ffce79", transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
  }));
  const overlay = new LineSegments(geometry, material);
  overlay.frustumCulled = false;
  overlay.renderOrder = 20;
  overlay.visible = false;
  object.add(overlay);
  scope.defer(() => { skeleton.dispose(); object.removeFromParent(); });

  const parentRotation = new Quaternion(), aim = new Quaternion(), footRotation = new Quaternion();
  const start = new Vector3(), direction = new Vector3(), pole = new Vector3(), bend = new Vector3();
  const skinMatrix = new Matrix4(), rotation = new Quaternion();
  const targetDirection = new Vector3(), reachableAnkle = new Vector3();
  const actionPose = createGaleWolfActionPose();
  const actionRotation = new Quaternion(), bodyHeading = new Quaternion();
  let motion = "walk", seconds = NaN, currentMotion = "walk", cycle = 0, loop = false;
  function worldRotation(joint, desired) {
    parentRotation.setFromRotationMatrix(joint.parent.matrixWorld).invert();
    joint.quaternion.copy(parentRotation).multiply(desired);
    joint.updateWorldMatrix(false, true);
  }
  function aimSegment(joint, from, to, restDirection) {
    targetDirection.subVectors(to, from).normalize();
    direction.copy(restDirection).normalize().applyQuaternion(bodyHeading);
    aim.setFromUnitVectors(direction, targetDirection).multiply(bodyHeading);
    worldRotation(joint, aim);
  }
  function solveLeg(leg) {
    const upper = joints[leg.id];
    start.setFromMatrixPosition(upper.matrixWorld);
    leg.targetAnkle.copy(leg.ankleOffset).applyQuaternion(footRotation).add(leg.foot);
    direction.subVectors(leg.targetAnkle, start);
    const upperLength = leg.upper.length(), lowerLength = leg.lower.length();
    const distance = clamp(direction.length(), Math.abs(upperLength - lowerLength) + 0.001,
      upperLength + lowerLength - 0.001);
    direction.normalize();
    pole.set(0, 0, leg.fore ? 1 : -1);
    pole.applyQuaternion(bodyHeading);
    bend.copy(pole).addScaledVector(direction, -pole.dot(direction)).normalize();
    const along = (upperLength * upperLength + distance * distance - lowerLength * lowerLength) / (2 * distance);
    const height = Math.sqrt(Math.max(0, upperLength * upperLength - along * along));
    reachableAnkle.copy(start).addScaledVector(direction, distance);
    leg.knee.copy(start).addScaledVector(direction, along).addScaledVector(bend, height);
    aimSegment(upper, start, leg.knee, leg.upper);
    aimSegment(joints[leg.elbowId], leg.knee, reachableAnkle, leg.lower);
    worldRotation(joints[leg.ankleId], footRotation);
    worldRotation(joints[leg.pawId], footRotation);
  }
  function updateSkin() {
    root.updateMatrixWorld(true);
    skeleton.update();
    for (let index = 0; index < bones.length; index++) {
      skinMatrix.fromArray(binding.matrices, index * 16);
      rotation.setFromRotationMatrix(skinMatrix).normalize().toArray(binding.rotations, index * 4);
    }
    windAnchor.matrix.fromArray(binding.matrices, boneIds["thoracic-front"] * 16);
    windAnchor.matrixWorldNeedsUpdate = true;
    if (overlay.visible) updateOverlay();
    skin.invalidate();
  }
  function updateOverlay() {
    let cursor = 0;
    for (const joint of bones) {
      if (!joint.parent.isBone || joint.parent === joints.body) continue;
      const a = joint.matrixWorld.elements, b = joint.parent.matrixWorld.elements;
      for (let axis = 12; axis < 15; axis++) lines[cursor++] = a[axis];
      for (let axis = 12; axis < 15; axis++) lines[cursor++] = b[axis];
    }
    geometry.attributes.position.needsUpdate = true;
  }
  function pose(time, moving = true) {
    if (!Number.isFinite(time)) throw new TypeError("Expected a finite animation time");
    const nextMotion = moving ? motion : "rest";
    const action = GALE_WOLF_ACTIONS[nextMotion];
    const nextTime = nextMotion === "rest" ? 0 : action && !loop ? clamp(time, 0, action.duration) : time;
    if (currentMotion === nextMotion && seconds === nextTime) return currentMotion;
    seconds = nextTime;
    currentMotion = nextMotion;
    bodyHeading.identity();
    for (let index = 0; index < bones.length; index++) {
      bones[index].position.copy(bindPositions[index]);
      bones[index].quaternion.identity();
    }
    if (currentMotion === "walk") {
      cycle = fraction(seconds / GALE_WOLF_WALK.period);
      const phase = cycle * tau, sway = Math.sin(phase);
      joints.body.position.set(0.011 * sway, -0.018 + 0.007 * Math.cos(phase * 2), 0);
      joints.pelvis.rotation.set(0.012 * Math.sin(phase * 2 - 0.3), 0.020 * sway, 0.018 * Math.sin(phase - 0.2));
      joints["lumbar-rear"].rotation.set(0.013 * Math.sin(phase * 2 + 0.5), -0.017 * Math.sin(phase - 0.3), -0.012 * sway);
      joints["lumbar-front"].rotation.set(0.011 * Math.sin(phase * 2 + 0.9), -0.021 * Math.sin(phase - 0.7), -0.011 * Math.sin(phase - 0.5));
      joints["thoracic-rear"].rotation.set(-0.009 * Math.sin(phase * 2), -0.010 * Math.sin(phase - 1.0), -0.013 * Math.sin(phase - 0.7));
      joints["thoracic-front"].rotation.set(-0.010 * Math.sin(phase * 2 - 0.4), 0.008 * Math.sin(phase - 0.4), -0.010 * Math.sin(phase - 0.9));
      joints["neck-base"].rotation.x = 0.020 + 0.008 * Math.sin(phase * 2 - 0.7);
      joints["neck-upper"].rotation.x = -0.012;
      root.updateMatrixWorld(true);
      // Stabilize the gaze against the accumulated shoulder/waist rotation.
      aim.setFromAxisAngle(yAxis, 0.008 * Math.sin(phase - 0.5));
      worldRotation(joints.head, aim);
      joints["left-ear"].rotation.z = 0.018 * Math.sin(phase + 0.4);
      joints["right-ear"].rotation.z = -0.018 * Math.sin(phase - 0.2);
      for (const leg of legs) {
        const p = fraction(cycle - leg.phase), support = p < GALE_WOLF_WALK.stance;
        const swing = support ? 0 : (p - GALE_WOLF_WALK.stance) / (1 - GALE_WOLF_WALK.stance);
        const stride = GALE_WOLF_WALK.stride;
        // The swing's endpoint velocities match stance. Quintic easing adds
        // forward reach between the lift and the next soft, level placement.
        const reach = swing ** 3 * (10 + swing * (-15 + 6 * swing));
        const tangent = (1 - GALE_WOLF_WALK.stance) / GALE_WOLF_WALK.stance;
        const swingZ = stride * (0.5 + tangent * swing - (1 + tangent) * reach);
        leg.foot.set(leg.side * (leg.fore ? 0.105 : 0.175),
          0.040 + (leg.fore ? 0.105 : 0.092) * Math.sin(Math.PI * swing) ** 2,
          (leg.fore ? -0.26 : 0.58) + (support ? stride * (p / GALE_WOLF_WALK.stance - 0.5) : swingZ));
        leg.foot.x += leg.side * 0.020 * Math.sin(Math.PI * swing) ** 2;
        leg.contact = support;
        leg.phaseNow = p;
        const pitch = support ? 0 : 0.38 * Math.sin(Math.PI * swing) - 0.10 * Math.sin(tau * swing);
        footRotation.setFromAxisAngle(xAxis, pitch);
        if (leg.scapula) {
          joints[leg.scapula].position.z += -0.021 * Math.cos(tau * p);
          joints[leg.scapula].position.y += 0.012 * Math.sin(tau * p) + 0.010 * Math.sin(Math.PI * swing) ** 2;
        }
        // Retarget the deliberately staggered concept pose to a symmetric
        // walking stance before solving the elbow/knee and wrist/hock chains.
        joints[leg.id].position.z += (leg.fore ? -0.20 : 0.50) - leg.shoulder.z;
        root.updateMatrixWorld(true);
        solveLeg(leg);
        joints[leg.toeId].rotation.x = support ? 0 : -0.16 * Math.sin(Math.PI * swing) ** 2;
      }
      for (let index = 0; index < tailIds.length; index++) {
        joints[tailIds[index]].rotation.set(0.016 * Math.sin(phase - 0.6 - index * 0.45),
          0.040 * Math.sin(phase - 0.7 - index * 0.5), 0.015 * Math.sin(phase - index * 0.4));
      }
    } else if (action) {
      sampleGaleWolfAction(currentMotion, seconds, loop, actionPose);
      cycle = actionPose.time / action.duration;
      joints.body.position.fromArray(actionPose.root);
      joints.body.rotation.y = actionPose.yaw;
      joints.pelvis.rotation.set(...actionPose.pelvis);
      const [spinePitch, spineYaw, spineRoll] = actionPose.spine;
      for (const id of ["lumbar-rear", "lumbar-front", "thoracic-rear"]) {
        joints[id].rotation.set(spinePitch / 3, spineYaw / 3, spineRoll / 3);
      }
      joints["thoracic-front"].rotation.set(...actionPose.chest);
      // Neck follows chest momentum, while the head adds the directed bite.
      const [headPitch, headYaw, headRoll] = actionPose.head;
      joints["neck-base"].rotation.set(headPitch * 0.25, headYaw * 0.25, headRoll * 0.25);
      joints["neck-upper"].rotation.set(headPitch * 0.20, headYaw * 0.20, headRoll * 0.20);
      joints.head.rotation.set(headPitch * 0.55, headYaw * 0.55, headRoll * 0.55);
      joints.jaw.rotation.x = actionPose.jaw;
      const effort = Math.min(1, Math.abs(actionPose.jaw) * 2 + Math.abs(actionPose.chest[0]) * 3);
      joints["left-ear"].rotation.set(-0.15 * effort, 0, -0.16 * effort);
      joints["right-ear"].rotation.set(-0.15 * effort, 0, 0.16 * effort);
      bodyHeading.setFromAxisAngle(yAxis, actionPose.yaw);
      for (const leg of legs) {
        const foot = actionPose.feet[leg.id];
        leg.foot.fromArray(foot.position);
        leg.contact = foot.contact;
        leg.phaseNow = cycle;
        joints[leg.id].position.z += (leg.fore ? -0.20 : 0.50) - leg.shoulder.z;
        if (leg.scapula) {
          const lift = clamp((foot.position[1] - 0.04) * 4);
          joints[leg.scapula].position.y += 0.035 * lift - 0.012 * effort * (1 - lift);
          joints[leg.scapula].position.z -= 0.025 * lift;
        }
      }
      root.updateMatrixWorld(true);
      for (const leg of legs) {
        const foot = actionPose.feet[leg.id];
        actionRotation.setFromAxisAngle(xAxis, foot.pitch);
        footRotation.setFromAxisAngle(yAxis, foot.yaw).multiply(actionRotation);
        solveLeg(leg);
        joints[leg.toeId].rotation.x = -0.14 * clamp((foot.position[1] - 0.04) * 5);
      }
      for (let index = 0; index < tailIds.length; index++) {
        joints[tailIds[index]].rotation.set(-actionPose.pelvis[0] * 0.28,
          -actionPose.spine[1] * (0.65 + index * 0.15) - actionPose.head[1] * 0.12,
          -actionPose.chest[2] * 0.65);
      }
    } else {
      cycle = 0;
      const phase = currentMotion === "alert" ? seconds : 0;
      const breath = Math.sin(phase * 2.1);
      joints["thoracic-front"].rotation.x = 0.003 * breath;
      joints.head.rotation.set(0.012 * breath, 0.035 * Math.sin(phase * 1.1), 0);
      joints.tail.rotation.set(0.016 * Math.sin(phase * 1.3), 0.060 * Math.sin(phase * 1.4), 0);
      joints["left-ear"].rotation.z = 0.025 * Math.sin(phase * 1.6);
      joints["right-ear"].rotation.z = -0.025 * Math.sin(phase * 1.6);
      for (const leg of legs) {
        leg.contact = true;
        leg.phaseNow = 0;
        leg.foot.copy(leg.paw);
        if (!leg.standing) continue;
        // A planted forward paw keeps the concept's staggered stance on the mirrored rig.
        joints[leg.id].position.z += leg.standing.hipZ - leg.shoulder.z;
        leg.foot.z = leg.standing.pawZ;
        footRotation.identity();
        root.updateMatrixWorld(true);
        solveLeg(leg);
      }
    }
    updateSkin();
    for (const leg of legs) leg.actualFoot.setFromMatrixPosition(joints[leg.pawId].matrixWorld);
    return currentMotion;
  }
  pose(0);
  return {
    object, joints, windAnchor, count: skin.count, pose,
    draw: skin.draw,
    setMotion(value, options = {}) {
      if (!["walk", "alert", "rest"].includes(value) && !Object.hasOwn(GALE_WOLF_ACTIONS, value)) throw new RangeError(`Unknown wolf motion ${value}`);
      const nextLoop = !!options.loop;
      if (motion !== value || loop !== nextLoop) seconds = NaN;
      motion = value;
      loop = nextLoop;
    },
    setSkeletonVisible(value) {
      if (value && !overlay.visible) updateOverlay();
      overlay.visible = !!value;
    },
    inspect() {
      const distance = currentMotion === "walk" ? seconds * GALE_WOLF_WALK.stride / (GALE_WOLF_WALK.stance * GALE_WOLF_WALK.period) : 0;
      return {
        motion: currentMotion, cycle, ...GALE_WOLF_WALK, distance, bones: bones.length,
        ...(GALE_WOLF_ACTIONS[currentMotion] ? {
          clipTime: actionPose.time, duration: GALE_WOLF_ACTIONS[currentMotion].duration,
          phase: actionPose.phase, active: actionPose.active, finished: actionPose.finished,
          activeWindows: GALE_WOLF_ACTIONS[currentMotion].active.map(window => [...window]),
          rootMotion: { position: [...actionPose.root], yaw: actionPose.yaw },
        } : {}),
        feet: Object.fromEntries(legs.map(leg => [leg.id, {
          contact: leg.contact, phase: leg.phaseNow, target: leg.foot.toArray(),
          position: leg.actualFoot.toArray(), worldTrack: [leg.actualFoot.x, leg.actualFoot.y, leg.actualFoot.z - distance],
          error: leg.actualFoot.distanceTo(leg.foot),
        }])),
      };
    },
  };
}
