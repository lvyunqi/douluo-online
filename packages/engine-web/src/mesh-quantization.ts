export interface MeshSource {
  position: ArrayLike<number>;
  normal: ArrayLike<number>;
  uv: ArrayLike<number>;
  color?: ArrayLike<number>;
  ao?: ArrayLike<number>;
  material?: ArrayLike<number>;
  wind?: ArrayLike<number>;
  lodIndices: readonly ArrayLike<number>[];
}

export interface QuantizedMesh {
  center: [number, number, number];
  extent: [number, number, number];
  positions: Int16Array;
  normals: Int8Array;
  uv: Int16Array;
  colors: Uint8Array;
  indices: Uint16Array | Uint32Array;
  lodCounts: Uint32Array;
  buffer: ArrayBuffer;
}

export interface QuantizedMeshLayout {
  vertices: number;
  center: QuantizedMesh["center"];
  extent: QuantizedMesh["extent"];
  lodCounts: ArrayLike<number>;
}

const roundClamp = (value: number, low: number, high: number) => Math.round(Math.max(low, Math.min(high, value)));
const indexType = (vertices: number) => vertices <= 65536 ? Uint16Array : Uint32Array;

function meshStreams(buffer: ArrayBuffer, n: number, count: number) {
  const Index = indexType(n);
  return {
    positions: new Int16Array(buffer, 0, 4 * n), normals: new Int8Array(buffer, 8 * n, 4 * n),
    uv: new Int16Array(buffer, 12 * n, 2 * n), colors: new Uint8Array(buffer, 16 * n, 4 * n),
    indices: new Index(buffer, 20 * n, count),
  };
}

/** View an offline-packed little-endian mesh on a little-endian browser or Node host. */
export function viewQuantizedMesh(buffer: ArrayBuffer, layout: QuantizedMeshLayout): QuantizedMesh {
  const n = layout.vertices, levels = Array.from(layout.lodCounts);
  const Index = indexType(n);
  const count = levels.at(-1) ?? 0;
  if (!Number.isSafeInteger(n) || n < 1 || !levels.length
    || !layout.center.every(Number.isFinite) || !layout.extent.every((v) => Number.isFinite(v) && v > 0)
    || levels.some((v, i) => !Number.isSafeInteger(v) || v < (levels[i - 1] ?? 0) || v % 3 !== 0)
    || buffer.byteLength !== n * 20 + count * Index.BYTES_PER_ELEMENT)
    throw new RangeError("Invalid packed mesh layout");
  return {
    center: [...layout.center], extent: [...layout.extent],
    ...meshStreams(buffer, n, count), lodCounts: Uint32Array.from(levels), buffer,
  };
}

/** Contiguous transferable mesh data. 20 bytes per vertex plus indices. */
export function packQuantizedMesh(source: MeshSource): QuantizedMesh {
  const n = source.position.length / 3;
  if (!Number.isInteger(n) || n <= 0 || source.normal.length !== n * 3
    || source.uv.length !== n * 2 || (source.color && source.color.length !== n * 4)
    || [source.ao, source.material, source.wind].some((array) => array && array.length !== n)
    || !source.lodIndices.length)
    throw new RangeError("Invalid mesh streams");
  const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n * 3; i++) {
    const value = source.position[i], axis = i % 3;
    if (!Number.isFinite(value)) throw new RangeError("Mesh position must be finite");
    low[axis] = Math.min(low[axis], value);
    high[axis] = Math.max(high[axis], value);
  }
  const center: QuantizedMesh["center"] = [0, 0, 0], extent: QuantizedMesh["extent"] = [0, 0, 0];
  for (let axis = 0; axis < 3; axis++) {
    center[axis] = (low[axis] + high[axis]) / 2;
    extent[axis] = Math.max((high[axis] - low[axis]) / 2, 1e-6);
  }
  const indexCount = source.lodIndices.reduce((sum, level) => sum + level.length, 0);
  const Index = indexType(n);
  const buffer = new ArrayBuffer(n * 20 + indexCount * Index.BYTES_PER_ELEMENT);
  const streams = meshStreams(buffer, n, indexCount);
  const { positions, normals, uv, colors, indices } = streams;
  for (let i = 0; i < n; i++) {
    for (let axis = 0; axis < 3; axis++) {
      const value = source.position[i * 3 + axis];
      positions[i * 4 + axis] = roundClamp((value - center[axis]) * 32767 / extent[axis], -32767, 32767);
      normals[i * 4 + axis] = roundClamp(source.normal[i * 3 + axis] * 127, -127, 127);
    }
    positions[4 * i + 3] = roundClamp(source.material?.[i] ?? 0, 0, 31)
      + 32 * roundClamp((source.wind?.[i] ?? 0) * 31, 0, 31);
    normals[4 * i + 3] = roundClamp((source.ao?.[i] ?? 1) * 127, 0, 127);
    uv[2 * i] = roundClamp(source.uv[2 * i] * 256, -32767, 32767);
    uv[2 * i + 1] = roundClamp(source.uv[2 * i + 1] * 256, -32767, 32767);
    for (let channel = 0; channel < 4; channel++)
      colors[4 * i + channel] = roundClamp((source.color?.[4 * i + channel] ?? 1) * 255, 0, 255);
  }
  const lodCounts = new Uint32Array(source.lodIndices.length);
  let write = 0;
  source.lodIndices.forEach((level, i) => {
    if (level.length % 3 !== 0) throw new RangeError("Expected triangle index groups");
    for (let j = 0; j < level.length; j++) {
      const index = level[j];
      if (!Number.isInteger(index) || index < 0 || index >= n) throw new RangeError("Index outside mesh");
      indices[write++] = index;
    }
    lodCounts[i] = write;
  });
  return { center, extent, ...streams, lodCounts, buffer };
}
