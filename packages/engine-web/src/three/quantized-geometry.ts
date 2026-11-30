import { Box3, BufferAttribute, BufferGeometry, InterleavedBuffer, InterleavedBufferAttribute, Vector3 } from "three";
import type { QuantizedMesh } from "../mesh-quantization.ts";

/** GPU views share the packed buffer. Position decode is a mesh translation and scale. */
export function quantizedGeometry(mesh: QuantizedMesh) {
  const position = new InterleavedBuffer(mesh.positions, 4);
  const normal = new InterleavedBuffer(mesh.normals, 4);
  const geometry = new BufferGeometry()
    .setAttribute("position", new InterleavedBufferAttribute(position, 3, 0, false))
    .setAttribute("aMaterialWind", new InterleavedBufferAttribute(position, 1, 3, false))
    .setAttribute("normal", new InterleavedBufferAttribute(normal, 3, 0, true))
    .setAttribute("aAO", new InterleavedBufferAttribute(normal, 1, 3, true))
    .setAttribute("aPackedUv", new BufferAttribute(mesh.uv, 2))
    .setAttribute("color", new BufferAttribute(mesh.colors, 4, true))
    .setIndex(new BufferAttribute(mesh.indices, 1));
  const limit = new Vector3(32767, 32767, 32767);
  geometry.boundingBox = new Box3(limit.clone().negate(), limit);
  geometry.computeBoundingSphere();
  return geometry;
}
