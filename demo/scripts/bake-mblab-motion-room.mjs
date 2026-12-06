// Run from demo: node scripts/bake-mblab-motion-room.mjs
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { AnimationMixer, LoopOnce, Object3D, Quaternion, Vector3 } from "three";
import { FBXLoader } from "three/addons/loaders/FBXLoader.js";

const revision = "01e8dcab18271e1749446b2542213a4f26d87537";
const upstream = `https://raw.githubusercontent.com/0everey/motion-animation-sources/${revision}/clips/Locomotion/`;
const sources = [
  ["idle", "Standing_Idle", "c9c831cf", "1b95593c943b0ed72e56101615975d4e11ecf1741180baa6edf52c545cf5b690"],
  ["walkStart", "Female_Start_Walking", "c9c68c4c", "03ac024624d257f1e298e298936a885f8e6142b949f30c94a3a998cb226cae67"],
  ["walk", "Walk", "c9ccf814", "2a1c0013490739139386cb0ce3e6afca3b89b23af6d6f047d9c749103b3d9f2c"],
  ["walkStop", "Female_Stop_Walking", "c9c68d24", "9a6833c90d876e1151adf670b38637ef63bd12565af7224e229af9ff5b57fb5b"],
  ["walkRestart", "Female_Stop_And_Start_Walking", "c9c68dee", "808d43181794d5da91eae4c47e117da4aabeb3c4f4f284b910b366c44c610baf"],
  ["walkArcLeft", "Walking_Arc_Left", "c9ccf8d5", "2f8182271b502d69226be2f8c4ba3ac4ed5a4f7e721a14560ca11ebd610cd408"],
  ["run", "Running", "c9c610bc", "00a7c5508113116ae2d08e10ec3ffda389d638db6dae01894828d7dd32a2036d"],
  ["runStop", "Run_To_Stop", "c9c8276d", "4ad652427a933edd34ea8faa7d4699dee505b7a46e5296443bcdca40a582c9ee"],
  ["turnLeft", "Left_Turn", "c9c9794e", "0cfe99030f0f8cfdbfb1f28feb1cba2a98493023890bf75ea51d2cad4e743de0"],
  ["turnRight", "Right_Turn", "c9cd0074", "5d1eb1ed668f8179a7f3cf84499f0f258029649366655f12a88c09a957fdad0f"],
];
const names = new Map(Object.entries({
  Hips: "pelvis", Spine: "spine01", Spine1: "spine02", Spine2: "spine03", Neck: "neck", Head: "head",
}));
for (const [side, suffix] of [["Left", "L"], ["Right", "R"]]) {
  const limbs = { Shoulder: "clavicle", Arm: "upperarm", ForeArm: "lowerarm", Hand: "hand",
    UpLeg: "thigh", Leg: "calf", Foot: "foot", ToeBase: "toes" };
  for (const [source, target] of Object.entries(limbs)) names.set(side + source, `${target}_${suffix}`);
  for (const finger of ["Thumb", "Index", "Middle", "Ring", "Pinky"])
    for (let digit = 1; digit <= 3; digit++)
      names.set(`${side}Hand${finger}${digit}`, `${finger.toLowerCase()}0${digit}_${suffix}`);
}

const model = await readFile(new URL("../apps/asset-lab/src/assets/mblab/anime-female.glb", import.meta.url));
const { nodes: modelNodes } = JSON.parse(model.toString("utf8", 20, 20 + model.readUInt32LE(12)));
const exported = await Promise.all(sources.map(async ([key, name, id, hash]) => {
  const filename = `${name}__${id}.fbx`;
  const response = await fetch(upstream + filename);
  if (!response.ok) throw Error(`${filename}: HTTP ${response.status}`);
  const data = await response.arrayBuffer();
  if (createHash("sha256").update(Buffer.from(data)).digest("hex") !== hash) throw Error(`Invalid SHA-256: ${filename}`);
  return { key, rig: new FBXLoader().parse(data, "") };
}));

