import field from "../../../content/field.json";

const { hz, jumpTicks, jumpApex, takeoff, airTime } = field.physics;
export const tickSeconds = 1 / hz;
export const jumpMs = jumpTicks * tickSeconds * 1000;
// Vertical units are scaled to the hero's existing travel time and apex.
export const gravity = (8 * jumpApex) / (jumpTicks * tickSeconds * airTime) ** 2;
export const fallSeconds = (height: number) => Math.sqrt((2 * height) / gravity);
export const ballisticY = (height: number, velocity: number, seconds: number) =>
  height + seconds * (velocity - gravity * 0.5 * seconds);
export function jumpLift(progress: number) {
  const air = Math.max(0, Math.min(1, (progress - takeoff) / airTime));
  return 4 * jumpApex * air * (1 - air);
}
