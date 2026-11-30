import { heroBindPoint } from "../hero-motion";
import type { Point, SkinFit } from "./mesh";
import { avatarJoints as joints } from "./motion";

type JointFit = { from: Point; to: Point; width: number; depth: number };
const fits = new Map<number, JointFit>();
const chestBind: Point = [-1, 73, 0];

function fitJoint(id: number, dx: number, dy: number, dz: number, width: number, depth: number) {
  const from = id === joints.chest ? chestBind : heroBindPoint(id);
  fits.set(id, { from, to: [from[0] + dx, from[1] + dy, from[2] + dz], width, depth });
}

fitJoint(joints.pelvis, 0, -0.85, 0, 1.19, 1.20);
fitJoint(joints.chest, 0, 0, 0, 1.015, 1.18);
for (let i = 0; i < 2; i++) {
  const side = 2 * i - 1;
  const [shoulder, elbow, wrist] = joints.arms[i];
  const [hip, knee, ankle] = joints.legs[i];
  fitJoint(26 + i, -side * 0.40, -0.35, 0, 1.0, 1.0);
  fitJoint(shoulder, -side * 0.95, -0.70, 0, 1.04, 1.09);
  fitJoint(elbow, -side * 0.75, 0.30, 0.12, 1.14, 1.13);
  fitJoint(wrist, -side * 0.54, 0.80, 0.18, 1.04, 1.03);
  fits.set(joints.extra.forearms[i], fits.get(elbow)!);
  fitJoint(hip, side * 1.70, -0.95, 0, 1.22, 1.24);
  fitJoint(knee, -side * 0.30, -0.45, 0.35, 1.12, 1.15);
  fitJoint(ankle, -side * 0.35, 0, 0, 1.04, 1.04);
  fits.set(joints.extra.toes[i], fits.get(ankle)!);
  for (const id of [...joints.hem[i], joints.extra.hems[i]]) fits.set(id, fits.get(joints.pelvis)!);
}

export function femaleAvatarBindPoint(id: number): Point {
  return fits.get(id)?.to ?? heroBindPoint(id);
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
  if (typeof bone === "number") return shape(at, bone);
  const [a, b, weight] = bone;
  const p = shape(at, a), q = shape(at, b);
  return [p[0] + (q[0] - p[0]) * weight, p[1] + (q[1] - p[1]) * weight, p[2] + (q[2] - p[2]) * weight];
};
