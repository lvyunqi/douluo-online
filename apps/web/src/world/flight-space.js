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
    if (v.byteLength < 24 || v.getUint32(0) !== 0x444c4631) throw Error("无效的飞行地图");
    this.x = v.getInt32(4, true);
    this.z = v.getInt32(8, true);
    this.cols = v.getUint16(12, true);
    this.rows = v.getUint16(14, true);
    this.step = v.getUint16(16, true);
    this.sea = v.getInt16(18, true);
    const length = this.cols * this.rows;
    if (this.cols < 2 || this.rows < 2 || !this.step ||
      v.byteLength !== 24 + length * 2 + 28 * v.getUint32(20, true)) throw Error("飞行地图长度不匹配");
    this.samples = new Int16Array(length);
    for (let i = 0; i < length; i++) this.samples[i] = v.getInt16(24 + i * 2, true);
    this.cells = new Map();
    for (let at = 24 + length * 2; at < v.byteLength; at += 28) {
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
    const u = x - this.x, v = z - this.z;
    return u >= 0 && v >= 0 && u < (this.cols - 1) * this.step && v < (this.rows - 1) * this.step;
  }

  terrain(x, z) {
    const u = (x - this.x) / this.step, v = (z - this.z) / this.step;
    const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
    const k = j * this.cols + i, h = this.samples;
    const height = (h[k] * (1 - a) + h[k + 1] * a) * (1 - b) +
      (h[k + this.cols] * (1 - a) + h[k + this.cols + 1] * a) * b;
    return Math.floor(height + .5);
  }

  surface(x, z, y) {
    let ground = Math.max(this.sea, this.terrain(x, z));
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

const cell = (x) => Math.floor(x / BUCKET);
function inside(s, x, z, radius) {
  const dx = x - s.x, dz = z - s.z;
  if (!s.hz) return dx * dx + dz * dz < (s.hx + radius) ** 2;
  const u = Math.max(0, Math.abs(dx * s.cos - dz * s.sin) - s.hx);
  const v = Math.max(0, Math.abs(dx * s.sin + dz * s.cos) - s.hz);
  return radius ? u * u + v * v < radius * radius : u === 0 && v === 0;
}
