import { CatmullRomCurve3, Color, Matrix4, Quaternion, Vector3 } from "three";

export function scaledTube({ path, radiusAt, density, colorAt, rowsPerUnit = 28, columns = 22, flatten = 0.86 }) {
  const curve = new CatmullRomCurve3(path.map((point) => new Vector3(...point)));
  const length = curve.getLength();
  const rows = Math.max(4, Math.ceil(length * rowsPerUnit * Math.sqrt(density)));
  const around = Math.max(8, Math.round(columns * Math.sqrt(density)));
  const points = [];
  const tangent = new Vector3(), horizontal = new Vector3(), dorsal = new Vector3();
  const radial = new Vector3(), across = new Vector3(), normal = new Vector3();
  const reference = new Vector3(), center = new Vector3(), position = new Vector3();
  const basis = new Matrix4(), quaternion = new Quaternion(), pigment = new Color();
  const light = new Vector3(-0.46, 0.78, -0.42).normalize();
  for (let row = 0; row <= rows; row++) {
    const t = row / rows;
    const radius = radiusAt(t);
    curve.getPointAt(t, center);
    curve.getTangentAt(t, tangent);
    reference.set(0, 1, 0);
    if (Math.abs(tangent.y) > 0.97) reference.set(0, 0, 1);
    horizontal.crossVectors(tangent, reference).normalize();
    dorsal.crossVectors(horizontal, tangent).normalize();
    for (let column = 0; column < around; column++) {
      const angle = Math.PI * 2 * (column + 0.5 * (row % 2)) / around;
      const cos = Math.cos(angle), sin = Math.sin(angle);
      radial.copy(dorsal).multiplyScalar(cos * flatten).addScaledVector(horizontal, sin);
      position.copy(center).addScaledVector(radial, radius);
      across.copy(dorsal).multiplyScalar(-sin * flatten).addScaledVector(horizontal, cos).normalize();
      normal.crossVectors(across, tangent).normalize();
      if (normal.dot(radial) < 0) normal.negate();
      across.crossVectors(normal, tangent);
      quaternion.setFromRotationMatrix(basis.makeBasis(tangent, across, normal));
      const shade = 0.66 + 0.46 * Math.max(0, normal.dot(light));
      pigment.set(colorAt(t, cos, sin, row, column)).multiplyScalar(shade);
      points.push({
        p: position.toArray(),
        s: [length / rows * 0.60, Math.max(0.003, Math.PI * 2 * radius / around * 0.67), 0.007],
        rotation: quaternion.toArray(), c: `#${pigment.getHexString()}`, a: 0.98,
      });
    }
  }
  return points;
}
