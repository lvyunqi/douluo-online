export type BodyProfile = "female" | "male";
const styles = {
  female: {
    reach: 23,
    lift: 20,
    elbow: 1.04,
    arm: 0.92,
    lean: 0.19,
    walkStride: 16.5,
    runStride: 48,
    roll: 0.065,
    tuck: 0.76,
  },
  male: {
    reach: 27,
    lift: 23,
    elbow: 1.19,
    arm: 1.04,
    lean: 0.25,
    walkStride: 17.5,
    runStride: 50,
    roll: 0.042,
    tuck: 0.89,
  },
};
export const movementStyle = (profile: BodyProfile) => styles[profile];
// Distance between two consecutive contacts of the same foot, in map units.
export function cycleDistance(
  profile: BodyProfile,
  speed: number,
  run: number,
) {
  const style = styles[profile];
  const walk = 6 + (style.walkStride - 6) * smooth(0, 0.49, speed);
  return walk + (style.runStride - walk) * run;
}
export const maxGaitDelta = 14;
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

// All targets are relative to the hip, in skin pixels. Resolve out-of-plane
// movement with hip roll, then solve the remaining triangle in its bend plane.
export function solveLeg(
  forward: number,
  lateral: number,
  down: number,
  angles: Float64Array,
) {
  const thigh = 25,
    shin = 21;
  const vertical = Math.hypot(down, lateral);
  const d = Math.max(4.01, Math.min(45.99, Math.hypot(vertical, forward)));
  const knee = Math.acos(
    (d * d - thigh * thigh - shin * shin) / (2 * thigh * shin),
  );
  angles[0] =
    -Math.atan2(forward, vertical) -
    Math.atan2(shin * Math.sin(knee), thigh + shin * Math.cos(knee));
  angles[1] = knee;
  angles[2] = Math.atan2(lateral, down);
}
