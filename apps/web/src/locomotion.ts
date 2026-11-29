export type BodyProfile = "female" | "male";
const styles = {
  female: {
    reach: 23,
    lift: 20,
    elbow: 1.04,
    arm: 0.92,
    lean: 0.19,
    cadence: 1.04,
    roll: 0.065,
    tuck: 0.76,
  },
  male: {
    reach: 27,
    lift: 23,
    elbow: 1.19,
    arm: 1.04,
    lean: 0.25,
    cadence: 0.96,
    roll: 0.042,
    tuck: 0.89,
  },
};
export const movementStyle = (profile: BodyProfile) => styles[profile];
export function smooth(lo: number, hi: number, value: number) {
  const t = Math.max(0, Math.min(1, (value - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
}
export const jumpMs = 700;
export function jumpLift(progress: number) {
  const air = Math.max(0, Math.min(1, (progress - 0.13) / 0.72));
  return 9 * 4 * air * (1 - air);
}
export const jumpProgress = (now: number, started: number) =>
  Math.max(0, Math.min(1, (now - started) / jumpMs));

// Ankle target in sagittal bind-space, followed by analytic two-link IK.
// Stance sweeps backwards; the returning foot lifts early and extends before contact.
export function solveLeg(
  cycle: number,
  gait: number,
  run: number,
  bob: number,
  profile: BodyProfile,
  jump: number,
  side: number,
  angles: Float32Array,
) {
  const style = styles[profile],
    stance = 0.62 - 0.24 * run;
  const reach = (14 + (style.reach - 14) * run) * gait;
  let forward = 0,
    lift = 0,
    toe = 0;
  if (cycle < stance) {
    const t = cycle / stance;
    forward = reach * (1 - 2 * t);
    toe =
      (0.26 * (1 - smooth(0, 0.28, t)) -
        (0.35 + run * 0.39) * smooth(0.6, 1, t)) *
      gait;
  } else {
    const t = (cycle - stance) / (1 - stance);
    const s = smooth(0, 1, t);
    forward =
      reach * (2 * s - 1) -
      ((reach * (1 - stance)) / stance) * 2 * t * (1 - t) * (1 - 2 * t);
    lift =
      Math.sin(Math.PI * t) ** 2 *
      (8 + run * (style.lift - 8)) *
      (1.25 - 0.5 * t) *
      gait;
    toe = (-0.45 + 0.71 * s) * gait;
  }
  const air = smooth(0.05, 0.36, jump) * (1 - smooth(0.59, 0.91, jump));
  forward += (side * 7 * style.tuck - forward) * air;
  lift += (side > 0 ? 15 : 10) * style.tuck * air;
  const down = 46 + bob - lift,
    thigh = 25,
    shin = 21;
  const d = Math.max(4.1, Math.min(45.98, Math.hypot(down, forward)));
  const knee = Math.acos(
    (d * d - thigh * thigh - shin * shin) / (2 * thigh * shin),
  );
  angles[0] =
    -Math.atan2(forward, down) -
    Math.atan2(shin * Math.sin(knee), thigh + shin * Math.cos(knee));
  angles[1] = knee;
  angles[2] = -angles[0] - knee - toe;
}
