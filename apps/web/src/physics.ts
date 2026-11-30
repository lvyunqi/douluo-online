import field from "../../../content/field.json";
import {
  ballisticHeight,
  fallTime,
  gravityFromApex,
} from "@game-engine/web";

const { hz, jumpTicks, jumpApex, takeoff, airTime } = field.physics;
export const tickSeconds = 1 / hz;
export const jumpMs = jumpTicks * tickSeconds * 1000;
// Vertical units are scaled to the hero's existing travel time and apex.
export const gravity = gravityFromApex(
  jumpApex,
  jumpTicks * tickSeconds * airTime,
);
export const fallSeconds = (height: number) => fallTime(height, gravity);
export const ballisticY = (height: number, velocity: number, seconds: number) =>
  ballisticHeight(height, velocity, gravity, seconds);
export function jumpLift(progress: number) {
  const air = Math.max(0, Math.min(1, (progress - takeoff) / airTime));
  return 4 * jumpApex * air * (1 - air);
}
