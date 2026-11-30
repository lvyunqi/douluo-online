import { smoothstep } from "./math.ts";

export interface TerrainPosition { x: number; y: number; z: number }
export interface TerrainTile {
  readonly x: number;
  readonly z: number;
  readonly size: number;
  readonly minY: number;
  readonly maxY: number;
  /** West, east, north, south, in that order. */
  stitch: number;
  hold: number;
}

class Tile implements TerrainTile {
  children?: readonly Tile[];
  split = false;
  stitch = 0;
  hold = 0;
  readonly x: number;
  readonly z: number;
  readonly size: number;
  readonly minY: number;
  readonly maxY: number;

  constructor(x: number, z: number, size: number, minY: number, maxY: number) {
    this.x = x;
    this.z = z;
    this.size = size;
    this.minY = minY;
    this.maxY = maxY;
  }
}

export class QuantizedHeightfield {
  readonly heights: Uint16Array;
  readonly base: number;
  readonly scale: number;
  readonly cells: number;
  readonly origin: readonly [number, number];
  readonly spacing: number;

  constructor(
    cells: number,
    origin: readonly [number, number],
    spacing: number,
    height: (x: number, z: number) => number,
  ) {
    if (!Number.isInteger(cells) || cells < 1 || cells > 512 || (cells & (cells - 1)) !== 0
      || !origin.every(Number.isFinite) || !(spacing > 0) || !Number.isFinite(spacing))
      throw new RangeError("Expected a finite power-of-two height grid up to 512 cells");
    this.cells = cells;
    this.origin = [origin[0], origin[1]];
    this.spacing = spacing;
    const n = cells + 1;
    const samples = new Float64Array(n * n);
    let lo = Infinity, hi = -Infinity;
    for (let z = 0; z < n; z++) {
      for (let x = 0; x < n; x++) {
        const y = height(origin[0] + x * spacing, origin[1] + z * spacing);
        if (!Number.isFinite(y)) throw new RangeError("Expected a finite height sample");
        samples[z * n + x] = y;
        lo = Math.min(lo, y);
        hi = Math.max(hi, y);
      }
    }
    this.base = Math.fround(lo);
    this.scale = Math.fround((hi - lo) / 65535);
    this.heights = Uint16Array.from(samples,
      (value) => this.scale === 0 ? 0 : Math.min(65535, Math.max(0, Math.round((value - this.base) / this.scale))));
  }

  at(x: number, z: number) {
    return this.base + this.scale * this.heights[z * (this.cells + 1) + x];
  }

  sample(x: number, z: number) {
    const last = this.cells;
    const u = Math.min(last, Math.max(0, (x - this.origin[0]) / this.spacing));
    const v = Math.min(last, Math.max(0, (z - this.origin[1]) / this.spacing));
    const i = Math.min(last - 1, Math.floor(u)), j = Math.min(last - 1, Math.floor(v));
    const dx = u - i, dz = v - j;
    const a = this.at(i, j), b = this.at(i + 1, j), c = this.at(i, j + 1), d = this.at(i + 1, j + 1);
    return (a + (b - a) * dx) * (1 - dz) + (c + (d - c) * dx) * dz;
  }
}

/** Quadtree selection, 2:1 balancing and seam flags. Coordinates on tiles are grid cells. */
export class TerrainLod {
  private readonly root: Tile;
  private readonly selected: Tile[] = [];
  private readonly visible: Tile[] = [];
  readonly field: QuantizedHeightfield;
  readonly leaf: number;
  readonly distanceFactor: number;

  constructor(
    field: QuantizedHeightfield,
    leaf: number,
    distanceFactor = 1.6,
  ) {
    if (!Number.isInteger(leaf) || leaf < 2 || leaf > field.cells || (leaf & (leaf - 1)) !== 0
      || !Number.isFinite(distanceFactor) || distanceFactor <= 0)
      throw new RangeError("Expected a power-of-two terrain leaf and positive distance factor");
    this.field = field;
    this.leaf = leaf;
    this.distanceFactor = distanceFactor;
    this.root = this.create(0, 0, field.cells);
  }

