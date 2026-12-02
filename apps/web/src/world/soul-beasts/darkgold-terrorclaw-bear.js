import { Euler, Quaternion, Vector3 } from "three";
import { soulGlow } from "./glow-markings.js";

function darkgoldCoat(x, y, z, index) {
  const grain = Math.sin(x * 39 + y * 17 + z * 23) * Math.cos(y * 29 - z * 14);
  if (grain > 0.43 || index % 17 === 0) return y > -0.23 ? "#917846" : "#705c38";
  return y > 0.26 ? "#504b40" : grain < -0.48 ? "#202225" : "#353530";
}

export function makeDarkgoldTerrorclawBear(toolkit) {
  const { ellipsoid, dot } = toolkit;
  const sculpt = (center, radii, count, color = darkgoldCoat, rotation) =>
    ellipsoid({ center, radii, count, color, rotation, alpha: 0.98 });

  function claw(start, bend, end) {
    const points = [];
    const path = [start, bend, end];
    for (let index = 1; index < path.length; index++) {
      const a = path[index - 1], b = path[index];
      const direction = new Vector3(...b).sub(new Vector3(...a));
      const rotation = new Euler().setFromQuaternion(new Quaternion().setFromUnitVectors(
        new Vector3(0, 1, 0), direction.clone().normalize())).toArray().slice(0, 3);
      const radius = index === 1 ? 0.033 : 0.019;
      points.push(...sculpt(a.map((value, axis) => (value + b[axis]) / 2),
        [radius, direction.length() / 2 + radius * 0.3, radius * 0.7], index === 1 ? 55 : 40,
        (x, y, z) => z < -0.2 ? "#e3c684" : x > 0.4 ? "#b98e42" : "#84632f", rotation));
    }
    return points;
  }

  function fur(center, radii, count) {
    const points = ellipsoid({ center, radii, count, alpha: 0.89, color(x, y, z, index) {
      return index % 3 === 0 && y > -0.67 ? (index % 11 === 0 ? "#cfac63" : "#8b7448") : null;
    } });
    for (const { s } of points) {
      s[0] *= 0.30;
      s[1] *= 1.23;
      s[2] *= 0.46;
    }
    return points;
  }

  const torso = [
    ...sculpt([0, 1.26, 0.12], [0.48, 0.64, 0.36], 640),
    ...sculpt([0, 1.66, 0.08], [0.62, 0.46, 0.40], 560),
    ...sculpt([0, 1.78, 0.23], [0.43, 0.36, 0.34], 300),
    ...fur([0, 1.66, 0.08], [0.64, 0.47, 0.42], 680),
    ...sculpt([0, 1.36, -0.211], [0.36, 0.43, 0.16], 240,
      (x, y) => Math.abs(y + 0.05 - Math.abs(x) * 0.63) < 0.10 ? "#a48b54" : "#544a39"),
    ...soulGlow(toolkit, { center: [0, 1.36, -0.211], radii: [0.36, 0.43, 0.16], count: 1450,
      pattern: (x, y, z) => z < -0.52 && (Math.abs(y + 0.10 - Math.abs(x) * 0.75) < 0.11
        || Math.abs(y - 0.35 - Math.abs(x) * 0.75) < 0.08 || Math.abs(x) < 0.05 && y > 0.20),
      color: "#ffd862" }),
    ...soulGlow(toolkit, { center: [0, 1.66, 0.08], radii: [0.62, 0.46, 0.40], count: 1100,
      pattern: (x, y, z) => y > 0.20 && Math.abs(x) > 0.46
        && Math.abs(Math.sin(z * 11 + Math.abs(x) * 4)) < 0.17,
      color: "#ffd862" }),
  ];
  const head = [
    ...sculpt([0, 0.02, -0.035], [0.28, 0.275, 0.29], 350),
    ...fur([0, 0.02, -0.035], [0.29, 0.285, 0.30], 420),
    ...sculpt([0, -0.213, -0.36], [0.183, 0.123, 0.17], 180, "#18151b"),
    ...sculpt([0, -0.34, -0.29], [0.172, 0.069, 0.202], 145, "#615a4d"),
    ...sculpt([0, -0.29, -0.418], [0.11, 0.023, 0.075], 55, "#805955"),
    ...sculpt([0, -0.034, -0.474], [0.086, 0.051, 0.044], 80, "#25252a"),
    ...sculpt([0, -0.119, -0.473], [0.147, 0.024, 0.046], 60, "#372b29"),
  ];
  const parts = [
    { id: "torso", points: torso },
    { id: "head", parent: "torso", at: [0, 2.01, -0.22], points: head },
  ];

  for (const side of [-1, 1]) {
    const label = side < 0 ? "left" : "right";
    torso.push(
      ...sculpt([side * 0.245, 1.74, -0.217], [0.277, 0.095, 0.139], 155, "#494336", [0, 0, side * -0.31]),
      ...sculpt([side * 0.407, 1.88, -0.018], [0.255, 0.101, 0.27], 185, darkgoldCoat, [0, 0, side * -0.30]),
    );
    head.push(
      ...sculpt([side * 0.224, 0.237, 0.016], [0.063, 0.074, 0.053], 70),
      ...sculpt([side * 0.225, 0.241, -0.031], [0.032, 0.039, 0.014], 36, "#5f5546"),
      ...sculpt([side * 0.208, -0.07, -0.17], [0.106, 0.153, 0.15], 120),
      ...sculpt([side * 0.076, -0.078, -0.335], [0.126, 0.090, 0.169], 145, "#766d59"),
      ...sculpt([side * 0.144, 0.039, -0.287], [0.065, 0.029, 0.034], 50, "#19191e"),
      ...sculpt([side * 0.144, 0.039, -0.313], [0.034, 0.012, 0.011], 35, "#ffd15b", [0, 0, side * 0.35]),
      ...sculpt([side * 0.144, 0.039, -0.323], [0.008, 0.013, 0.004], 18, "#242026"),
      dot([side * 0.136, 0.043, -0.327], 0.004, "#fff2c6", 0.99),
      ...sculpt([side * 0.137, 0.083, -0.304], [0.115, 0.044, 0.059], 85, "#38372f", [0, 0, side * 0.43]),
      ...sculpt([side * 0.115, -0.207, -0.468], [0.026, 0.099, 0.025], 60, "#eddbac", [0.15, 0, side * 0.13]),
      ...sculpt([side * 0.132, -0.298, -0.440], [0.020, 0.054, 0.022], 42, "#daca9d", [-0.17, 0, -side * 0.12]),
    );
    const arm = [
      ...sculpt([side * 0.040, -0.13, 0.02], [0.25, 0.31, 0.25], 290, darkgoldCoat, [0, 0, side * -0.20]),
      ...sculpt([side * 0.08, -0.43, -0.07], [0.19, 0.32, 0.21], 255),
      ...fur([side * 0.08, -0.43, -0.07], [0.20, 0.33, 0.22], 380),
      ...sculpt([side * 0.07, -0.69, -0.15], [0.20, 0.19, 0.17], 180, "#64523c"),
    ];
    for (let finger = 0; finger < 5; finger++) {
      const x = side * 0.07 + (finger - 2) * 0.074;
      const length = 0.44 - Math.abs(finger - 2) * 0.042;
      arm.push(...sculpt([x, -0.79, -0.19], [0.048, 0.10, 0.075], 35),
        ...claw([x, -0.84, -0.21], [x, -0.94 - length * 0.33, -0.36], [x, -0.87 - length, -0.38]));
    }
    const leg = [
      ...sculpt([0, -0.10, 0.02], [0.25, 0.35, 0.26], 250),
      ...sculpt([side * 0.015, -0.40, 0.01], [0.175, 0.28, 0.18], 195),
      ...sculpt([side * 0.022, -0.62, -0.12], [0.205, 0.115, 0.29], 160),
    ];
    for (let toe = 0; toe < 4; toe++) leg.push(...sculpt([(toe - 1.5) * 0.093, -0.65, -0.345],
      [0.032, 0.032, 0.071], 25, "#bb9752"));
    parts.push(
      { id: `${label}-arm`, parent: "torso", at: [side * 0.56, 1.83, -0.02], points: arm },
      { id: `${label}-leg`, parent: "torso", at: [side * 0.29, 0.74, 0.10], points: leg },
    );
  }
  for (let tooth = 0; tooth < 4; tooth++) {
    const x = (tooth - 1.5) * 0.044;
    head.push(...sculpt([x, -0.166, -0.488], [0.015, 0.035, 0.017], 24, "#e1d0a5"),
      ...sculpt([x, -0.302, -0.465], [0.014, 0.028, 0.016], 22, "#daca9d"));
  }

  return {
    parts,
    pose(seconds, moving, joints) {
      const phase = moving ? seconds : 0;
      const breath = Math.sin(phase * 2.1);
      joints.torso.scale.set(1 + breath * 0.012, 1, 1 + breath * 0.014);
      joints.head.rotation.set(-0.04 + breath * 0.035, Math.sin(phase * 1.0) * 0.12, 0);
      joints["left-arm"].rotation.x = Math.sin(phase * 1.7) * 0.025;
      joints["right-arm"].rotation.x = -Math.sin(phase * 1.7) * 0.025;
    },
  };
}
