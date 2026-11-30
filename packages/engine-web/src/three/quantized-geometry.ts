import { Box3, BufferAttribute, BufferGeometry, InterleavedBuffer, InterleavedBufferAttribute, Vector3 } from "three";
import type { QuantizedMesh } from "../mesh-quantization.ts";

/** Normals in the file are in source space. Three applies the inverse transpose
 * of the position decode scale, so anisotropic chunks need matching local normals. */
export function quantizedGeometry(mesh: QuantizedMesh) {
  const position = new InterleavedBuffer(mesh.positions, 4);
  const normal = new InterleavedBuffer(mesh.normals, 4);
  let surfaceNormal: InterleavedBufferAttribute | BufferAttribute =
    new InterleavedBufferAttribute(normal, 3, 0, true);
  const [x, y, z] = mesh.extent;
  if (x !== y || y !== z) {
    const count = mesh.normals.length / 4;
    const decoded = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      decoded[i * 3] = mesh.normals[i * 4] * x;
      decoded[i * 3 + 1] = mesh.normals[i * 4 + 1] * y;
      decoded[i * 3 + 2] = mesh.normals[i * 4 + 2] * z;
    }
    surfaceNormal = new BufferAttribute(decoded, 3);
  }
  const geometry = new BufferGeometry()
    .setAttribute("position", new InterleavedBufferAttribute(position, 3, 0, false))
    .setAttribute("aMaterialWind", new InterleavedBufferAttribute(position, 1, 3, false))
    .setAttribute("normal", surfaceNormal)
    .setAttribute("aAO", new InterleavedBufferAttribute(normal, 1, 3, true))
    .setAttribute("aPackedUv", new BufferAttribute(mesh.uv, 2))
    .setAttribute("color", new BufferAttribute(mesh.colors, 4, true))
    .setIndex(new BufferAttribute(mesh.indices, 1));
  const limit = new Vector3(32767, 32767, 32767);
  geometry.boundingBox = new Box3(limit.clone().negate(), limit);
  geometry.computeBoundingSphere();
  return geometry;
}
