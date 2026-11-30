import { createVisualRandom } from "./random.ts";

export interface WakePoint { x: number; y: number; z: number }
export interface WakeEmitter extends WakePoint {
  yaw: number;
  speed: number;
}

const TAU = Math.PI * 2;
const GRID = 32;
const STRIDE = 13;
const X = 0, Y = 1, Z = 2, NX = 3, NZ = 4, AGE = 5, K = 6, R2 = 7;
const ANGLE = 8, FLOOR = 9, SPAN = 10, DRIFT = 11, REACH = 12;

type Ground = (x: number, z: number) => number;
type StampWriter = (x: number, z: number, directionX: number, directionZ: number, radius: number, amount: number) => void;

/** Bounded SoA-style ring of distance-spaced vortex pairs, with hashed XZ buckets. */
export class WakeTrail {
  private readonly channels: Float32Array[];
  private readonly heads = new Int32Array(GRID * GRID);
  private readonly next: Int32Array;
  private readonly previous = { x: 0, y: 0, z: 0 };
  private readonly cell: number;
  private random: () => number;
  private cursor = 0;
  private stored = 0;
  private carry = 0;
  private valid = false;
  readonly capacity: number;
  readonly life: number;
  readonly reach: number;
  private seed: number;

  constructor(
    capacity = 160,
    life = 5,
    reach = 5,
    seed = 62,
  ) {
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 4096 || !(life > 0 && reach > 0)
      || !Number.isFinite(life + reach))
      throw new RangeError("Invalid wake capacity or range");
    this.capacity = capacity;
    this.life = life;
    this.reach = reach;
    this.seed = seed;
    this.channels = Array.from({ length: STRIDE }, () => new Float32Array(capacity));
    this.next = new Int32Array(capacity);
    this.cell = reach;
    this.random = createVisualRandom(seed);
    this.reset(seed);
  }

  get size() { return this.stored; }

  reset(seed = this.seed) {
    this.cursor = this.stored = this.carry = 0;
    this.valid = false;
    this.heads.fill(-1);
    this.seed = seed;
    this.random = createVisualRandom(seed);
  }

  update(dt: number, emitter: WakeEmitter, ground: Ground, windX = 0, windZ = 0) {
    const c = this.channels;
    const { x, y, z, yaw, speed } = emitter;
    const last = this.previous, sx = x - last.x, sy = y - last.y, sz = z - last.z;
    const distance = Math.hypot(sx, sy, sz);
    if (this.valid && distance > this.reach * 4) this.reset();
    const damping = Math.exp(-dt * 0.63);
    this.heads.fill(-1);
    for (let rank = 0; rank < this.stored; rank++) {
      const i = (this.cursor - 1 - rank + this.capacity) % this.capacity;
      if ((c[AGE][i] += dt) >= this.life) {
        this.stored = rank;
        break;
      }
      c[K][i] *= damping;
      c[R2][i] += (0.18 + c[K][i] * 0.02) * dt;
      const floor = c[FLOOR][i], above = Math.max(0.15, c[Y][i] - floor);
      const pair = c[SPAN][i] * 2;
      const k = c[K][i], core = c[R2][i];
      const sinks = k * pair / (pair * pair + core);
      const image = k * 2 * above / (4 * above * above + core);
      c[SPAN][i] = Math.min(this.reach * 0.55, c[SPAN][i] + (image * 0.34 + 0.05) * dt);
      c[Y][i] = Math.max(floor + 0.16, c[Y][i] - sinks * Math.min(1, above * 0.65) * dt);
      const advection = c[DRIFT][i] * dt;
      c[X][i] += (windX * dt + c[NZ][i] * advection);
      c[Z][i] += (windZ * dt - c[NX][i] * advection);
      c[DRIFT][i] *= damping;
    }
    if (this.valid && distance > 0 && speed > 0.5) {
      const spacing = Math.max(0.52, Math.min(1.3, speed * 0.043));
      let travelled = Math.max(0, spacing - this.carry);
      const nx = Math.cos(yaw), nz = Math.sin(yaw);
      while (travelled <= distance) {
        const t = travelled / distance, i = this.cursor;
        c[X][i] = last.x + sx * t; c[Y][i] = last.y + sy * t; c[Z][i] = last.z + sz * t;
        c[NX][i] = nx; c[NZ][i] = nz; c[AGE][i] = 0;
        c[K][i] = (0.6 + 0.095 * speed) * (0.85 + this.random() * 0.3);
        c[R2][i] = 0.07; c[ANGLE][i] = this.random() * TAU; c[SPAN][i] = 0.44;
        c[FLOOR][i] = ground(c[X][i], c[Z][i]);
        c[DRIFT][i] = speed * 0.055;
        c[REACH][i] = this.reach * this.reach;
        this.cursor = (i + 1) % this.capacity;
        this.stored = Math.min(this.capacity, this.stored + 1);
        travelled += spacing;
      }
      this.carry = Math.max(0, spacing - (travelled - distance));
    }
    this.valid = true;
    last.x = x; last.y = y; last.z = z;
    for (let rank = 0; rank < this.stored; rank++) {
      const i = (this.cursor - 1 - rank + this.capacity) % this.capacity;
      const bucket = this.bucket(Math.floor(c[X][i] / this.cell), Math.floor(c[Z][i] / this.cell));
      this.next[i] = this.heads[bucket];
      this.heads[bucket] = i;
    }
  }

  private bucket(x: number, z: number) {
    return (x & (GRID - 1)) + (z & (GRID - 1)) * GRID;
  }

  /** Sum the two strongest nearby stations, even where the trail crosses itself. */
  sample(x: number, y: number, z: number, out: WakePoint) {
    const c = this.channels;
    const gx = Math.floor(x / this.cell), gz = Math.floor(z / this.cell);
    let first = -1, second = -1, high = 0, low = 0;
    for (let az = gz - 1; az <= gz + 1; az++) {
      for (let ax = gx - 1; ax <= gx + 1; ax++) {
        for (let i = this.heads[this.bucket(ax, az)]; i >= 0; i = this.next[i]) {
          const dx = x - c[X][i], dy = y - c[Y][i], dz = z - c[Z][i];
          const d2 = dx * dx + 0.44 * dy * dy + dz * dz;
          if (d2 >= c[REACH][i]) continue;
          const score = c[K][i] * (1 - d2 / c[REACH][i]) / (1 + d2);
          if (score > high) { second = first; low = high; first = i; high = score; }
          else if (score > low) { second = i; low = score; }
        }
      }
    }
    out.x = out.y = out.z = 0;
    if (first >= 0) this.swirl(first, x, y, z, 1, out);
    if (second >= 0) this.swirl(second, x, y, z, 0.45, out);
    return out;
  }

  private swirl(i: number, x: number, y: number, z: number, weight: number, out: WakePoint) {
    const c = this.channels;
    const nx = c[NX][i], nz = c[NZ][i], dx = x - c[X][i], dz = z - c[Z][i];
    const across = dx * nx + dz * nz, axial = dx * nz - dz * nx;
    const dy = y - c[Y][i], span = c[SPAN][i], core = c[R2][i];
    const image = y + c[Y][i] - 2 * c[FLOOR][i];
    const end = Math.max(0, 1 - (dx * dx + 0.44 * dy * dy + dz * dz) / c[REACH][i]);
    const k = c[K][i] * end * end * weight / (1 + axial * axial);
    let lateral = 0, vertical = 0;
    for (let sign = -1; sign <= 1; sign += 2) {
      const a = across - sign * span;
      const main = sign * k / (a * a + dy * dy + core);
      const mirror = sign * k / (a * a + image * image + core);
      lateral += -dy * main + image * mirror;
      vertical += a * (main - mirror);
    }
    const flutter = 0.1 * k * Math.sin(c[ANGLE][i] + c[AGE][i] * 5 + axial);
    out.x += nx * (lateral + flutter) + nz * c[DRIFT][i] * end;
    out.y += vertical;
    out.z += nz * (lateral + flutter) - nx * c[DRIFT][i] * end;
  }

  /** Raster consumers receive the ground projection of both outwash lobes. */
  visitGround(write: StampWriter) {
    const c = this.channels;
    for (let rank = 0; rank < this.stored; rank++) {
      const i = (this.cursor - 1 - rank + this.capacity) % this.capacity;
      const height = c[Y][i] - c[FLOOR][i], reach = 1 - height / this.reach;
      if (reach <= 0) continue;
      const radius = Math.min(this.reach, 0.85 + c[SPAN][i] + height * 0.28);
      const amount = c[K][i] * reach * reach;
      for (let sign = -1; sign <= 1; sign += 2) {
        const nx = c[NX][i] * sign, nz = c[NZ][i] * sign;
        write(c[X][i] + nx * c[SPAN][i], c[Z][i] + nz * c[SPAN][i], nx, nz, radius, amount);
      }
    }
  }
}