const up = new Vector3(0, 1, 0);
const forward = new Vector3(0, 0, 1);
const legAlignment = 0.66;
const idleArmClearance = 0.15;
const worldRotation = node => node.getWorldQuaternion(new Quaternion());
const worldPoint = node => node.getWorldPosition(new Vector3());
const yawOf = rotation => {
  const direction = forward.clone().applyQuaternion(rotation);
  return Math.atan2(direction.x, direction.z);
};
const wrap = angle => Math.atan2(Math.sin(angle), Math.cos(angle));
const asFloats = values => Float32Array.from(values);
const tracks = [], animations = [];
const nodeIndex = new Map([...names.values(), "heading"].map((name, index) => [name, index]));
const bufferViews = [], accessors = [];
let byteLength = 0;
function accessor(data, type) {
  const bytes = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  const index = bufferViews.push({ buffer: 0, byteOffset: byteLength, byteLength: bytes.length }) - 1;
  tracks.push(bytes);
  byteLength += bytes.length;
  const size = { SCALAR: 1, VEC3: 3, VEC4: 4 }[type];
  const limits = type === "SCALAR" ? { min: [data[0]], max: [data.at(-1)] } : {};
  return accessors.push({ bufferView: index, componentType: 5126, type, count: data.length / size, ...limits }) - 1;
}

