import { Color, Euler, Matrix4, Quaternion, Vector3 } from "three";

const up = new Vector3(0, 1, 0);

export function scorpionLink(toolkit, from, to, radius, count, color, alpha = 0.98) {
  const span = new Vector3(...to).sub(new Vector3(...from));
  const rotation = new Euler().setFromQuaternion(new Quaternion().setFromUnitVectors(up, span.clone().normalize()));
  return toolkit.ellipsoid({
    center: from.map((value, index) => (value + to[index]) / 2),
    radii: [radius, span.length() * 0.56, radius * 0.84],
    rotation: [rotation.x, rotation.y, rotation.z], count, color, alpha,
  });
}

export function scorpionLeg(toolkit, knee, foot, radius, color) {
  return [
    ...scorpionLink(toolkit, [0, 0, 0], knee, radius, 105, color),
    ...scorpionLink(toolkit, knee, foot, radius * 0.59, 115, color),
    ...toolkit.ellipsoid({ center: knee, radii: [radius * 1.17, radius, radius], count: 40, color, alpha: 0.98 }),
  ];
}

export function scorpionPincer(toolkit, side, { width, length, color, tipColor, alpha = 0.98 }) {
  const palm = [side * 0.10, 0.015, -length * 0.32];
  const knuckle = [side * (0.10 + width * 0.62), 0.015, -length * 0.46];
  const hook = [side * (0.10 + width * 1.05), 0.025, -length * 0.80];
  return [
    ...scorpionLink(toolkit, [0, 0, 0], palm, width * 0.35, 110, color, alpha),
    ...scorpionArmor(toolkit, { center: palm, radii: [width * 0.86, width * 0.52, length * 0.25],
      count: 390, color, alpha }),
    ...scorpionLink(toolkit, knuckle, hook, width * 0.24, 110, color, alpha),
    ...scorpionSpike(toolkit, hook, [side * (0.10 + width * 0.12), 0.025, -length * 1.02],
      width * 0.21, tipColor),
  ];
}

export function scorpionFinger(toolkit, side, width, length, color, tipColor) {
  const hook = [-side * width * 0.58, 0, -length * 0.62];
  return [
    ...scorpionLink(toolkit, [0, 0, 0], hook, width * 0.22, 105, color),
    ...scorpionSpike(toolkit, hook, [side * width * 0.23, 0, -length * 0.96], width * 0.17, tipColor),
  ];
}

// An octagonal chitin plate keeps a hard ridge even at the touch density.
export function scorpionArmor(toolkit, { center, radii, count, color, alpha = 0.99, rotation = [0, 0, 0] }) {
  const points = [];
  const steps = Math.max(1, Math.round(Math.sqrt(count * toolkit.density / 8)) - 1);
  const orientation = new Quaternion().setFromEuler(new Euler(...rotation));
  const pigment = new Color(), light = new Vector3(-0.46, 0.72, -0.52).normalize();
  const basis = new Matrix4(), frame = new Quaternion();
  const normal = new Vector3(), tangent = new Vector3(), across = new Vector3();
  for (const sign of [-1, 1]) {
    const tip = new Vector3(0, radii[1] * sign, 0);
    for (let facet = 0; facet < 8; facet++) {
      const angle = facet * Math.PI / 4;
      const a = new Vector3(radii[0] * Math.cos(angle), -radii[1] * 0.10, radii[2] * Math.sin(angle));
      const b = new Vector3(radii[0] * Math.cos(angle + Math.PI / 4), -radii[1] * 0.10,
        radii[2] * Math.sin(angle + Math.PI / 4));
      const edge = b.clone().sub(a), slope = tip.clone().sub(a);
      normal.crossVectors(edge, slope).normalize();
      if (normal.dot(a.clone().add(b).add(tip)) < 0) normal.negate();
      normal.applyQuaternion(orientation);
      tangent.copy(edge).normalize().applyQuaternion(orientation);
      across.crossVectors(normal, tangent);
      frame.setFromRotationMatrix(basis.makeBasis(tangent, across, normal));
      const u = edge.length() * 0.62 / steps;
      const v = new Vector3().crossVectors(edge, slope).length() / edge.length() * 0.62 / steps;
      const shade = 0.65 + Math.max(0, normal.dot(light)) * 0.44;
      for (let row = 0; row <= steps; row++) {
        for (let column = 0; column <= steps - row; column++) {
          const position = a.clone().addScaledVector(edge, column / steps).addScaledVector(slope, row / steps);
          const value = typeof color === "function"
            ? color(position.x / radii[0], position.y / radii[1], position.z / radii[2], points.length) : color;
          if (value == null) continue;
          position.applyQuaternion(orientation).add(new Vector3(...center));
          points.push({ p: position.toArray(), s: [u, v, Math.min(u, v) * 0.10],
            c: `#${pigment.set(value).multiplyScalar(shade).getHexString()}`, a: alpha, rotation: frame.toArray() });
        }
      }
    }
  }
  return points;
}

