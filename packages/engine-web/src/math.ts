/** Cubic smoothstep over an arbitrary interval. */
export function smoothstep(edge0: number, edge1: number, value: number) {
  const t = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Return the remaining fraction after exponential damping over a time step. */
export function decayFactor(deltaSeconds: number, rate: number) {
  return Math.exp(-rate * deltaSeconds);
}

/** Compute gravity for a ballistic arc with the requested apex and total airtime. */
export function gravityFromApex(apex: number, totalAirTime: number) {
  if (!Number.isFinite(apex) || apex <= 0)
    throw new RangeError("apex must be a finite positive number");
  if (!Number.isFinite(totalAirTime) || totalAirTime <= 0)
    throw new RangeError("totalAirTime must be a finite positive number");
  return (8 * apex) / (totalAirTime * totalAirTime);
}

/** Evaluate vertical position for a ballistic arc using positive downward gravity. */
export function ballisticHeight(
  height: number,
  velocity: number,
  gravity: number,
  seconds: number,
) {
  return height + seconds * (velocity - gravity * 0.5 * seconds);
}

/** Time for an object starting at rest to fall a positive vertical distance. */
export function fallTime(height: number, gravity: number) {
  if (!Number.isFinite(height) || height < 0)
    throw new RangeError("height must be a finite non-negative number");
  if (!Number.isFinite(gravity) || gravity <= 0)
    throw new RangeError("gravity must be a finite positive number");
  return Math.sqrt((2 * height) / gravity);
}
