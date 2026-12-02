import { Euler, Matrix4, Quaternion, Vector3 } from "three";
import { soulGlow } from "./glow-markings.js";

function darkStripes(x, y, z) {
  const stripe = Math.sin(18 * z + 3.1 * Math.abs(x) + 1.4 * Math.sin(7 * y));
  if (stripe > 0.51) return "#151722";
  return y > 0.30 ? "#515464" : y < -0.48 ? "#282a37" : "#373c4e";
}

export function makeDarkDevilgodTiger(toolkit) {
  const { ellipsoid, dot, density } = toolkit;
  const sculpt = (center, radii, count, color = darkStripes, rotation) =>
    ellipsoid({ center, radii, count, color, rotation, alpha: 0.98 });

  function bone(start, end, radius, count, color) {
    const direction = new Vector3(...end).sub(new Vector3(...start));
    const quaternion = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), direction.clone().normalize());
    const rotation = new Euler().setFromQuaternion(quaternion).toArray().slice(0, 3);
    return sculpt(start.map((value, index) => (value + end[index]) / 2),
      [radius, direction.length() / 2 + radius * 0.5, radius], count, color, rotation);
  }

  function membrane(a, b, c, color, bend = 0.05, detail = 22) {
    const points = [];
    const u = new Vector3(...b).sub(new Vector3(...a));
    const v = new Vector3(...c).sub(new Vector3(...a));
    const normal = new Vector3().crossVectors(u, v).normalize();
    const tangent = u.clone().normalize();
    const across = new Vector3().crossVectors(normal, tangent);
    const rotation = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(tangent, across, normal)).toArray();
    const rows = Math.max(8, Math.round(detail * Math.sqrt(density)));
    for (let row = 0; row <= rows; row++) {
      for (let column = 0; column <= rows - row; column++) {
        const p = new Vector3(...a).addScaledVector(u, row / rows).addScaledVector(v, column / rows);
        p.y -= Math.sin(Math.PI * row / rows) * Math.sin(Math.PI * column / rows) * bend;
        points.push({ ...dot(p.toArray(), [u.length() * 0.63 / rows, v.length() * 0.60 / rows, 0.006],
          color ?? (column % 7 === 0 ? "#4c3c58" : "#302c40"), 0.96), rotation });
      }
    }
    return points;
  }

  const body = [
    ...sculpt([0, 0.88, 0.10], [0.36, 0.40, 0.79], 730),
    ...sculpt([0, 0.96, -0.43], [0.43, 0.43, 0.43], 410),
    ...sculpt([0, 0.99, 0.65], [0.34, 0.35, 0.33], 210),
    ...soulGlow(toolkit, { center: [0, 0.88, 0.10], radii: [0.36, 0.40, 0.79], count: 1300,
      pattern: (x, y, z) => y > 0.10 && (Math.abs(x) > 0.48 || y > 0.70)
        && Math.abs(Math.sin(z * 10 + Math.abs(x) * 3.5)) < 0.17,
      color: "#ff3b4f" }),
    ...soulGlow(toolkit, { center: [0, 0.96, -0.43], radii: [0.43, 0.43, 0.43], count: 900,
      pattern: (x, y, z) => y > 0.10 && Math.abs(x) > 0.54
        && Math.abs(Math.sin(z * 9 - y * 3)) < 0.17,
      color: "#ff3b4f" }),
  ];
  const head = [
    ...sculpt([0, 0.02, -0.05], [0.285, 0.24, 0.31], 365),
    ...sculpt([0, -0.205, -0.385], [0.181, 0.119, 0.17], 190, "#130f19"),
    ...sculpt([0, -0.345, -0.36], [0.155, 0.060, 0.20], 150, "#363442"),
    ...sculpt([0, -0.297, -0.465], [0.106, 0.021, 0.073], 55, "#815063"),
    ...sculpt([0, -0.077, -0.548], [0.076, 0.041, 0.039], 70, "#1c1722"),
    ...sculpt([0, -0.126, -0.53], [0.012, 0.032, 0.012], 22, "#211927"),
  ];
  const foreheadMark = [[-0.069, 0.20, 0.069, 0.20], [-0.085, 0.15, 0.085, 0.15],
    [-0.099, 0.10, 0.099, 0.10], [0, 0.10, 0, 0.20]];
  for (const [x0, y0, x1, y1] of foreheadMark) {
    const samples = Math.max(8, Math.round(18 * Math.sqrt(density)));
    for (let sample = 0; sample <= samples; sample++) {
      const progress = sample / samples;
      const x = x0 + (x1 - x0) * progress, y = y0 + (y1 - y0) * progress;
      const z = -0.05 - 0.314 * Math.sqrt(1 - (x / 0.285) ** 2 - ((y - 0.02) / 0.24) ** 2);
      head.push(dot([x, y, z], 0.010, "#10121a", 0.99));
    }
  }
  const parts = [
    { id: "body", points: body },
    { id: "head", parent: "body", at: [0, 1.11, -0.77], points: head },
  ];

  for (const side of [-1, 1]) {
    const label = side < 0 ? "left" : "right";
    const earBase = [side * 0.148, 0.15, -0.028];
    const earOuter = [side * 0.303, 0.15, -0.003];
    const earTip = [side * 0.255, 0.365, 0.008];
    head.push(
      ...membrane(earBase, earOuter, earTip, "#292b3a", 0, 10),
      ...membrane([earBase[0], earBase[1], 0.045], [earOuter[0], earOuter[1], 0.06], earTip, "#3c3d4f", 0, 10),
      ...membrane([side * 0.178, 0.169, -0.038], [side * 0.278, 0.169, -0.014],
        [side * 0.251, 0.321, -0.004], "#8a526a", 0, 8),
      ...bone(earBase, earTip, 0.016, 35, "#222534"),
      ...bone(earOuter, earTip, 0.016, 35, "#222534"),
      ...sculpt([side * 0.226, -0.055, -0.18], [0.105, 0.145, 0.15], 120, darkStripes, [0, 0, side * 0.26]),
      ...sculpt([side * 0.088, -0.098, -0.375], [0.108, 0.086, 0.193], 135, "#66606d"),
      ...sculpt([side * 0.155, 0.026, -0.303], [0.072, 0.032, 0.030], 53, "#14121c"),
      ...sculpt([side * 0.155, 0.026, -0.326], [0.049, 0.013, 0.011], 40, "#ff354b", [0, 0, side * 0.32]),
      ...sculpt([side * 0.155, 0.026, -0.337], [0.006, 0.014, 0.004], 20, "#371321"),
      ...sculpt([side * 0.151, 0.067, -0.316], [0.111, 0.037, 0.046], 65, "#232332", [0, 0, side * 0.37]),
      dot([side * 0.145, 0.031, -0.34], 0.005, "#ffd0c3", 0.99),
      ...sculpt([side * 0.123, -0.222, -0.496], [0.025, 0.111, 0.025], 65, "#efe2d1", [0.19, 0, side * 0.12]),
      ...sculpt([side * 0.128, -0.298, -0.466], [0.018, 0.047, 0.020], 38, "#e4d5c4", [-0.17, 0, -side * 0.13]),
    );
    for (const [position, rear] of [[-0.49, false], [0.62, true]]) {
      const leg = [
        ...sculpt([0, -0.13, 0], [rear ? 0.19 : 0.16, 0.28, 0.19], 160),
        ...sculpt([side * 0.018, -0.46, rear ? 0.06 : -0.035], [0.096, 0.29, 0.112], 140),
        ...sculpt([side * 0.018, -0.69, rear ? -0.005 : -0.11], [0.135, 0.10, 0.21], 110),
      ];
      for (let toe = 0; toe < 3; toe++) {
        const x = (toe - 1) * 0.080, z = rear ? -0.13 : -0.25;
        leg.push(...sculpt([x, -0.71, z], [0.040, 0.047, 0.080], 27, "#91848b"),
          ...bone([x, -0.71, z - 0.045], [x, -0.75, z - 0.19], 0.018, 28, "#dccbd6"));
      }
      parts.push({ id: `${label}-${rear ? "hind" : "fore"}leg`, parent: "body", at: [side * 0.29, 0.79, position], points: leg });
    }

    const root = [0, 0, 0], elbow = [side * 0.51, 0.51, 0.20];
    const tips = [[side * 1.19, 0.63, 0.32], [side * 1.10, 0.28, 0.65], [side * 0.82, 0.01, 0.85]];
    const wing = [...bone(root, elbow, 0.045, 95, "#5e5169")];
    let trailing = [side * 0.12, -0.07, 0.63];
    for (const tip of tips) {
      wing.push(...membrane(elbow, trailing, tip), ...bone(elbow, tip, 0.021, 73, "#74617c"),
        ...bone(trailing, tip, 0.014, 56, "#65536c"));
      trailing = tip;
    }
    wing.push(...membrane(root, elbow, [side * 0.12, -0.07, 0.63]));
    parts.push({ id: `${label}-wing`, parent: "body", at: [side * 0.23, 1.13, -0.31], points: wing });
  }
  for (let tooth = 0; tooth < 4; tooth++) {
    head.push(...sculpt([(tooth - 1.5) * 0.041, -0.196, -0.535], [0.014, 0.031, 0.016], 22, "#e6d8cb"));
  }

  const tail = [];
  const tailPath = [[0, 0, 0], [0.11, 0.12, 0.34], [0.20, 0.45, 0.57], [0.19, 0.80, 0.54], [0.13, 1.04, 0.28]];
  for (let index = 1; index < tailPath.length; index++) {
    tail.push(...bone(tailPath[index - 1], tailPath[index], 0.065 - index * 0.006, 112, "#4d4659"),
      ...sculpt(tailPath[index], [0.066, 0.063, 0.067], 46, "#7c657d"));
  }
  tail.push(...bone([0.13, 1.04, 0.28], [0.11, 1.04, 0.06], 0.052, 90, "#a895ae"),
    ...bone([0.11, 1.04, 0.06], [0.10, 0.88, -0.07], 0.032, 70, "#c3b1c4"));
  parts.push({ id: "tail", parent: "body", at: [0, 1.02, 0.84], points: tail });

  return {
    parts,
    pose(seconds, moving, joints) {
      const phase = moving ? seconds : 0;
      const breath = Math.sin(phase * 2.4);
      joints.body.scale.set(1 + breath * 0.011, 1 + breath * 0.009, 1);
      joints.head.rotation.set(0.025 * breath, 0.09 * Math.sin(phase * 1.2), 0);
      joints.tail.rotation.set(0, 0.16 * Math.sin(phase * 1.6), 0);
      joints["left-wing"].rotation.z = 0.065 * Math.sin(phase * 1.8);
      joints["right-wing"].rotation.z = -0.065 * Math.sin(phase * 1.8);
    },
  };
}
