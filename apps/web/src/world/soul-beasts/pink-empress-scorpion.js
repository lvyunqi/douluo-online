import { soulGlow } from "./glow-markings.js";
import { scorpionArmor, scorpionFinger, scorpionLeg, scorpionLink, scorpionPincer, scorpionSpike } from "./scorpion-shapes.js";

const pinkShell = (x, y, z, index) => y < -0.35 ? "#a14a7a" : Math.sin(index * 2.39) > 0.79
  ? "#f8c4df" : Math.abs(Math.sin(z * 18 + x * 7)) < 0.14 ? "#c35d99" : "#e991bb";

export function makePinkEmpressScorpion(toolkit) {
  const { ellipsoid } = toolkit;
  const body = [
    ...ellipsoid({ center: [0, 0.40, -0.24], radii: [0.30, 0.15, 0.40], count: 650, color: pinkShell, alpha: 0.96 }),
    ...ellipsoid({ center: [0, 0.39, 0.31], radii: [0.36, 0.23, 0.48], count: 760, color: pinkShell, alpha: 0.96 }),
    ...ellipsoid({ center: [0, 0.44, 0.30], radii: [0.22, 0.13, 0.34], count: 220, color: "#ecb7db", alpha: 0.82 }),
    ...scorpionArmor(toolkit, { center: [0, 0.49, -0.24], radii: [0.25, 0.105, 0.32], count: 220,
      color: pinkShell, alpha: 0.97 }),
    ...soulGlow(toolkit, { center: [0, 0.40, -0.24], radii: [0.30, 0.15, 0.40], count: 1250,
      pattern: (x, y, z) => y > 0 && (Math.abs(Math.abs(x) - 0.38 - 0.17 * Math.sin(z * 9)) < 0.09
        || Math.abs(x) < 0.065), color: "#ff338c" }),
    ...soulGlow(toolkit, { center: [0, 0.39, 0.31], radii: [0.36, 0.23, 0.48], count: 1500,
      pattern: (x, y, z) => y > -0.05 && Math.abs(Math.abs(x) - 0.50 - 0.17 * Math.sin(z * 12)) < 0.075,
      color: "#ff338c" }),
  ];
  for (let plate = 0; plate < 5; plate++) {
    body.push(...scorpionArmor(toolkit, { center: [0, 0.54, 0.02 + plate * 0.13],
      radii: [0.27 - Math.abs(plate - 2) * 0.045, 0.065, 0.055], count: 75,
      color: "#f6c0dc", alpha: 0.96 }));
  }
  for (const side of [-1, 1]) {
    for (let eye = 0; eye < 3; eye++) {
      const x = side * (0.065 + eye * 0.065), y = 0.47 - eye * 0.018, z = -0.613 + eye * 0.015;
      body.push(...ellipsoid({ center: [x, y, z], radii: [0.035, 0.023, 0.020],
        count: 30, color: "#5b163c", alpha: 0.995 }));
      body.push(...ellipsoid({ center: [x, y - 0.003, z - 0.016], radii: [0.025, 0.010, 0.010],
        rotation: [0, 0, side * 0.22], count: 25, color: "#ad2857", alpha: 0.995 }));
      body.push(...scorpionArmor(toolkit, { center: [x, y + 0.021, z - 0.005], radii: [0.039, 0.017, 0.027],
        rotation: [0, 0, side * 0.22], count: 45, color: "#8d3b72" }));
    }
    body.push(...scorpionSpike(toolkit, [side * 0.09, 0.36, -0.59], [side * 0.025, 0.25, -0.79], 0.045, "#832352"));
  }
  const parts = [{ id: "body", points: body }];
  const legs = [];
  for (const side of [-1, 1]) {
    const sideName = side < 0 ? "left" : "right";
    for (let leg = 0; leg < 4; leg++) {
      const id = `${sideName}-leg-${leg + 1}`;
      const reach = (leg - 1.5) * 0.27;
      legs.push({ id, side, phase: leg * 0.8 + side * 0.7 });
      parts.push({ id, parent: "body", at: [side * 0.24, 0.38, -0.36 + leg * 0.23],
        points: scorpionLeg(toolkit, [side * 0.51, 0.21, reach * 0.48], [side * 0.85, -0.35, reach],
          0.035, pinkShell) });
    }
    const pincer = `${sideName}-pincer`, finger = `${sideName}-finger`;
    parts.push({ id: pincer, parent: "body", at: [side * 0.24, 0.40, -0.50], points: [
      ...scorpionPincer(toolkit, side, { width: 0.15, length: 0.73, color: pinkShell, tipColor: "#8e285b", alpha: 0.96 }),
      ...soulGlow(toolkit, { center: [side * 0.10, 0.015, -0.234], radii: [0.108, 0.066, 0.131], count: 450,
        pattern: (x, y, z) => y > 0 && Math.abs(x + 0.20 * Math.sin(z * 10)) < 0.14, color: "#ff338c" }),
      ...scorpionSpike(toolkit, [side * 0.19, 0.04, -0.21], [side * 0.32, 0.10, -0.32], 0.038, "#b95794"),
    ] });
    parts.push({ id: finger, parent: pincer, at: [-side * 0.005, 0.02, -0.336],
      points: scorpionFinger(toolkit, side, 0.12, 0.48, pinkShell, "#b7448d") });
  }
  const tailPoints = [];
  const tailCenters = [
    [0, 0, 0], [0.02, 0.17, 0.15], [0.035, 0.38, 0.23], [0.03, 0.61, 0.22],
    [0.01, 0.83, 0.13], [-0.02, 1.00, -0.03], [-0.04, 1.10, -0.22],
  ];
  for (const [index, center] of tailCenters.entries()) {
    tailPoints.push(...ellipsoid({ center, radii: [0.094 - index * 0.005, 0.14, 0.13],
      count: 102, color: pinkShell, alpha: 0.96 }));
    tailPoints.push(...soulGlow(toolkit, { center, radii: [0.094 - index * 0.005, 0.14, 0.13], count: 100,
      pattern: (x, y, z) => Math.abs(x) > 0.45 && Math.abs(y - 0.25 * Math.sin(z * 8)) < 0.17, color: "#ff338c" }));
  }
  parts.push({ id: "tail", parent: "body", at: [0, 0.40, 0.70], points: tailPoints });
  parts.push({ id: "stinger", parent: "tail", at: [-0.04, 1.10, -0.22], points: [
    ...ellipsoid({ center: [0, -0.015, -0.09], radii: [0.09, 0.10, 0.14], count: 150, color: "#b44b92", alpha: 0.98 }),
    ...scorpionLink(toolkit, [0, 0, -0.14], [0, -0.18, -0.23], 0.047, 100, "#8b376c"),
    ...scorpionSpike(toolkit, [0, -0.16, -0.22], [0, -0.37, -0.14], 0.033, "#73204c"),
  ] });
  // The mouth releases the thin pink venom plume described in chapter 84.
  const vapor = [];
  for (let index = 0; index < 44; index++) {
    const t = index / 43, angle = index * 2.39996;
    const radius = 0.10 + t * 0.42;
    vapor.push(toolkit.dot([Math.cos(angle) * radius, t * 0.30 + Math.sin(angle) * radius * 0.35, -0.10 - t * 0.60],
      [0.08 + t * 0.045, 0.047 + t * 0.035, 0.07], index % 3 ? "#eca4d2" : "#d372b6", 0.11));
  }
  parts.push({ id: "venom-vapor", parent: "body", at: [0, 0.38, -0.67], points: vapor });
  return {
    parts,
    pose(seconds, moving, joints) {
      const time = moving ? seconds : 0;
      joints.tail.rotation.z = Math.sin(time * 1.4) * 0.09;
      joints.stinger.rotation.x = Math.sin(time * 1.9) * 0.10;
      joints["venom-vapor"].rotation.y = Math.sin(time * 0.7) * 0.14;
      joints["venom-vapor"].scale.setScalar(1 + Math.sin(time * 1.7) * 0.12);
      for (const side of [-1, 1]) {
        const sideName = side < 0 ? "left" : "right";
        joints[`${sideName}-pincer`].rotation.y = side * (0.32 + Math.sin(time * 2.2) * 0.13);
        joints[`${sideName}-finger`].rotation.y = side * (0.24 + Math.sin(time * 2.9) * 0.18);
      }
      for (const { id, side, phase } of legs) {
        const sweep = moving ? Math.sin(time * 2.5 + phase) - Math.sin(phase) : 0;
        joints[id].rotation.y = side * sweep * 0.05;
      }
    },
  };
}
