import { soulGlow } from "./glow-markings.js";
import { scorpionArmor, scorpionFinger, scorpionLeg, scorpionLink, scorpionPincer, scorpionSpike } from "./scorpion-shapes.js";

const shellColor = (x, y, z, index) => y < -0.3 ? "#858e93" : Math.sin(index * 1.79) > 0.88
  ? "#f5eadd" : Math.abs(x) > 0.77 ? "#a6afb0" : "#e7e5da";
const boneColor = (x, y) => y < -0.3 ? "#849194" : "#e5e7de";

export function makeEarthKingScorpion(toolkit) {
  const { ellipsoid } = toolkit;
  const body = [
    ...ellipsoid({ center: [0, 0.38, -0.18], radii: [0.43, 0.20, 0.55], count: 800, color: shellColor, alpha: 0.985 }),
    ...ellipsoid({ center: [0, 0.31, 0.40], radii: [0.34, 0.17, 0.48], count: 520, color: shellColor, alpha: 0.985 }),
    ...scorpionArmor(toolkit, { center: [0, 0.51, -0.17], radii: [0.34, 0.12, 0.39], count: 260, color: boneColor }),
    ...soulGlow(toolkit, { center: [0, 0.38, -0.18], radii: [0.43, 0.20, 0.55], count: 1700,
      pattern: (x, y, z) => y > 0.04 && (Math.abs(x - 0.19 * Math.sin(z * 13)) < 0.075
        || Math.abs(Math.abs(x) - 0.47 - 0.16 * Math.sin(z * 11)) < 0.065), color: "#ff6d32" }),
  ];
  for (let plate = 0; plate < 5; plate++) {
    body.push(...ellipsoid({ center: [0, 0.40 - plate * 0.013, 0.11 + plate * 0.14],
      radii: [0.36 - plate * 0.031, 0.12, 0.11], count: 75, color: boneColor, alpha: 0.99 }));
    body.push(...soulGlow(toolkit, { center: [0, 0.40 - plate * 0.013, 0.11 + plate * 0.14],
      radii: [0.36 - plate * 0.031, 0.12, 0.11], count: 160,
      pattern: (x, y, z) => y > 0.16 && Math.abs(z - 0.21 * Math.sin(x * 8)) < 0.16, color: "#ff7436" }));
  }
  for (const side of [-1, 1]) {
    body.push(...ellipsoid({ center: [side * 0.12, 0.498, -0.646], radii: [0.073, 0.033, 0.026],
      rotation: [0, 0, side * 0.22], count: 50, color: "#3e3632", alpha: 0.995 }));
    body.push(...ellipsoid({ center: [side * 0.12, 0.493, -0.672], radii: [0.046, 0.014, 0.012],
      rotation: [0, 0, side * 0.22], count: 40, color: "#e5531d", alpha: 0.995 }));
    body.push(...scorpionArmor(toolkit, { center: [side * 0.12, 0.523, -0.662], radii: [0.084, 0.024, 0.043],
      rotation: [0, 0, side * 0.22], count: 80, color: "#7f8580" }));
    body.push(...scorpionLink(toolkit, [side * 0.10, 0.30, -0.63], [side * 0.05, 0.24, -0.80],
      0.042, 65, "#7e6962"));
  }
  const parts = [{ id: "body", points: body }];
  const legs = [];
  for (const side of [-1, 1]) {
    const sideName = side < 0 ? "left" : "right";
    for (let leg = 0; leg < 4; leg++) {
      const id = `${sideName}-leg-${leg + 1}`;
      const z = -0.40 + leg * 0.27;
      const spread = 0.67 + Math.sin((leg + 0.5) * Math.PI / 4) * 0.18;
      const reach = (leg - 1.5) * 0.18;
      legs.push({ id, side, phase: leg * 0.83 + side });
      parts.push({ id, parent: "body", at: [side * 0.30, 0.33, z],
        points: scorpionLeg(toolkit, [side * spread * 0.70, 0.05, reach * 0.45],
          [side * spread, -0.30, reach], 0.058, boneColor) });
    }
    const pincer = `${sideName}-pincer`, finger = `${sideName}-finger`;
    parts.push({ id: pincer, parent: "body", at: [side * 0.37, 0.34, -0.51], points: [
      ...scorpionPincer(toolkit, side, { width: 0.27, length: 0.78, color: shellColor, tipColor: "#b35330" }),
      ...soulGlow(toolkit, { center: [side * 0.10, 0.015, -0.250], radii: [0.194, 0.119, 0.140], count: 650,
        pattern: (x, y, z) => y > 0.15 && Math.abs(x - 0.30 * Math.sin(z * 9)) < 0.12, color: "#ff7130" }),
      ...scorpionSpike(toolkit, [side * 0.28, 0.035, -0.16], [side * 0.47, 0.15, -0.23], 0.064, "#bdc7bf"),
      ...scorpionSpike(toolkit, [side * 0.31, 0.035, -0.29], [side * 0.52, 0.13, -0.41], 0.066, "#bdc7bf"),
      ...scorpionSpike(toolkit, [side * 0.31, 0.025, -0.42], [side * 0.47, 0.07, -0.57], 0.055, "#bdc7bf"),
    ] });
    parts.push({ id: finger, parent: pincer, at: [-side * 0.089, 0.02, -0.359],
      points: scorpionFinger(toolkit, side, 0.24, 0.54, boneColor, "#b35330") });
  }
  // Nine individually visible tail bones identify the 4,500-year specimen.
  const tailBones = [
    [0, 0.31, 0.72], [0, 0.47, 0.91], [0, 0.68, 1.01], [0, 0.92, 1.02],
    [0, 1.16, 0.95], [0, 1.37, 0.82], [0, 1.53, 0.63], [0, 1.63, 0.41], [0, 1.62, 0.18],
  ];
  const tailPoints = [];
  for (const [index, center] of tailBones.entries()) {
    tailPoints.push(...ellipsoid({ center: center.map((value, axis) => value - tailBones[0][axis]),
      radii: [0.126 - index * 0.006, 0.142 - index * 0.003, 0.14 - index * 0.002],
      count: 115, color: boneColor, alpha: 0.99 }));
    tailPoints.push(...soulGlow(toolkit, { center: center.map((value, axis) => value - tailBones[0][axis]),
      radii: [0.126 - index * 0.006, 0.142 - index * 0.003, 0.14 - index * 0.002], count: 95,
      pattern: (x, y, z) => Math.abs(y) < 0.13 && z < 0.55, color: "#ff7630" }));
  }
  parts.push({ id: "tail", parent: "body", at: tailBones[0], points: tailPoints });
  parts.push({ id: "stinger", parent: "tail", at: [0, 1.31, -0.54], points: [
    ...ellipsoid({ center: [0, -0.01, -0.075], radii: [0.135, 0.11, 0.16], count: 185,
      color: (x, y) => y > 0.4 ? "#ffbf56" : "#d94224", alpha: 0.985 }),
    ...scorpionLink(toolkit, [0, -0.01, -0.13], [0, -0.13, -0.26], 0.073, 95, "#b72d21"),
    ...scorpionSpike(toolkit, [0, -0.13, -0.26], [0, -0.40, -0.23], 0.043, "#762b2a"),
  ] });
  return {
    parts,
    pose(seconds, moving, joints) {
      const time = moving ? seconds : 0;
      joints.tail.rotation.z = Math.sin(time * 1.1) * 0.045;
      joints.stinger.rotation.x = Math.sin(time * 1.7) * 0.11;
      for (const side of [-1, 1]) {
        const sideName = side < 0 ? "left" : "right";
        joints[`${sideName}-pincer`].rotation.y = side * (0.15 + Math.sin(time * 1.9) * 0.08);
        joints[`${sideName}-finger`].rotation.y = side * (0.20 + Math.sin(time * 2.7) * 0.13);
      }
      for (const { id, side, phase } of legs) {
        const sweep = moving ? Math.sin(time * 2.1 + phase) - Math.sin(phase) : 0;
        joints[id].rotation.y = side * sweep * 0.035;
      }
    },
  };
}
