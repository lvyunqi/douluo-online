import { Color, Euler, Matrix4, Quaternion, Vector3 } from "three";
import { makeGaleWolfBody } from "./gale-wolf-body.js";
import { GALE_WOLF_JAW_PIVOT, makeGaleWolfHead } from "./gale-wolf-head.js";
import { makeGaleWolfLimbs } from "./gale-wolf-limbs.js";
import { scaledTube } from "./serpent-shapes.js";

// Anatomical landmarks traced from the side and front of the concept. The
// silver guard hairs extend beyond the withers, chest and croup. Y up, -Z forward.
export const GALE_WOLF_LANDMARKS = {
  withers: [0, 1, -0.158],
  nose: [0, 0.834, -0.876],
  earTip: [0.137, 1.213, -0.678],
  chest: [0, 0.508, -0.235],
  rump: [0, 0.956, 0.581],
  tailTip: [0.025, 0.231, 1.253],
  nearForePaw: [-0.073, 0.018, -0.130],
  farForePaw: [0.073, 0.018, -0.553],
  nearHindPaw: [-0.186, 0.018, 1.016],
  farHindPaw: [0.186, 0.018, 0.470],
};

function coat(x, y, z, index = 0) {
  const strand = Math.sin(index * 127.1 + 311.7) * 43758.5453 % 1;
  if (y < -0.35) return strand > 0.1 ? "#b2bec7" : "#919fa9";
  if (y > 0.45) return strand > 0.25 ? "#697680" : "#424e5a";
  return strand > 0.42 ? "#8997a2" : strand < -0.4 ? "#4a5967" : "#687884";
}

export function makeGaleWolf(toolkit) {
  const { ellipsoid, dot, density } = toolkit;
  const sculpt = (center, radii, count, color = coat, rotation) =>
    ellipsoid({ center, radii, count, color, rotation, alpha: 0.99, softness: 0.96 });

  const frame = new Matrix4(), rotation = new Quaternion(), pigment = new Color();
  const along = new Vector3(), across = new Vector3(), normal = new Vector3();
  const light = new Vector3(-0.46, 0.72, -0.52).normalize();
  function strand(root, tip, width, color, alpha = 0.96) {
    const start = new Vector3(...root);
    along.fromArray(tip).sub(start);
    const length = along.length();
    along.normalize();
    normal.copy(start).setY(0).normalize();
    if (normal.lengthSq() < 0.01) normal.set(1, 0, 0);
    across.crossVectors(normal, along).normalize();
    if (across.lengthSq() < 0.01) across.crossVectors(new Vector3(0, 1, 0), along).normalize();
    normal.crossVectors(along, across).normalize();
    rotation.setFromRotationMatrix(frame.makeBasis(along, across, normal));
    return [0.28, 0.68, 0.91].map((t, index) => ({
      ...dot(start.clone().addScaledVector(along, length * t).toArray(),
        [length * (index === 2 ? 0.10 : 0.21), width * (1 - t * 0.82), Math.max(0.00065, width * 0.38)], color, alpha),
      rotation: rotation.toArray(),
    }));
  }

  // Each sampled follicle follows the anatomical flow projected onto the surface.
  // Layered tapered strands continue beyond the volume to break its smooth outline.
  function fur(center, radii, count, length, flow, color = coat, euler = [0, 0, 0]) {
    const points = [], size = Math.max(12, Math.round(count * density));
    const orient = new Quaternion().setFromEuler(new Euler(...euler));
    const p = new Vector3(), n = new Vector3(), direction = new Vector3();
    for (let index = 0; index < size; index++) {
      const y = 1 - 2 * (index + 0.5) / size;
      const radius = Math.sqrt(1 - y * y), angle = index * 2.39996323;
      const x = Math.cos(angle) * radius, z = Math.sin(angle) * radius;
      p.set(x * radii[0], y * radii[1], z * radii[2]).applyQuaternion(orient).add(new Vector3(...center));
      n.set(x / radii[0], y / radii[1], z / radii[2]).normalize().applyQuaternion(orient);
      direction.fromArray(typeof flow === "function" ? flow(x, y, z) : flow).applyQuaternion(orient);
      direction.addScaledVector(n, -direction.dot(n)).normalize().addScaledVector(n, 0.28).normalize();
      const variation = 0.72 + 0.28 * Math.sin(index * 17.31) ** 2;
      const hairLength = length * variation;
      p.addScaledVector(n, 0.003);
      const value = typeof color === "function" ? color(x, y, z, index) : color;
      pigment.set(value).multiplyScalar(0.76 + 0.30 * Math.max(0, n.dot(light)));
      const tip = p.clone().addScaledVector(direction, hairLength);
      points.push(...strand(p.toArray(), tip.toArray(), Math.max(0.0015, length * 0.075) / Math.sqrt(density), `#${pigment.getHexString()}`));
    }
    return points;
  }

  function tube(path, radii, colorAt = (t, dorsal, side, row, column) => coat(side, dorsal, t, row * 29 + column), columns = 18) {
    return scaledTube({ path, density, rowsPerUnit: 45, columns, flatten: 1,
      radiusAt(t) {
        const position = t * (radii.length - 1);
        const first = Math.min(radii.length - 2, Math.floor(position));
        return radii[first] + (radii[first + 1] - radii[first]) * (position - first);
      }, colorAt });
  }

  const body = makeGaleWolfBody(density);
  const { head, jaw, ears } = makeGaleWolfHead({ sculpt, strand, density });
  const parts = [
    { id: "body", points: body },
    { id: "head", parent: "body", at: [0, 0.952, -0.570], points: head },
    { id: "jaw", parent: "head", at: [0, 0.952, -0.570], pivot: GALE_WOLF_JAW_PIVOT, points: jaw },
    ...ears,
  ];
  parts.push(...makeGaleWolfLimbs({ sculpt, fur, tube, strand, density }));

  return {
    parts,
  };
}
