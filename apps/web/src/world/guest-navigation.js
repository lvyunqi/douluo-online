const CELL = 1600;
const RADIUS = 32;
const MIN_X = -16537500, MAX_X = 18112500;
const MIN_Z = -16605000, MAX_Z = 29295000;
// Offset fits the maximum cell index of either axis and avoids string keys.
const key = (x, z) => x * 65536 + z;
const cell = (value) => Math.floor(value / CELL);
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export class GuestNavigation {
  #grid = new Map();

  constructor(buffers) {
    for (const buffer of buffers) {
      const view = new DataView(buffer);
      if (view.getUint32(0) !== 0x444c5731 || view.byteLength !== 8 + 16 * view.getUint32(4, true))
        throw new Error("Invalid navigation walls");
      for (let at = 8; at < view.byteLength; at += 16) {
        const x = view.getInt32(at, true), z = view.getInt32(at + 4, true);
        const halfX = view.getUint16(at + 8, true), halfZ = view.getUint16(at + 10, true);
        const yaw = view.getFloat32(at + 12, true);
        const cos = Math.cos(yaw), sin = Math.sin(yaw);
        const ex = Math.ceil(RADIUS + (halfZ ? halfX * Math.abs(cos) + halfZ * Math.abs(sin) : halfX));
        const ez = Math.ceil(RADIUS + (halfZ ? halfX * Math.abs(sin) + halfZ * Math.abs(cos) : halfX));
        const wall = { x, z, halfX, halfZ, cos, sin };
        for (let i = cell(x - ex); i <= cell(x + ex); i++) {
          for (let j = cell(z - ez); j <= cell(z + ez); j++) {
            const index = key(i, j);
            const walls = this.#grid.get(index);
            if (walls) walls.push(wall);
            else this.#grid.set(index, [wall]);
          }
        }
      }
    }
  }

  free(x, z) {
    const walls = this.#grid.get(key(cell(x), cell(z)));
    if (!walls) return true;
    for (const wall of walls) {
      const dx = x - wall.x, dz = z - wall.z;
      if (wall.halfZ === 0) {
        if (dx * dx + dz * dz < (wall.halfX + RADIUS) ** 2) return false;
      } else {
        const u = Math.max(0, Math.abs(dx * wall.cos - dz * wall.sin) - wall.halfX);
        const v = Math.max(0, Math.abs(dx * wall.sin + dz * wall.cos) - wall.halfZ);
        if (u * u + v * v < RADIUS * RADIUS) return false;
      }
    }
    return true;
  }

  advance(point, dx, dz) {
    const x = clamp(point.x + dx, MIN_X, MAX_X);
    const z = clamp(point.z + dz, MIN_Z, MAX_Z);
    if (this.free(x, z)) {
      point.x = x;
      point.z = z;
    } else if (dx && this.free(x, point.z)) point.x = x;
    else if (dz && this.free(point.x, z)) point.z = z;
  }
}

export async function loadGuestNavigation() {
  const buffers = await Promise.all([
    new URL("../../../../crates/east-gate/map/majo-walls.bin", import.meta.url),
    new URL("../../../../crates/east-gate/map/district-walls.bin", import.meta.url),
  ].map(async (url) => {
    const response = await fetch(url);
    if (!response.ok) throw new Error("Navigation walls could not be loaded");
    return response.arrayBuffer();
  }));
  return new GuestNavigation(buffers);
}
