import { Euler, Quaternion, Vector3 } from "three";
import { soulGlow } from "./glow-markings.js";

function greyShell(x, y, z, index) {
  const segment = Math.sin(z * 14 + Math.abs(x) * 3);
  if (segment > 0.77 && y > -0.05) return "#41474b";
  return index % 11 === 0 ? "#9a9d96" : y > 0.28 ? "#858c89" : "#606966";
}

export function makeCryptDemonSpider(toolkit) {
  const { ellipsoid, dot } = toolkit;
  const sculpt = (center, radii, count, color = greyShell, rotation) =>
    ellipsoid({ center, radii, count, color, rotation, alpha: 0.98 });

  function segment(a, b, width, depth, count, color = greyShell) {
    const direction = new Vector3(...b).sub(new Vector3(...a));
    const rotation = new Euler().setFromQuaternion(new Quaternion().setFromUnitVectors(
      new Vector3(0, 1, 0), direction.clone().normalize())).toArray().slice(0, 3);
    return sculpt(a.map((value, axis) => (value + b[axis]) / 2),
      [width, direction.length() / 2 + width * 0.2, depth], count, color, rotation);
  }

  const body = [
    ...sculpt([0, 0.42, -0.27], [0.29, 0.15, 0.36], 560),
    ...sculpt([0, 0.40, -0.54], [0.23, 0.12, 0.15], 220),
    ...soulGlow(toolkit, { center: [0, 0.42, -0.27], radii: [0.29, 0.15, 0.36], count: 1100,
      pattern: (x, y, z) => y > 0.47 && Math.abs(x) > 0.22
        && Math.abs(Math.sin(z * 10 + Math.abs(x) * 2)) < 0.17,
      color: "#ffbb3d" }),
  ];
  const parts = [
    { id: "body", points: body },
    { id: "abdomen", parent: "body", at: [0, 0.45, 0.18], points: [
      ...sculpt([0, 0, 0.05], [0.29, 0.22, 0.59], 810),
      ...soulGlow(toolkit, { center: [0, 0, 0.05], radii: [0.29, 0.22, 0.59], count: 1550,
        pattern: (x, y, z) => y > 0.32 && (Math.abs(x - 0.18 * Math.sin(z * 10)) < 0.065
          || Math.abs(Math.abs(x) - (0.45 + 0.13 * Math.sin(z * 8))) < 0.06),
        color: "#d7ff55" }),
      ...sculpt([0, -0.06, 0.58], [0.105, 0.09, 0.12], 100, "#6c7366"),
      ...sculpt([0, -0.06, 0.67], [0.062, 0.05, 0.062], 64, "#beac6f"),
    ] },
  ];
  const legs = [];
  const profiles = [
    { hip: [0.21, 0.41, -0.46], knee: [0.65, 0.55, -0.76], foot: [0.79, 0.045, -1.15], width: 0.10 },
    { hip: [0.25, 0.43, -0.30], knee: [0.78, 0.60, -0.37], foot: [1.09, 0.025, -0.52], width: 0.050 },
    { hip: [0.25, 0.43, -0.12], knee: [0.81, 0.59, 0.14], foot: [1.12, 0.025, 0.37], width: 0.046 },
    { hip: [0.21, 0.44, 0.04], knee: [0.62, 0.57, 0.55], foot: [0.88, 0.025, 0.86], width: 0.043 },
  ];
  for (const side of [-1, 1]) {
    const label = side < 0 ? "left" : "right";
    body.push(
      ...segment([side * 0.09, 0.36, -0.58], [side * 0.13, 0.23, -0.73], 0.050, 0.042, 90, "#4a5048"),
      ...segment([side * 0.13, 0.23, -0.73], [side * 0.034, 0.20, -0.88], 0.028, 0.022, 70, "#d2bc81"),
      ...segment([side * 0.034, 0.20, -0.88], [side * 0.015, 0.19, -0.94], 0.012, 0.010, 28, "#f4df9e"),
    );
    for (let index = 0; index < 4; index++) {
      const { hip, knee, foot, width } = profiles[index];
      const a = knee.map((value, axis) => (value - hip[axis]) * (axis === 0 ? side : 1));
      const b = foot.map((value, axis) => (value - hip[axis]) * (axis === 0 ? side : 1));
      const id = `${label}-leg-${index + 1}`;
      const points = [
        ...segment([0, 0, 0], a, width, width * 0.83, index === 0 ? 240 : 170),
        ...sculpt(a, [width * 1.09, width * 0.82, width * 1.05], 68, "#9b9e8e"),
        ...segment(a, b, width * 0.68, width * (index === 0 ? 0.52 : 0.44), index === 0 ? 220 : 155),
      ];
      if (index === 0) {
        points.push(...sculpt([b[0], b[1] + 0.035, b[2] - 0.035], [0.15, 0.055, 0.20], 150,
          (x, y, z) => z < -0.48 ? "#c2b68a" : "#737766", [0.15, 0, -side * 0.20]));
        for (let tooth = 0; tooth < 3; tooth++) points.push(...segment(
          [b[0] + (tooth - 1) * 0.075, b[1] + 0.025, b[2] - 0.16],
          [b[0] + (tooth - 1) * 0.09, b[1] - 0.008, b[2] - 0.32], 0.021, 0.018, 35, "#d2c38d"));
      }
      parts.push({ id, parent: "body", at: [hip[0] * side, hip[1], hip[2]], points });
      legs.push({ id, side, phase: index * 1.2 });
    }
    for (let eye = 0; eye < 4; eye++) {
      const x = side * (0.052 + eye * 0.043);
      const y = 0.46 + (eye % 2) * 0.019;
      const z = -0.647 + eye * 0.014;
      body.push(...sculpt([x, y, z], [0.025, 0.019, 0.018], 35, "#ff9b32"),
        ...sculpt([x, y + 0.024, z + 0.006], [0.038, 0.015, 0.026], 30, "#3e4942", [0, 0, side * 0.23]),
        dot([x - 0.004, y + 0.005, z - 0.015], 0.005, "#fff1bd", 0.99));
    }
  }

  return {
    parts,
    pose(seconds, moving, joints) {
      const phase = moving ? seconds : 0;
      joints.abdomen.rotation.x = Math.sin(phase * 1.7) * 0.035;
      joints.abdomen.scale.set(1 + Math.sin(phase * 2.3) * 0.017, 1, 1);
      for (const { id, side, phase: offset } of legs) {
        const sway = moving ? Math.sin(phase * 2.6 + offset) - Math.sin(offset) : 0;
        joints[id].rotation.y = side * 0.035 * sway;
      }
    },
  };
}
