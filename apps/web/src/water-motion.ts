import { inStream, onBridge } from "./stream";
export const maxRipples = 8,
  rippleLife = 1.65;
// Packed xy, start time, strength. Expired slots are removed before upload.
export class WaterMotion {
  readonly points = new Float32Array(maxRipples * 4);
  count = 0;
  private feet: Float64Array;
  constructor(slots: number) {
    this.feet = new Float64Array(slots * 4);
    this.clear();
  }
  clear() {
    this.count = 0;
    this.feet.fill(NaN);
  }
  retire(id: number) {
    this.feet[id * 4] = NaN;
  }
  expire(now: number) {
    for (let i = this.count - 1; i >= 0; i--) {
      if (now - this.points[i * 4 + 2] < rippleLife) continue;
      this.count--;
      this.points.copyWithin(i * 4, this.count * 4, this.count * 4 + 4);
    }
  }
  impact(x: number, z: number, now: number, power = 1) {
    if (
      !Number.isFinite(x + z + now + power) ||
      power <= 0 ||
      !inStream(x, z) ||
      onBridge(x, z)
    )
      return false;
    let i = this.count;
    if (i === maxRipples) {
      i = 0;
      for (let j = 1; j < this.count; j++)
        if (this.points[j * 4 + 2] < this.points[i * 4 + 2]) i = j;
    } else this.count++;
    const p = i * 4;
    this.points[p] = x;
    this.points[p + 1] = z;
    this.points[p + 2] = now;
    this.points[p + 3] = Math.min(power, 2);
    return true;
  }
  track(id: number, x: number, z: number, now: number, enabled: boolean) {
    const i = id * 4,
      f = this.feet;
    if (f[i] === x && f[i + 1] === z && enabled && f[i + 3] !== 0) return;
    const dx = x - f[i],
      dz = z - f[i + 1];
    const wet = enabled && inStream(x, z) && !onBridge(x, z);
    const enter = wet && f[i + 3] === 0;
    f[i] = x;
    f[i + 1] = z;
    f[i + 3] = wet ? 1 : 0;
    if (!wet || !Number.isFinite(dx) || dx * dx + dz * dz > 576) {
      f[i + 2] = 0;
      return;
    }
    const travelled = Math.hypot(dx, dz);
    f[i + 2] += travelled;
    if (travelled > 0.001 && (enter || f[i + 2] >= 6)) {
      this.impact(x, z, now, enter ? 1.4 : 1);
      f[i + 2] %= 6;
    }
  }
}
