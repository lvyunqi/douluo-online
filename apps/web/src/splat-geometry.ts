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
// Both skeletal surfaces and flexible strands provide an axis and two radii
// in view-space units. The same footprint follows their local deformation.
export const orientedFootprint = `
vec2 footprint(vec2 corner,vec2 direction,vec2 radii){
  float span=length(direction);
  vec2 axis=span>.0001?direction/span:vec2(0.,1.);
  return corner.y*axis*radii.y+corner.x*vec2(axis.y,-axis.x)*radii.x;
}`;
export const gaussianKernel = `float gaussian(vec2 r){return exp(-.5*dot(r,r));}`;
