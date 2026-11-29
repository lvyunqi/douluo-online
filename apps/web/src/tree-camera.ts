import type { Vector3 } from "three";

type Volume = {
  x: number;
  y: number;
  z: number;
  radius: number;
  height: number;
};
const cellSize = 40;
const maxMargin = 8;

// Only query volumes around the proposed lens. A tree halfway to the hero
// remains a normal foreground object when the lens itself is in clear air.
export class TreeCamera {
  private cells = new Map<number, Volume[]>();
  private fraction = 1;
  private cellKey(x: number, z: number) {
    return (x + 512) * 1024 + z + 512;
  }
  add(x: number, y: number, z: number, radius: number, height: number) {
    const volume = { x, y, z, radius, height };
    const span = radius + maxMargin;
    for (
      let col = Math.floor((x - span) / cellSize);
      col <= Math.floor((x + span) / cellSize);
      col++
    )
      for (
        let row = Math.floor((z - span) / cellSize);
        row <= Math.floor((z + span) / cellSize);
        row++
      ) {
        const key = this.cellKey(col, row);
        let cell = this.cells.get(key);
        if (!cell) this.cells.set(key, (cell = []));
        cell.push(volume);
      }
  }
  resolve(focus: Vector3, eye: Vector3, strength: number, dt: number) {
    if (!strength) {
      this.fraction = 1;
      return;
    }
    const dx = eye.x - focus.x,
      dy = eye.y - focus.y,
      dz = eye.z - focus.z;
    const minimum = Math.min(1, 5 / Math.max(1, Math.hypot(dx, dy, dz)));
    // Restore the arm gradually. Probe its next actual position before moving.
    let length = this.fraction + (1 - this.fraction) * -Math.expm1(-8 * dt);
    if (length > 0.9999) length = 1;
    for (let pass = 0; pass < 6; pass++) {
      const x = focus.x + length * dx,
        y = focus.y + length * dy,
        z = focus.z + length * dz;
      const cell = this.cells.get(
        this.cellKey(Math.floor(x / cellSize), Math.floor(z / cellSize)),
      );
      if (!cell) break;
      let limit = length;
      for (const v of cell) {
        const invR = 1 / (v.radius + 4 * strength),
          invH = 1 / (v.height + 4 * strength);
        const ex = (x - v.x) * invR,
          ey = (y - v.y) * invH,
          ez = (z - v.z) * invR;
        if (ex * ex + ey * ey + ez * ez >= 1) continue;
        // From the lens, retreat along the arm to the near-side ellipsoid boundary.
        const vx = dx * invR,
          vy = dy * invH,
          vz = dz * invR;
        const a = vx * vx + vy * vy + vz * vz,
          b = ex * vx + ey * vy + ez * vz;
        const c = ex * ex + ey * ey + ez * ez - 1;
        const root = Math.sqrt(b * b - a * c);
        const front = length - (b + root) / a;
        const back = length + (root - b) / a;
        if (
          limit === length &&
          this.fraction < 1 &&
          (1 - back) * Math.sqrt(a) > 0.55
        ) {
          // The intended lens has cleared the whole crown. Cross its hidden
          // interior in one step, then ease the remaining distance in open air.
          limit = back + 0.001;
          break;
        }
        limit = Math.min(limit, Math.max(minimum, front - 0.001));
      }
      if (limit === length) break;
      length = limit;
    }
    this.fraction = length;
    eye.set(
      focus.x + length * dx,
      focus.y + length * dy,
      focus.z + length * dz,
    );
  }
}
