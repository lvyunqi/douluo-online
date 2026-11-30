import type { Point, SkinFit } from "./mesh";
import { avatarBindPoint, avatarJoints as joints } from "./motion";

type JointFit = { from: Point; to: Point; width: number; depth: number };
const fits = new Map<number, JointFit>();
const chestBind: Point = [-1, 73, 0];
// Skin, clothing, collision samples and joint pivots share the same height map.
// Below the knee the extra thigh adjustment becomes a rigid translation.
const waist = 52;
const lowerBodyScale = 0.88;
const thighScale = 0.90;
const neckBase = 78;
const neckTop = 86.6;
export const femaleHeadOffsetY = -1.2;
const headJoints = new Set<number>([joints.head, ...joints.hair.flat()]);

function fitJoint(id: number, dx: number, dy: number, dz: number, width: number, depth: number) {
  const from = id === joints.chest ? chestBind : avatarBindPoint(id);
  fits.set(id, { from, to: [from[0] + dx, from[1] + dy, from[2] + dz], width, depth });
}

fitJoint(joints.pelvis, 0, -0.85, 0, 0.98, 1.10);
fitJoint(joints.chest, 0, 0, 0, 0.985, 1.15);
for (const [i, id] of joints.extra.spine.entries()) {
  const fraction = (i + 1) / 3;
  fitJoint(id, 0, -0.85 * (1 - fraction), 0, 0.98 + 0.005 * fraction, 1.10 + 0.05 * fraction);
}
for (let i = 0; i < 2; i++) {
  const side = 2 * i - 1;
  const [shoulder, elbow, wrist] = joints.arms[i];
  const [hip, knee, ankle] = joints.legs[i];
  fitJoint(26 + i, -side * 0.70, -0.60, 0, 1.0, 1.0);
  fitJoint(shoulder, -side * 1.42, -1.18, 0, 1.13, 1.12);
  fitJoint(elbow, -side * 1.04, 0.58, 0.12, 1.18, 1.15);
  fitJoint(wrist, -side * 0.74, 1.36, 0.18, 1.06, 1.05);
  fits.set(joints.extra.forearms[i], fits.get(elbow)!);
  fitJoint(hip, -side * 0.60, -0.95, 0, 1.08, 1.18);
  fitJoint(knee, -side * 0.30, -0.45, 0.35, 1.18, 1.17);
  fitJoint(ankle, -side * 0.35, 0, 0, 1.04, 1.04);
  fits.set(joints.extra.toes[i], fits.get(ankle)!);
  for (const id of [...joints.hem[i], joints.extra.hems[i]]) fits.set(id, fits.get(joints.pelvis)!);
}

const kneeHeight = fits.get(joints.legs[0][1])!.to[1];
function fittedHeight(y: number) {
  if (y >= waist) {
    const neckWeight = Math.min(1, Math.max(0, (y - neckBase) / (neckTop - neckBase)));
    return y + femaleHeadOffsetY * neckWeight;
  }
  const thighCompression = (waist - Math.max(y, kneeHeight)) * lowerBodyScale * (1 - thighScale);
  return waist + (y - waist) * lowerBodyScale + thighCompression;
}
export const femaleSoleY = fittedHeight(0);
const compactPoint = ([x, y, z]: Point): Point => [x, fittedHeight(y), z];

export function femaleAvatarBindPoint(id: number): Point {
  const point = fits.get(id)?.to ?? avatarBindPoint(id);
  if (headJoints.has(id)) return [point[0], point[1] + femaleHeadOffsetY, point[2]];
  return compactPoint(point);
}

function shape(at: Point, id: number): Point {
  const fit = fits.get(id);
  if (!fit) return at;
  return [
    fit.to[0] + (at[0] - fit.from[0]) * fit.width,
    fit.to[1] + at[1] - fit.from[1],
    fit.to[2] + (at[2] - fit.from[2]) * fit.depth,
  ];
}

/** Fit each modular part in bind space before the regular two-weight GPU skinning. */
export const fitFemaleAvatar: SkinFit = (at, bone) => {
  if (typeof bone === "number") return compactPoint(shape(at, bone));
  const [a, b, weight] = bone;
  const p = shape(at, a), q = shape(at, b);
  return compactPoint([p[0] + (q[0] - p[0]) * weight, p[1] + (q[1] - p[1]) * weight, p[2] + (q[2] - p[2]) * weight]);
};
