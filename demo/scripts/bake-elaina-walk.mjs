// Run from demo with node scripts/bake-elaina-walk.mjs [directory-of-original-FBX-files].
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Quaternion, Vector3 } from "three";
import { FBXLoader } from "three/addons/loaders/FBXLoader.js";

const revision = "01e8dcab18271e1749446b2542213a4f26d87537";
const upstream = `https://raw.githubusercontent.com/0everey/motion-animation-sources/${revision}/clips/Locomotion/`;
const sources = [
  ["Female_Start_Walking", "c9c68c4c", "03ac024624d257f1e298e298936a885f8e6142b949f30c94a3a998cb226cae67"],
  ["Female_Walk", "c9c68b91", "1cce2f2c3a01362b6a5bf4359f0ea53da1caf4978eaa17e37a2bd1882e711c0d"],
  ["Female_Stop_Walking", "c9c68d24", "9a6833c90d876e1151adf670b38637ef63bd12565af7224e229af9ff5b57fb5b"],
  ["Female_Stop_And_Start_Walking", "c9c68dee", "808d43181794d5da91eae4c47e117da4aabeb3c4f4f284b910b366c44c610baf"],
];
const names = new Map(Object.entries({
  Hips: "J_Bip_C_Hips", Spine: "J_Bip_C_Spine", Spine1: "J_Bip_C_Chest",
  Spine2: "J_Bip_C_UpperChest", Neck: "J_Bip_C_Neck", Head: "J_Bip_C_Head",
}));
for (const [side, suffix] of [["Left", "L"], ["Right", "R"]]) {
  const pairs = { Shoulder: "Shoulder", Arm: "UpperArm", ForeArm: "LowerArm", Hand: "Hand",
    UpLeg: "UpperLeg", Leg: "LowerLeg", Foot: "Foot", ToeBase: "ToeBase" };
  for (const [source, target] of Object.entries(pairs))
    names.set(side + source, `J_Bip_${suffix}_${target}`);
  for (const finger of ["Thumb", "Index", "Middle", "Ring", "Pinky"])
    for (let digit = 1; digit <= 3; digit++)
      names.set(`${side}Hand${finger}${digit}`, `J_Bip_${suffix}_${finger === "Pinky" ? "Little" : finger}${digit}`);
}

// Same VRoid bind dimensions and axes as anim_ual / anim_miko (elaina-retarget.ts).
const vroidHip = new Vector3(-0.000317650852, 0.887407, 0.00549083766);
const vroidLegLength = Math.hypot(-0.028779285434, -0.7208233631, -0.025849508);

// The animation-only GLB contains named targets, key times and local transforms.
const nodeIndex = new Map([...names.values()].map((name, index) => [name, index]));
const buffers = [], bufferViews = [], accessors = [], animations = [];
let byteLength = 0;
function accessor(data, type) {
  const bufferView = bufferViews.length;
  const bytes = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  bufferViews.push({ buffer: 0, byteOffset: byteLength, byteLength: bytes.length });
  buffers.push(bytes);
  byteLength += bytes.length;
  const size = { SCALAR: 1, VEC3: 3, VEC4: 4 }[type];
  const bounds = type === "SCALAR" ? { min: [data[0]], max: [data.at(-1)] } : {};
  return accessors.push({ bufferView, componentType: 5126, type, count: data.length / size, ...bounds }) - 1;
}

for (const [name, id, expected] of sources) {
  const file = `${name}__${id}.fbx`;
  let bytes;
  if (process.argv[2]) bytes = await readFile(join(process.argv[2], file));
  else {
    const response = await fetch(upstream + file);
    if (!response.ok) throw Error(`${file}: HTTP ${response.status}`);
    bytes = Buffer.from(await response.arrayBuffer());
  }
  if (createHash("sha256").update(bytes).digest("hex") !== expected) throw Error(`Invalid SHA-256: ${file}`);
  const rig = new FBXLoader().parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), "");
  rig.updateMatrixWorld(true);
  const clip = rig.animations[0];
  const joint = key => rig.getObjectByName("mixamorig" + key);
  const point = key => joint(key).getWorldPosition(new Vector3());
  const scale = vroidLegLength / point("LeftUpLeg").distanceTo(point("LeftFoot"));
  const restHip = point("Hips");
  const channels = [], samplers = [], inputs = new Map();
  for (const track of clip.tracks) {
    const [boneName, property] = track.name.split(".");
    const target = names.get(boneName.replace(/^mixamorig/, ""));
    if (!target) throw Error(`Unmapped joint: ${track.name}`);
    const bone = rig.getObjectByName(boneName);
    const values = track.values.slice();
    if (property === "quaternion") {
      // Source bind frames vary by joint. VRoid's bind axes are identity.
      // Cancelling the animated parent's world rotation leaves these two
      // constant reference rotations and the source local sample.
      const parentBind = bone.parent.getWorldQuaternion(new Quaternion());
      const inverseBind = bone.getWorldQuaternion(new Quaternion()).invert();
      const q = new Quaternion(), previous = new Quaternion();
      for (let i = 0; i < values.length; i += 4) {
        q.fromArray(values, i).premultiply(parentBind).multiply(inverseBind).normalize();
        if (i && previous.dot(q) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
        q.toArray(values, i);
        previous.copy(q);
      }
    } else if (boneName === "mixamorigHips" && property === "position") {
      // Gameplay owns forward displacement. Preserve weight shift and vertical
      // bob relative to the same rest height across starts, loops and stops.
      for (let i = 0; i < values.length; i += 3) {
        values[i] = vroidHip.x + (values[i] - restHip.x) * scale;
        values[i + 1] = vroidHip.y + (values[i + 1] - restHip.y) * scale;
        values[i + 2] = vroidHip.z;
      }
    } else throw Error(`Unexpected channel: ${track.name}`);

    const timeKey = track.times.join(",");
    if (!inputs.has(timeKey)) inputs.set(timeKey, accessor(track.times, "SCALAR"));
    const rotation = property === "quaternion";
    channels.push({ sampler: samplers.length, target: { node: nodeIndex.get(target), path: rotation ? "rotation" : "translation" } });
    samplers.push({ input: inputs.get(timeKey), output: accessor(values, rotation ? "VEC4" : "VEC3") });
  }
  if (channels.length !== nodeIndex.size + 1) throw Error(`Incomplete humanoid clip: ${name}`);
  animations.push({ name, channels, samplers });
}

const json = Buffer.from(JSON.stringify({
  asset: { version: "2.0", generator: "Douluo Online Elaina walk bake" },
  scene: 0, scenes: [{ nodes: [...nodeIndex.values()] }], nodes: [...nodeIndex.keys()].map(name => ({ name })),
  animations, accessors, bufferViews, buffers: [{ byteLength }],
}));
const jsonLength = (json.length + 3) & ~3;
const file = Buffer.alloc(20 + jsonLength + 8 + byteLength);
file.write("glTF", 0);
file.writeUInt32LE(2, 4);
file.writeUInt32LE(file.length, 8);
file.writeUInt32LE(jsonLength, 12);
file.write("JSON", 16);
file.fill(0x20, 20, 20 + jsonLength);
json.copy(file, 20);
file.writeUInt32LE(byteLength, 20 + jsonLength);
file.write("BIN\0", 24 + jsonLength);
Buffer.concat(buffers).copy(file, 28 + jsonLength);
await writeFile(new URL("../apps/asset-lab/src/assets/motion/elaina-motion-room-walk.glb", import.meta.url), file);
console.log(`Elaina: ${animations.length} clips, ${file.length} bytes, SHA-256 ${createHash("sha256").update(file).digest("hex")}`);
