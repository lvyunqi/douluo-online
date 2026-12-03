import { WORLD_X, WORLD_Z } from "./guest-navigation.js";

const BUCKET = 1600;
export const FLIGHT_BODY_RADIUS = 20;
export const FLIGHT_BODY_HEIGHT = 194;
const NO_SOLIDS = [];
const COLLISION_SEARCH_STEPS = 8;
const COLLISION_SKIN = 1;

export const FLIGHT_MOVE_CLEAR = 0;
export const FLIGHT_MOVE_SLID = 1;
export const FLIGHT_MOVE_BLOCKED = 2;

let loading;

export function loadFlightSpace() {
  if (!loading) {
    loading = loadInWorker().catch((error) => {
      loading = undefined;
      throw error;
    });
  }
  return loading;
}

function loadInWorker() {
  if (typeof Worker === "undefined") return readFlightSpace();
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./flight-space.worker.js", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }) => {
      worker.terminate();
      if (data.error) reject(new Error(data.error));
      else resolve(Object.assign(Object.create(FlightSpace.prototype), data.space));
    };
    worker.onerror = (event) => {
      worker.terminate();
      reject(new Error(event.message || "飞行地图准备失败"));
    };
    worker.onmessageerror = () => {
      worker.terminate();
      reject(new Error("飞行地图数据传输失败"));
    };
  });
}

export async function readFlightSpace() {
  const response = await fetch(new URL("../../../../crates/east-gate/map/flight.bin", import.meta.url));
  if (!response.ok) throw Error(`飞行地图 HTTP ${response.status}`);
  return new FlightSpace(await response.arrayBuffer());
}

export class FlightSpace {
  constructor(buffer) {
    const v = new DataView(buffer);
    if (v.byteLength < 12 || v.getUint32(0) !== 0x444c4632) throw Error("无效的飞行地图");
    const count = v.getUint16(4, true), solids = v.getUint32(8, true);
    this.sea = v.getInt16(6, true);
    this.layers = [];
    let at = 12;
    for (let n = 0; n < count; n++) {
      const x = v.getInt32(at, true), z = v.getInt32(at + 4, true);
      const cols = v.getUint16(at + 8, true), rows = v.getUint16(at + 10, true);
      const step = v.getUint16(at + 12, true), unit = v.getUint16(at + 14, true);
      const fade = v.getUint16(at + 16, true), length = cols * rows;
      at += 20;
      if (cols < 2 || rows < 2 || !step || !unit || at + length * 2 > v.byteLength)
        throw Error("无效的飞行高度层");
      const samples = new Int16Array(length), bytes = new Uint8Array(buffer, at, length * 2);
      for (let j = 0, k = 0; j < rows; j++) {
        let left = 0, corner = 0;
        for (let i = 0; i < cols; i++, k++) {
          const above = j ? samples[k - cols] : 0;
          samples[k] = (bytes[k] | bytes[k + length] << 8) + left + above - corner;
          left = samples[k];
          corner = above;
        }
      }
      this.layers.push({ x, z, cols, step, unit, fade, samples, width: (cols - 1) * step, depth: (rows - 1) * step });
      at += length * 2;
    }
    if (!count || v.byteLength !== at + 28 * solids) throw Error("飞行地图长度不匹配");
    this.cells = new Map();
    for (; at < v.byteLength; at += 28) {
      const x = v.getInt32(at, true), z = v.getInt32(at + 4, true);
      const hx = v.getUint16(at + 8, true), hz = v.getUint16(at + 10, true);
      const yaw = v.getFloat32(at + 12, true), cos = Math.cos(yaw), sin = Math.sin(yaw);
      const shape = { x, z, hx, hz, cos, sin, low: v.getInt32(at + 16, true),
        high: v.getInt32(at + 20, true), slab: !!v.getUint8(at + 24) };
      const extent = Math.ceil(Math.hypot(hx, hz)) + FLIGHT_BODY_RADIUS + 50;
      for (let i = cell(x - extent); i <= cell(x + extent); i++) {
        for (let j = cell(z - extent); j <= cell(z + extent); j++) {
          const key = i * 65536 + j;
          const shapes = this.cells.get(key);
          if (shapes) shapes.push(shape);
          else this.cells.set(key, [shape]);
        }
      }
    }
  }

  contains(x, z) {
    return x >= WORLD_X[0] && x <= WORLD_X[1] && z >= WORLD_Z[0] && z <= WORLD_Z[1];
  }

  terrain(x, z) {
    let height = this.sea;
    for (const layer of this.layers) {
      const u = x - layer.x, v = z - layer.z;
      const edge = Math.min(u, v, layer.width - u, layer.depth - v);
      if (edge < 0 || (edge === 0 && layer.fade)) continue;
      const sample = heightAt(layer, u, v);
      if (edge >= layer.fade) height = sample;
      else {
        const t = edge / layer.fade;
        height += (sample - height) * t * t * (3 - 2 * t);
      }
    }
    return Math.floor(height + .5);
  }

  launch(x, z) {
    const ground = this.terrain(x, z);
    // Walkers can stand on a shallow deck even when the terrain under it is wet.
    const floor = this.surface(x, z, Math.max(ground + 55, this.sea + 250), ground);
    return floor > this.sea ? floor : ground;
  }

  surface(x, z, y, terrain = this.terrain(x, z)) {
    let ground = Math.max(this.sea, terrain);
    for (const s of this.cells.get(cell(x) * 65536 + cell(z)) ?? NO_SOLIDS) {
      if (s.slab && s.high <= y + 15 && s.high > ground && inside(s, x, z, 0)) ground = s.high;
    }
    return ground;
  }

