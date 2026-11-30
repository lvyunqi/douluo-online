/** Bounded surface cells for effects that consume a finite local supply. */
export class SurfaceStock {
  readonly remaining: Uint8Array;
  private readonly capacity: Uint8Array;
  private readonly stock: Uint8Array;
  private dirty = false;
  readonly size: number;
  readonly cellWidth: number;
  readonly x0: number;
  readonly z0: number;

  constructor(size: number, cellWidth: number, x0: number, z0: number) {
    if (!Number.isInteger(size) || size < 1 || size > 1024 || !(cellWidth > 0)
      || ![x0, z0, cellWidth].every(Number.isFinite)) throw new RangeError("Invalid surface grid");
    this.remaining = new Uint8Array(size * size);
    this.size = size;
    this.cellWidth = cellWidth;
    this.x0 = x0;
    this.z0 = z0;
    this.capacity = new Uint8Array(size * size);
    this.stock = new Uint8Array(size * size);
  }

  private cell(x: number, z: number) {
    const i = Math.floor((x - this.x0) / this.cellWidth);
    const j = Math.floor((z - this.z0) / this.cellWidth);
    return i >= 0 && i < this.size && j >= 0 && j < this.size ? j * this.size + i : -1;
  }

  seed(x: number, z: number, units: number) {
    const i = this.cell(x, z);
    if (i < 0 || !Number.isInteger(units) || units <= 0) return;
    const total = Math.min(255, this.capacity[i] + units);
    this.stock[i] += total - this.capacity[i];
    this.capacity[i] = total;
    this.remaining[i] = Math.round(this.stock[i] * 255 / total);
    this.dirty = true;
  }

  take(x: number, z: number) {
    const i = this.cell(x, z);
    if (i < 0 || this.stock[i] === 0) return false;
    this.remaining[i] = Math.round(--this.stock[i] * 255 / this.capacity[i]);
    this.dirty = true;
    return true;
  }

  reset() {
    this.stock.set(this.capacity);
    for (let i = 0; i < this.stock.length; i++) this.remaining[i] = this.stock[i] ? 255 : 0;
    this.dirty = true;
  }

  consumeDirty() {
    const changed = this.dirty;
    this.dirty = false;
    return changed;
  }
}