for (const { key, rig } of exported) {
  rig.updateMatrixWorld(true);
  const sourceBone = name => rig.getObjectByName(`mixamorig${name}`);
  const target = new Object3D();
  const nodes = modelNodes.map(({ name, translation, rotation, scale }) => {
    const node = new Object3D();
    node.name = name;
    if (translation) node.position.fromArray(translation);
    if (rotation) node.quaternion.fromArray(rotation);
    if (scale) node.scale.fromArray(scale);
    return node;
  });
  modelNodes.forEach(({ children = [] }, index) => {
    for (const child of children) nodes[index].add(nodes[child]);
  });
  target.add(...nodes.filter(node => !node.parent));
  target.updateMatrixWorld(true);
  const targetBone = name => target.getObjectByName(name);

  function alignLimb(joint, child, sourceJoint, sourceChild, strength = 1) {
    const direction = worldPoint(child).sub(worldPoint(joint)).normalize();
    const sourceDirection = worldPoint(sourceChild).sub(worldPoint(sourceJoint)).normalize();
    const swing = new Quaternion().slerp(new Quaternion().setFromUnitVectors(direction, sourceDirection), strength);
    const world = worldRotation(joint).premultiply(swing);
    joint.quaternion.copy(worldRotation(joint.parent).invert().multiply(world));
  }

  for (const [side, suffix] of [["Left", "L"], ["Right", "R"]]) {
    const limb = name => targetBone(`${name}_${suffix}`);
    const source = name => sourceBone(side + name);
    alignLimb(limb("upperarm"), limb("lowerarm"), source("Arm"), source("ForeArm"));
    alignLimb(limb("lowerarm"), limb("hand"), source("ForeArm"), source("Hand"));

    // MB-Lab's bind legs splay out. Remove most of that inherited spread,
    // leaving room for the feet and keeping the bind orientation of each boot.
    const foot = limb("foot");
    const footRotation = worldRotation(foot);
    alignLimb(limb("thigh"), limb("calf"), source("UpLeg"), source("Leg"), legAlignment);
    alignLimb(limb("calf"), foot, source("Leg"), source("Foot"), legAlignment);
    foot.quaternion.copy(worldRotation(foot.parent).invert().multiply(footRotation));
  }

  const sourceToTarget = [...names].map(([source, name]) => {
    const bone = sourceBone(source), joint = targetBone(name);
    const parentInverse = worldRotation(joint.parent).invert();
    // Open the relaxed upper arms just enough for the hands to clear the O7218 skirt.
    const clearance = key === "idle" && name.startsWith("upperarm_")
      ? new Quaternion().setFromAxisAngle(forward.clone().applyQuaternion(parentInverse),
          Math.sign(worldPoint(joint).x) * idleArmClearance)
      : null;
    return { bone, name, parentRest: worldRotation(bone.parent), parentInverse, clearance,
      rest: worldRotation(bone).invert().multiply(worldRotation(joint)), samples: [] };
  });
  const sourceHip = sourceBone("Hips"), hip = targetBone("pelvis");
  const hipPosition = worldPoint(sourceHip);
  const sourceHipBind = worldRotation(sourceHip).invert();
  const hipParent = worldRotation(hip.parent).invert();
  const scale = worldPoint(targetBone("thigh_L")).distanceTo(worldPoint(targetBone("foot_L"))) /
    worldPoint(sourceBone("LeftUpLeg")).distanceTo(worldPoint(sourceBone("LeftFoot")));
  const clip = rig.animations[0];
  const mixer = new AnimationMixer(rig);
  const action = mixer.clipAction(clip).setLoop(LoopOnce, 1).play();
  action.clampWhenFinished = true;
  action.paused = true;
  const frameCount = Math.round(clip.duration * 30) + 1;
  const times = Float32Array.from({ length: frameCount }, (_, frame) => frame * clip.duration / (frameCount - 1));
  const pelvis = [], headings = [];
  const hasHeading = key.startsWith("turn") || key === "walkArcLeft";
  let firstYaw = 0, previousYaw = 0, accumulatedYaw = 0;
  for (const time of times) {
    action.time = Math.min(time, clip.duration);
    mixer.update(0);
    rig.updateMatrixWorld(true);
    const worldHip = worldRotation(sourceHip);
    const yaw = yawOf(worldHip.multiply(sourceHipBind));
    if (!pelvis.length) {
      firstYaw = hasHeading ? yaw : 0;
      previousYaw = yaw;
    }
    accumulatedYaw += wrap(yaw - previousYaw);
    previousYaw = yaw;
    const heading = hasHeading ? accumulatedYaw : 0;
    const undo = new Quaternion().setFromAxisAngle(up, -firstYaw - heading);
    headings.push(heading, 0, 0);
    const offset = worldPoint(sourceHip).sub(hipPosition).multiplyScalar(scale);
    offset.applyQuaternion(new Quaternion().setFromAxisAngle(up, -firstYaw));
    // Arc displacement remains off in this in-place preview; the heading
    // track carries the change of direction without a sideways hip drift.
    offset.x = key === "walkArcLeft" ? 0 : Math.max(-0.045, Math.min(0.045, offset.x));
    offset.z = 0;
    offset.applyQuaternion(hipParent).add(hip.position);
    pelvis.push(offset.x, offset.y, offset.z);
    for (const item of sourceToTarget) {
      const q = item.bone.quaternion.clone().premultiply(item.parentRest);
      if (item.name === "pelvis") q.premultiply(undo);
      q.multiply(item.rest).premultiply(item.parentInverse);
      if (item.clearance) q.premultiply(item.clearance);
      q.normalize();
      item.samples.push(q.x, q.y, q.z, q.w);
    }
  }
  const samplers = [], channels = [];
  const input = accessor(times, "SCALAR");
  const channel = (name, path, values, format) => {
    channels.push({ sampler: samplers.length, target: { node: nodeIndex.get(name), path } });
    samplers.push({ input, output: accessor(asFloats(values), format) });
  };
  for (const { name, samples } of sourceToTarget) channel(name, "rotation", samples, "VEC4");
  channel("pelvis", "translation", pelvis, "VEC3");
  if (hasHeading) channel("heading", "translation", headings, "VEC3");
  animations.push({ name: key, samplers, channels });
  console.log(key, frameCount, Math.round(accumulatedYaw * 180 / Math.PI), "deg");
}

const json = Buffer.from(JSON.stringify({
  asset: { version: "2.0", generator: "Douluo MB-Lab Motion Room bake" },
  scene: 0, scenes: [{ nodes: [...nodeIndex.values()] }], nodes: [...nodeIndex.keys()].map(name => ({ name })),
  animations, accessors, bufferViews, buffers: [{ byteLength }],
}));
const jsonLength = (json.length + 3) & ~3;
const file = Buffer.alloc(28 + jsonLength + byteLength);
file.write("glTF", 0);
file.writeUInt32LE(2, 4);
file.writeUInt32LE(file.length, 8);
file.writeUInt32LE(jsonLength, 12);
file.write("JSON", 16);
file.fill(0x20, 20, 20 + jsonLength);
json.copy(file, 20);
file.writeUInt32LE(byteLength, 20 + jsonLength);
file.write("BIN\0", 24 + jsonLength);
Buffer.concat(tracks).copy(file, 28 + jsonLength);
await writeFile(new URL("../apps/asset-lab/src/assets/mblab/motion-room-female.glb", import.meta.url), file);
console.log(file.length, "bytes", createHash("sha256").update(file).digest("hex"));
