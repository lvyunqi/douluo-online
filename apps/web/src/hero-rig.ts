import { headSlot, handRig, skinFormat } from "./skin-layout";
import { movementStyle, type BodyProfile } from "./locomotion";

export const TILE_W = 104,
  TILE_H = 140,
  FOOT_Y = 134;
export const WALK = 4,
  STRIKE = 20,
  RUN = 30,
  JUMP = 46,
  POSE_COUNT = 58;
export function poseAt(
  now: number,
  id: number,
  walking: boolean,
  swingAt: number,
) {
  const age = now - swingAt;
  if (age >= 0 && age < 250) return STRIKE + Math.floor(age / 25);
  if (walking) return WALK + (Math.floor((now + id * 67) / 40) % 16);
  const t = (now + id * 773) % 3800;
  return t > 2640 && t < 2780
    ? 2
    : t > 2800 && t < 3670
      ? 3
      : t > 950 && t < 1950
        ? 1
        : 0;
}

type Joint = { a: number; b: number; x: number; y: number };
const identity: Joint = { a: 1, b: 0, x: 0, y: 0 };
// Compose a rotation about a bind-space pivot with the parent's rigid transform.
function joint(
  parent: Joint,
  x: number,
  y: number,
  angle: number,
  dx = 0,
  dy = 0,
): Joint {
  const c = Math.cos(angle),
    s = Math.sin(angle);
  const tx = x - c * x + s * y + dx,
    ty = y - s * x - c * y + dy;
  return {
    a: parent.a * c - parent.b * s,
    b: parent.b * c + parent.a * s,
    x: parent.a * tx - parent.b * ty + parent.x,
    y: parent.b * tx + parent.a * ty + parent.y,
  };
}
export type SkinPart = {
  joint: Joint;
  sx: number;
  sy: number;
  x: number;
  y: number;
  w: number;
  h: number;
};
const poses = new Map<number, SkinPart[]>();
const swingArm = [
  0.18, 0.36, 0.48, 0.2, -0.47, -1.14, -1.28, -0.99, -0.55, -0.2,
];
export function partsAt(
  row: number,
  pose: number,
  width: number,
  profile: BodyProfile = "female",
): SkinPart[] {
  const key =
      ((width * 5 + row) * POSE_COUNT + pose) * 2 + Number(profile === "male"),
    cached = poses.get(key);
  if (cached) return cached;
  const format = skinFormat(width);
  const running = pose >= RUN && pose < JUMP,
    jumping = pose >= JUMP,
    walking = (pose >= WALK && pose < STRIKE) || running,
    attack = pose >= STRIKE && pose < RUN,
    style = movementStyle(profile);
  const cycle = walking ? ((pose - (running ? RUN : WALK)) * Math.PI) / 8 : 0;
  const tuck = jumping ? Math.sin((Math.PI * (pose - JUMP)) / 11) : 0;
  const step = Math.sin(cycle),
    lift = walking ? Math.abs(Math.cos(cycle)) : 0;
  const hit = attack ? pose - STRIKE : 0;
  const side = row === 2,
    spread = side ? 3 : row === 1 || row === 3 ? 4.6 : 6.8;
  const armX = side ? 58 : 63;
  const torso = joint(
    identity,
    51,
    76,
    step * 0.028 + (attack ? swingArm[hit] * 0.07 : 0),
    0,
    walking ? -lift * 1.8 : pose === 1 ? -1 : 0,
  );
  const drive = running ? style.arm : 0.28;
  const arm = joint(
    torso,
    armX,
    56,
    attack ? swingArm[hit] : step * drive - tuck * 0.55,
  );
  const face = headSlot + (attack ? 3 : pose === 2 ? 1 : pose === 3 ? 2 : 0);
  const joints = [
    joint(
      identity,
      51 - spread,
      104,
      -step * (running ? style.reach / 32 : side ? 0.27 : 0.12) - tuck * 0.55,
      -step * 1.8,
      -Math.max(0, step) * 3,
    ),
    joint(
      identity,
      51 + spread,
      105,
      step * (running ? style.reach / 32 : side ? 0.27 : 0.12) + tuck * 0.25,
      step * 1.8,
      -Math.max(0, -step) * 3,
    ),
    joint(
      torso,
      51,
      43,
      -step * 0.065 + (attack ? -swingArm[hit] * 0.08 : pose === 3 ? 0.025 : 0),
    ),
    joint(torso, 51, 74, -step * 0.047),
    torso,
    joint(
      torso,
      handRig.leftShoulder[0],
      handRig.leftShoulder[1],
      attack ? -swingArm[hit] * 0.3 : -step * drive - tuck * 0.35,
    ),
    arm,
    joint(torso, 51, 48, -step * 0.02),
  ];
  // Scale around the collar so both hair layers and facial decals stay registered.
  for (const col of [2, headSlot]) {
    const j = joints[col],
      scale = 0.84;
    j.x += (1 - scale) * (j.a * 51 - j.b * 51);
    j.y += (1 - scale) * (j.b * 51 + j.a * 51);
    j.a *= scale;
    j.b *= scale;
  }
  const tiles = format.tiles;
  const place = (col: number, joint: Joint) => {
    const {
      rect: [x, y, w, h],
    } = tiles[col];
    const [u, v] = tiles[col].views[row];
    return { joint, sx: u, sy: v, x, y, w, h };
  };
  const parts: SkinPart[] = [];
  for (const [i, j] of joints.entries()) {
    const part = place(i === headSlot && format.fullHeads ? face : i, j);
    if ((i <= 1 || i === 5 || i === 6) && (walking || jumping)) {
      const leg = i <= 1,
        sideSign = i === 0 || i === 5 ? -1 : 1;
      const cut = leg
        ? 112
        : i === 5
          ? handRig.leftElbow[1]
          : handRig.rightElbow[1];
      const offset = cut - part.y,
        bend = leg
          ? -(Math.max(0, sideSign * step) * (running ? 1 : 0.46) + tuck * 0.65)
          : (running ? style.elbow * 0.78 : 0.24) + tuck * 0.25;
      parts.push(
        { ...part, h: offset + 1 },
        {
          ...part,
          sy: part.sy + offset,
          y: cut,
          h: part.h - offset,
          joint: joint(
            j,
            leg
              ? 51 + sideSign * spread
              : i === 5
                ? handRig.leftElbow[0]
                : handRig.rightElbow[0],
            cut,
            bend,
          ),
        },
      );
    } else parts.push(part);
  }
  if (!format.fullHeads && face !== headSlot && tiles[face].views[row])
    parts.push(place(face, joints[headSlot]));
  poses.set(key, parts);
  return parts;
}
