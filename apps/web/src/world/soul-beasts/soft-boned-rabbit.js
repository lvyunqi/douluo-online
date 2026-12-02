import { soulGlow } from "./glow-markings.js";

function whiteFur(x, y, z, index) {
  const grain = Math.sin(48 * x + 21 * z) * Math.cos(35 * y - 9 * z);
  if (index % 19 === 0 && y > -0.5) return "#fff9ed";
  return grain > 0.44 ? "#e6e0e3" : y < -0.24 ? "#c4becf" : "#f7f0ee";
}

export function makeSoftBonedRabbit(toolkit) {
  const { ellipsoid, dot } = toolkit;
  const sculpt = (center, radii, count, color = whiteFur, rotation = [0, 0, 0]) =>
    ellipsoid({ center, radii, count, color, rotation, alpha: 0.98, softness: 1.03 });
  const body = [
    ...sculpt([0, 0.46, 0.18], [0.36, 0.40, 0.53], 920, whiteFur, [-0.2, 0, 0]),
    ...sculpt([0, 0.51, -0.18], [0.265, 0.31, 0.34], 620, whiteFur, [-0.25, 0, 0]),
    ...sculpt([0, 0.40, 0.69], [0.16, 0.17, 0.17], 230),
    ...soulGlow(toolkit, { center: [0, 0.46, 0.18], radii: [0.36, 0.40, 0.53],
      rotation: [-0.2, 0, 0], count: 1450, color: "#ff719c",
      pattern: (x, y, z) => y > 0.06 && Math.abs(Math.abs(x) - 0.47 - Math.sin(z * 9) * 0.13) < 0.045 }),
  ];
  const head = [
    ...sculpt([0, 0.045, 0], [0.255, 0.25, 0.285], 720),
    ...sculpt([0, -0.075, -0.21], [0.16, 0.12, 0.16], 260),
    ...sculpt([0, -0.061, -0.354], [0.045, 0.028, 0.025], 60, "#b9748a"),
    ...sculpt([0, -0.118, -0.347], [0.069, 0.024, 0.020], 45, "#493947"),
    ...soulGlow(toolkit, { center: [0, 0.045, 0], radii: [0.255, 0.25, 0.285],
      count: 1000, color: "#ff8eab",
      pattern: (x, y, z) => z < -0.2 && y > 0.38 && Math.abs(y - 0.49 - Math.abs(x) * 0.64) < 0.05 }),
  ];
  const parts = [
    { id: "body", points: body },
    { id: "head", parent: "body", at: [0, 0.76, -0.42], points: head },
  ];
  for (const side of [-1, 1]) {
    const flank = side < 0 ? "left" : "right";
    body.push(
      ...sculpt([side * 0.26, 0.27, 0.30], [0.20, 0.25, 0.30], 320),
      ...sculpt([side * 0.26, 0.083, 0.06], [0.13, 0.075, 0.32], 230, whiteFur, [0, side * 0.10, 0]),
      ...sculpt([side * 0.17, 0.245, -0.29], [0.09, 0.22, 0.10], 170, whiteFur, [-0.20, 0, side * 0.06]),
      ...sculpt([side * 0.17, 0.067, -0.43], [0.085, 0.059, 0.16], 145),
    );
    head.push(
      ...sculpt([side * 0.205, 0.055, -0.18], [0.057, 0.034, 0.043], 90, "#b91748", [0, -side * 0.30, 0]),
      ...sculpt([side * 0.225, 0.053, -0.20], [0.016, 0.026, 0.018], 38, "#291f34"),
      ...sculpt([side * 0.20, 0.086, -0.198], [0.072, 0.017, 0.040], 75,
        "#67566c", [-0.1, -side * 0.28, side * 0.60]),
      dot([side * 0.226, 0.068, -0.216], 0.006, "#fff7ed", 0.98),
      ...sculpt([side * 0.09, -0.081, -0.277], [0.095, 0.071, 0.10], 125),
      ...sculpt([side * 0.017, -0.137, -0.363], [0.014, 0.027, 0.012], 35, "#fff8df"),
    );
    for (let claw = 0; claw < 3; claw++) {
      body.push(...sculpt([side * 0.17 + (claw - 1) * 0.039, 0.055, -0.574],
        [0.012, 0.014, 0.040], 20, "#827081", [-0.16, 0, 0]));
    }
    for (let whisker = 0; whisker < 3; whisker++) {
      head.push(...sculpt([side * 0.211, -0.054 + whisker * 0.026, -0.29],
        [0.115, 0.0035, 0.004], 18, "#b5a4b5", [0, side * 0.28, side * (whisker - 1) * 0.18]));
    }
    parts.push({
      id: `${flank}-ear`, parent: "head", at: [side * 0.115, 0.22, 0.03],
      points: [
        ...sculpt([0, 0.34, 0], [0.095, 0.39, 0.059], 430),
        ...sculpt([0, 0.35, -0.048], [0.060, 0.30, 0.019], 240,
          (x, y) => Math.abs(x) > 0.6 ? "#e6afbb" : y > 0.3 ? "#dba1b5" : "#c987a2"),
      ],
    });
  }
  return {
    parts,
    pose(seconds, moving, joints) {
      const breath = moving ? Math.sin(seconds * 3.7) : 0;
      joints.body.scale.set(1 + 0.012 * breath, 1 + 0.016 * breath, 1);
      joints.head.rotation.set(-0.08 + 0.025 * breath,
        moving ? Math.sin(seconds * 1.8) * 0.11 : 0, 0);
      joints["left-ear"].rotation.set(-0.12 + (moving ? 0.10 * Math.sin(seconds * 4.6) : 0), 0, 0.13);
      joints["right-ear"].rotation.set(-0.03 + (moving ? 0.08 * Math.sin(seconds * 4.6 + 1.4) : 0), 0, -0.18);
    },
  };
}