  private create(x: number, z: number, size: number): Tile {
    if (size === this.leaf) {
      let low = Infinity, high = -Infinity;
      for (let j = z; j <= z + size; j++) {
        for (let i = x; i <= x + size; i++) {
          const y = this.field.at(i, j);
          low = Math.min(low, y);
          high = Math.max(high, y);
        }
      }
      return new Tile(x, z, size, low, high);
    }
    const half = size / 2;
    const children = [this.create(x, z, half), this.create(x + half, z, half),
      this.create(x, z + half, half), this.create(x + half, z + half, half)];
    const result = new Tile(x, z, size,
      Math.min(...children.map((tile) => tile.minY)), Math.max(...children.map((tile) => tile.maxY)));
    result.children = children;
    return result;
  }

  select(camera: TerrainPosition, isVisible?: (tile: TerrainTile) => boolean): readonly TerrainTile[] {
    const { spacing, origin } = this.field;
    const x = (camera.x - origin[0]) / spacing, z = (camera.z - origin[1]) / spacing;
    this.choose(this.root, x, camera.y, z, this.distanceFactor);
    this.selected.length = 0;
    this.collect(this.root);
    for (let i = 0; i < this.selected.length; i++) {
      const tile = this.selected[i];
      if (tile.split) continue;
      const half = tile.size / 2;
      for (let edge = 0; edge < 4; edge++) {
        const neighbor = this.neighbor(tile, edge, half);
        if (neighbor && neighbor.size > tile.size * 2 && neighbor.children) {
          neighbor.split = true;
          for (const child of neighbor.children) {
            child.split = false;
            this.selected.push(child);
          }
          this.selected.push(tile);
        }
      }
    }
    this.visible.length = 0;
    this.collectVisible(this.root, isVisible);
    return this.visible;
  }

  private choose(tile: Tile, x: number, y: number, z: number, factor: number) {
    const dx = Math.max(0, tile.x - x, x - tile.x - tile.size);
    const dz = Math.max(0, tile.z - z, z - tile.z - tile.size);
    const dy = Math.max(0, tile.minY - y, y - tile.maxY) / this.field.spacing;
    tile.split = !!tile.children && dx * dx + dy * dy + dz * dz < (tile.size * factor) ** 2;
    if (tile.split) for (const child of tile.children!) this.choose(child, x, y, z, factor);
  }

  private collect(tile: Tile) {
    if (tile.split) for (const child of tile.children!) this.collect(child);
    else this.selected.push(tile);
  }

  private find(x: number, z: number) {
    let tile = this.root;
    if (x < 0 || z < 0 || x >= tile.size || z >= tile.size) return;
    while (tile.split) {
      const half = tile.size / 2;
      const child = Number(x >= tile.x + half) + 2 * Number(z >= tile.z + half);
      tile = tile.children![child];
    }
    return tile;
  }

  private neighbor(tile: Tile, edge: number, along: number) {
    if (edge < 2)
      return this.find(tile.x + (edge === 0 ? -0.5 : tile.size + 0.5), tile.z + along);
    return this.find(tile.x + along, tile.z + (edge === 2 ? -0.5 : tile.size + 0.5));
  }

  private collectVisible(tile: Tile, isVisible?: (tile: TerrainTile) => boolean) {
    if (isVisible && !isVisible(tile)) return;
    if (tile.split) {
      for (const child of tile.children!) this.collectVisible(child, isVisible);
      return;
    }
    tile.stitch = tile.hold = 0;
    for (let side = 0; side < 4; side++) {
      const a = this.neighbor(tile, side, tile.size * 0.25);
      const b = this.neighbor(tile, side, tile.size * 0.75);
      if (a && a.size > tile.size) tile.stitch |= 1 << side;
      if ((a && a.size < tile.size) || (b && b.size < tile.size)) tile.hold |= 1 << side;
    }
    this.visible.push(tile);
  }
}

/** Stable hashed candidates and approximately constant world-space cover across distance. */
export function vegetationLod(distance: number, reference: number, rank: number, coverage = 1) {
  const ratio = Math.max(1, distance / reference);
  const size = ratio ** 0.75;
  const keep = Math.min(1, coverage / (size * size));
  return smoothstep(0, keep * 0.32 + 1e-6, keep - rank) * size;
}
