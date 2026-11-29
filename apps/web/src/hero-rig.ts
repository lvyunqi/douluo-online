import layout from "../../../content/hero-skin.json";

export const TILE_W = 104,
  TILE_H = 140,
  FOOT_Y = 134;
export const WALK = 4,
  STRIKE = 20,
  POSE_COUNT = 30;
export const skinWidth = layout.width,
  legacyWidth = layout.cell * layout.slots.length,
  skinHeight = layout.cell * layout.rows;
const oldSlots = layout.slots.map(({ name, rect }, col) => ({
  name,
  rect: col > 8 ? layout.slots[8].rect : rect,
  origin: [col * layout.cell, 0],
}));
export const skinSlots = (width: number) =>
  width === legacyWidth ? oldSlots : layout.slots;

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
const swingWrist = [
  0.08, 0.26, 0.34, 0.2, -0.26, -0.68, -0.78, -0.43, -0.18, -0.05,
];
export function partsAt(row: number, pose: number, width: number): SkinPart[] {
  const key =
      (row + (width === legacyWidth ? layout.rows : 0)) * POSE_COUNT + pose,
    cached = poses.get(key);
  if (cached) return cached;
  const walking = pose >= WALK && pose < STRIKE,
    attack = pose >= STRIKE;
  const cycle = walking ? ((pose - WALK) * Math.PI) / 8 : 0;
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
  const arm = joint(torso, armX, 56, attack ? swingArm[hit] : step * 0.28);
  const face = attack ? 11 : pose === 2 ? 9 : pose === 3 ? 10 : 8;
  const joints = [
    joint(
      identity,
      51 - spread,
      104,
      -step * (side ? 0.27 : 0.12),
      -step * 1.8,
      -Math.max(0, step) * 3,
    ),
    joint(
      identity,
      51 + spread,
      105,
      step * (side ? 0.27 : 0.12),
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
    joint(torso, 39, 55, attack ? -swingArm[hit] * 0.3 : -step * 0.3),
    arm,
    joint(
      arm,
      armX + 17 * Math.sin(0.22),
      56 + 17 * Math.cos(0.22),
      attack ? swingWrist[hit] : -step * 0.08,
    ),
    joint(torso, 51, 48, -step * 0.02),
  ];
  const tiles = skinSlots(width);
  const place = (col: number, joint: Joint) => {
    const {
      rect: [x, y, w, h],
      origin: [u, v],
    } = tiles[col];
    return { joint, sx: u, sy: row * layout.cell + v, x, y, w, h };
  };
  const parts = joints.map((joint, i) =>
    place(i === 8 && width === legacyWidth ? face : i, joint),
  );
  if (width === skinWidth && face !== 8) parts.push(place(face, joints[8]));
  poses.set(key, parts);
  return parts;
}
