export interface RadialStickValue {
  /** Clamped thumb offset in the same units as the requested travel. */
  offsetX: number;
  offsetY: number;
  /** Dead-zone-remapped analog value in the range [-1, 1]. */
  x: number;
  y: number;
}

/** Apply a radial dead zone without making diagonal input faster. */
export function radialStick(
  x: number,
  y: number,
  travel: number,
  deadZoneRatio = 0.13,
  out?: RadialStickValue,
): RadialStickValue {
  if (!Number.isFinite(x) || !Number.isFinite(y))
    throw new RangeError("stick coordinates must be finite");
  if (!Number.isFinite(travel) || travel <= 0)
    throw new RangeError("travel must be a finite positive number");
  if (!Number.isFinite(deadZoneRatio) || deadZoneRatio < 0 || deadZoneRatio >= 1)
    throw new RangeError("deadZoneRatio must be in [0, 1)");
  const distance = Math.hypot(x, y);
  const scale = distance > travel ? travel / distance : 1;
  const offsetX = x * scale;
  const offsetY = y * scale;
  const length = Math.min(distance, travel);
  const dead = travel * deadZoneRatio;
  const gain =
    length > dead ? (length - dead) / (length * (travel - dead)) : 0;
  if (!out) return { offsetX, offsetY, x: offsetX * gain, y: offsetY * gain };
  out.offsetX = offsetX;
  out.offsetY = offsetY;
  out.x = offsetX * gain;
  out.y = offsetY * gain;
  return out;
}