  clear(x, z, y) {
    for (const s of this.cells.get(cell(x) * 65536 + cell(z)) ?? NO_SOLIDS) {
      if (y < s.high && y + FLIGHT_BODY_HEIGHT > s.low && inside(s, x, z, FLIGHT_BODY_RADIUS)) return false;
    }
    return true;
  }

  resolveMove(out, x, z, dx, dz, y0, y1) {
    let px = x, pz = z, py = y0;
    let rx = dx, rz = dz, ry = y1 - y0;
    let slid = false;
    out[2] = out[3] = 0;

    for (let collision = 0; collision < 3; collision++) {
      if (clearSegment(this, px, pz, py, rx, rz, ry, 1)) {
        out[0] = px + rx;
        out[1] = pz + rz;
        return slid ? FLIGHT_MOVE_SLID : FLIGHT_MOVE_CLEAR;
      }

      let safe = 0, blocked = 1;
      for (let i = 0; i < COLLISION_SEARCH_STEPS; i++) {
        const middle = (safe + blocked) * 0.5;
        if (clearSegment(this, px, pz, py, rx, rz, ry, middle)) safe = middle;
        else blocked = middle;
      }

      const startX = px, startZ = pz, startY = py;
      const segmentX = rx, segmentZ = rz, segmentY = ry;
      const length = Math.hypot(rx, rz);
      const travel = Math.max(0, safe - COLLISION_SKIN / Math.max(length, 1));
      px += rx * travel;
      pz += rz * travel;
      py += ry * travel;
      rx *= 1 - travel;
      rz *= 1 - travel;
      ry = y1 - py;

      if (!collisionNormal(this, startX, startZ, startY, segmentX, segmentZ, blocked, segmentY, out)) break;
      const into = rx * out[2] + rz * out[3];
      if (into >= -1e-6) break;
      rx -= into * out[2];
      rz -= into * out[3];
      if (rx * rx + rz * rz < 0.01) break;
      slid = true;
    }

    out[0] = px;
    out[1] = pz;
    return slid ? FLIGHT_MOVE_SLID : FLIGHT_MOVE_BLOCKED;
  }
}

function heightAt({ cols, width, depth, step, unit, samples: h }, u, v) {
  const a = u / step, b = v / step;
  const i = Math.min(Math.floor(a), width / step - 1), j = Math.min(Math.floor(b), depth / step - 1);
  const s = a - i, t = b - j, k = j * cols + i;
  return unit * ((h[k] * (1 - s) + h[k + 1] * s) * (1 - t) +
    (h[k + cols] * (1 - s) + h[k + cols + 1] * s) * t);
}

const cell = (x) => Math.floor(x / BUCKET);

function clearSegment(space, x, z, y, dx, dz, dy, fraction) {
  const middle = fraction * 0.5;
  const mx = x + dx * middle, mz = z + dz * middle;
  const ex = x + dx * fraction, ez = z + dz * fraction;
  return space.contains(mx, mz) && space.contains(ex, ez) &&
    space.clear(mx, mz, y + dy * middle) && space.clear(ex, ez, y + dy * fraction);
}

function collisionNormal(space, x, z, y, dx, dz, fraction, dy, out) {
  const middle = fraction * 0.5;
  const mx = x + dx * middle, mz = z + dz * middle;
  if (!space.clear(mx, mz, y + dy * middle) &&
      normalAt(space, mx, mz, y + dy * middle, dx, dz, out)) return true;
  const ex = x + dx * fraction, ez = z + dz * fraction;
  return !space.clear(ex, ez, y + dy * fraction) &&
    normalAt(space, ex, ez, y + dy * fraction, dx, dz, out);
}

function normalAt(space, x, z, y, dx, dz, out) {
  let found = false, best = Infinity;
  const solids = space.cells.get(cell(x) * 65536 + cell(z)) ?? NO_SOLIDS;
  for (const s of solids) {
    if (!(y < s.high && y + FLIGHT_BODY_HEIGHT > s.low) || !inside(s, x, z, FLIGHT_BODY_RADIUS)) continue;
    const ox = x - s.x, oz = z - s.z;
    let nx, nz;
    if (!s.hz) {
      const length = Math.hypot(ox, oz);
      if (length < 1e-6) continue;
      nx = ox / length;
      nz = oz / length;
    } else {
      const a = ox * s.cos - oz * s.sin;
      const b = ox * s.sin + oz * s.cos;
      const qx = Math.max(-s.hx, Math.min(s.hx, a));
      const qz = Math.max(-s.hz, Math.min(s.hz, b));
      nx = a - qx;
      nz = b - qz;
      const length = Math.hypot(nx, nz);
      if (length < 1e-6) {
        if (s.hx - Math.abs(a) <= s.hz - Math.abs(b)) {
          nx = Math.sign(a) || Math.sign(-(dx * s.cos - dz * s.sin)) || 1;
          nz = 0;
        } else {
          nx = 0;
          nz = Math.sign(b) || Math.sign(-(dx * s.sin + dz * s.cos)) || 1;
        }
      } else {
        nx /= length;
        nz /= length;
      }
      const localX = nx;
      nx = localX * s.cos + nz * s.sin;
      nz = -localX * s.sin + nz * s.cos;
    }
    const into = dx * nx + dz * nz;
    if (into < best) {
      best = into;
      out[2] = nx;
      out[3] = nz;
      found = true;
    }
  }
  return found;
}

function inside(s, x, z, radius) {
  const dx = x - s.x, dz = z - s.z;
  if (!s.hz) return dx * dx + dz * dz < (s.hx + radius) ** 2;
  const u = Math.max(0, Math.abs(dx * s.cos - dz * s.sin) - s.hx);
  const v = Math.max(0, Math.abs(dx * s.sin + dz * s.cos) - s.hz);
  return radius ? u * u + v * v < radius * radius : u === 0 && v === 0;
}