export function scorpionSpike(toolkit, from, to, radius, color) {
  const points = [];
  const span = new Vector3(...to).sub(new Vector3(...from));
  const length = span.length();
  const alignment = new Quaternion().setFromUnitVectors(up, span.clone().normalize());
  const frame = new Matrix4(), rotation = new Quaternion();
  const tangent = new Vector3(), across = new Vector3(), normal = new Vector3();
  const rows = Math.max(6, Math.round(11 * Math.sqrt(toolkit.density)));
  const columns = Math.max(6, Math.round(9 * Math.sqrt(toolkit.density)));
  for (let row = 0; row < rows; row++) {
    const progress = row / rows;
    const girth = radius * (1 - progress);
    for (let column = 0; column < columns; column++) {
      const angle = column * Math.PI * 2 / columns;
      const cos = Math.cos(angle), sin = Math.sin(angle);
      const position = new Vector3(girth * cos, length * progress, girth * sin).applyQuaternion(alignment)
        .add(new Vector3(...from));
      tangent.set(-radius * cos, length, -radius * sin).normalize().applyQuaternion(alignment);
      normal.set(cos, radius / length, sin).normalize().applyQuaternion(alignment);
      across.crossVectors(normal, tangent);
      rotation.setFromRotationMatrix(frame.makeBasis(tangent, across, normal));
      points.push({ p: position.toArray(), s: [length * 0.65 / rows, Math.max(0.002, girth * 3.8 / columns), 0.003],
        c: color, a: 0.99, rotation: rotation.toArray() });
    }
  }
  points.push(toolkit.dot(to, 0.004, color, 0.99));
  return points;
}

// The facets use their own normals so small crystals keep their hexagonal outline.
export function scorpionCrystal(toolkit, center, radius, height, color = "#e5fff6") {
  const points = [];
  const steps = Math.max(1, Math.floor(2 * Math.sqrt(toolkit.density)));
  const rotation = new Quaternion(), basis = new Matrix4();
  const tangent = new Vector3(), across = new Vector3(), normal = new Vector3();
  for (const sign of [-1, 1]) {
    const tip = new Vector3(center[0], center[1] + sign * height, center[2]);
    for (let facet = 0; facet < 6; facet++) {
      const a = new Vector3(center[0] + radius * Math.cos(facet * Math.PI / 3), center[1],
        center[2] + radius * Math.sin(facet * Math.PI / 3));
      const b = new Vector3(center[0] + radius * Math.cos((facet + 1) * Math.PI / 3), center[1],
        center[2] + radius * Math.sin((facet + 1) * Math.PI / 3));
      tangent.copy(b).sub(a).normalize();
      normal.crossVectors(new Vector3().subVectors(b, a), new Vector3().subVectors(tip, a)).normalize();
      if (sign < 0) normal.negate();
      across.crossVectors(normal, tangent);
      rotation.setFromRotationMatrix(basis.makeBasis(tangent, across, normal));
      const shade = ["#f5ffff", color, "#96d6d1", "#b7e5e4", "#ffffff", "#c4f0eb"][facet];
      for (let row = 0; row <= steps; row++) {
        for (let column = 0; column <= steps - row; column++) {
          const point = a.clone().lerp(b, column / steps).addScaledVector(new Vector3().subVectors(tip, a), row / steps);
          points.push({ p: point.toArray(), s: [radius * 0.66 / steps, height * 0.75 / steps, radius * 0.13],
            c: shade, a: 0.985, rotation: rotation.toArray() });
        }
      }
    }
  }
  return points;
}
