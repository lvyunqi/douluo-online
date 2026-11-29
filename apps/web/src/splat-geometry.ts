import { BufferAttribute, InstancedBufferGeometry } from "three";

export function instancedQuad() {
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute(
    "position",
    new BufferAttribute(
      new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]),
      3,
    ),
  );
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  return geometry;
}
export const gaussianKernel = `float gaussian(vec2 r){return exp(-.5*dot(r,r));}`;
