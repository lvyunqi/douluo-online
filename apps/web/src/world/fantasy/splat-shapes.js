import { Color, Euler, Matrix4, Quaternion, Vector3 } from "three";

const goldenAngle = Math.PI * (3 - Math.sqrt(5));
const light = new Vector3(-0.46, 0.72, -0.52).normalize();

export function splatShapes(density) {
  const pigment = new Color();
  const frame = new Matrix4(), orientation = new Quaternion();
  const tangent = new Vector3(), across = new Vector3(), normal = new Vector3();
  const position = new Vector3(), deltaU = new Vector3(), deltaV = new Vector3();

  function dot(p, s, color, alpha = 0.93) {
    return { p, s: typeof s === "number" ? [s, s, s] : s, c: `#${pigment.set(color).getHexString()}`, a: alpha };
  }

  function surfacePoint(color, alpha, softness) {
    tangent.copy(deltaU).normalize();
    normal.crossVectors(deltaU, deltaV).normalize();
    if (normal.lengthSq() === 0) return dot(position.toArray(), 0.001, color, alpha);
    across.crossVectors(normal, tangent);
    orientation.setFromRotationMatrix(frame.makeBasis(tangent, across, normal));
    const u = Math.max(0.001, deltaU.length() * softness * 0.61);
    const v = Math.max(0.001, Math.abs(deltaV.dot(across)) * softness * 0.61);
    const diffuse = normal.dot(light);
    const shade = 0.69 + 0.43 * Math.max(0, diffuse);
    const c = `#${pigment.set(color).multiplyScalar(shade).getHexString()}`;
    return { p: position.toArray(), s: [u, v, Math.min(u, v) * 0.36], c, a: alpha, rotation: orientation.toArray() };
  }

  function ellipsoid({ center = [0, 0, 0], radii, count, color, alpha = 0.92, rotation = [0, 0, 0], softness = 1 }) {
    const [cx, cy, cz] = center;
    const [rx, ry, rz] = radii;
    const rotate = new Quaternion().setFromEuler(new Euler(...rotation));
    const size = Math.max(6, Math.round(count * density));
    const step = Math.sqrt(4 * Math.PI / size);
    const points = [];
    for (let i = 0; i < size; i++) {
      const y = 1 - 2 * (i + 0.5) / size;
      const r = Math.sqrt(1 - y * y);
      const azimuth = goldenAngle * i;
      const cos = Math.cos(azimuth), sin = Math.sin(azimuth);
      const x = r * cos, z = r * sin;
      const value = typeof color === "function" ? color(x, y, z, i) : color;
      if (value == null) continue;
      position.set(x * rx, y * ry, z * rz).applyQuaternion(rotate);
      position.x += cx;
      position.y += cy;
      position.z += cz;
      deltaU.set(-sin * rx, 0, cos * rz).applyQuaternion(rotate).multiplyScalar(step);
      deltaV.set(-y * cos * rx, r * ry, -y * sin * rz).applyQuaternion(rotate).multiplyScalar(step);
      // Meridian × azimuth points out of the ellipsoid.
      deltaU.negate();
      points.push(surfacePoint(value, alpha, softness));
    }
    return points;
  }

  return { density, ellipsoid, dot };
}
