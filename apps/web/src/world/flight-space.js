import { WORLD_X, WORLD_Z } from "./guest-navigation.js";

const BUCKET = 1600;
const RADIUS = 34;
const HEIGHT = 172;
const NO_SOLIDS = [];

export async function loadFlightSpace() {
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
      const extent = Math.ceil(Math.hypot(hx, hz)) + RADIUS + 50;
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
      if (y < s.high && y + HEIGHT > s.low && inside(s, x, z, RADIUS)) return false;
    }
    return true;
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
function inside(s, x, z, radius) {
  const dx = x - s.x, dz = z - s.z;
  if (!s.hz) return dx * dx + dz * dz < (s.hx + radius) ** 2;
  const u = Math.max(0, Math.abs(dx * s.cos - dz * s.sin) - s.hx);
  const v = Math.max(0, Math.abs(dx * s.sin + dz * s.cos) - s.hz);
  return radius ? u * u + v * v < radius * radius : u === 0 && v === 0;
}
