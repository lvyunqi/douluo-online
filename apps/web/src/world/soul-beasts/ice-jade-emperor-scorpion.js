import { soulGlow } from "./glow-markings.js";
import { scorpionArmor, scorpionCrystal, scorpionFinger, scorpionLeg, scorpionLink, scorpionPincer, scorpionSpike } from "./scorpion-shapes.js";

const iceColor = (x, y, z, index) => y < -0.30 ? "#63aaa9" : Math.sin(index * 2.1) > 0.80
  ? "#ffffff" : Math.abs(x) > 0.74 ? "#9bd8d1" : "#d6f3ee";
const jadeColor = (x, y, z, index) => Math.sin(index * 1.3) > 0.8 ? "#8ce8b8" : y < -0.25 ? "#147260" : "#39b997";

export function makeIceJadeEmperorScorpion(toolkit) {
  const { ellipsoid } = toolkit;
  const body = [];
  // The broad, four-tier forebody contrasts with the narrow jade tail.
  for (let tier = 0; tier < 4; tier++) {
    body.push(...ellipsoid({ center: [0, 0.37 + tier * 0.036, -0.47 + tier * 0.245],
      radii: [0.26 + tier * 0.04, 0.16, 0.25], count: 260, color: iceColor, alpha: 0.99 }));
    body.push(...scorpionArmor(toolkit, { center: [0, 0.47 + tier * 0.036, -0.47 + tier * 0.245],
      radii: [0.25 + tier * 0.035, 0.09, 0.23], count: 110, color: iceColor }));
    body.push(...soulGlow(toolkit, { center: [0, 0.37 + tier * 0.036, -0.47 + tier * 0.245],
      radii: [0.26 + tier * 0.04, 0.16, 0.25], count: 650,
      pattern: (x, y, z) => y > 0 && (Math.abs(Math.abs(x) - 0.56 - 0.20 * Math.sin(z * 10)) < 0.08
        || Math.abs(z - 0.17 * Math.sin(x * 9)) < 0.10), color: "#31f3e9" }));
    for (const side of [-1, 1]) {
      body.push(...scorpionCrystal(toolkit, [side * (0.12 + tier * 0.01), 0.50 + tier * 0.036, -0.49 + tier * 0.245],
        0.074, 0.058));
    }
    body.push(...scorpionCrystal(toolkit, [0, 0.53 + tier * 0.036, -0.44 + tier * 0.245], 0.077, 0.066));
  }
  for (const side of [-1, 1]) {
    body.push(...ellipsoid({ center: [side * 0.105, 0.467, -0.687], radii: [0.061, 0.029, 0.024],
      rotation: [0, 0, side * 0.20], count: 45, color: "#1e5b59", alpha: 0.995 }));
    body.push(...ellipsoid({ center: [side * 0.105, 0.462, -0.710], radii: [0.039, 0.013, 0.011],
      rotation: [0, 0, side * 0.20], count: 40, color: "#edbf4b", alpha: 0.995 }));
    body.push(...scorpionArmor(toolkit, { center: [side * 0.105, 0.491, -0.699], radii: [0.070, 0.024, 0.039],
      rotation: [0, 0, side * 0.20], count: 80, color: "#589e9b" }));
    body.push(...scorpionLink(toolkit, [side * 0.07, 0.32, -0.65], [side * 0.025, 0.26, -0.78], 0.033, 65, "#f1ffff"));
  }
  const parts = [{ id: "body", points: body }];
  const legs = [];
  for (const side of [-1, 1]) {
    const sideName = side < 0 ? "left" : "right";
    // Ice Empress has six walking legs, matching the chapter 40.3 description.
    for (let leg = 0; leg < 3; leg++) {
      const id = `${sideName}-leg-${leg + 1}`;
      const reach = (leg - 1) * 0.30;
      const knee = [side * 0.56, 0.15, reach * 0.55];
      legs.push({ id, side, phase: leg * 1.1 + side });
      parts.push({ id, parent: "body", at: [side * 0.29, 0.35, -0.35 + leg * 0.32], points: [
        ...scorpionLeg(toolkit, knee, [side * 0.91, -0.32, reach], 0.047, iceColor),
        ...scorpionCrystal(toolkit, [side * 0.30, 0.105, reach * 0.30], 0.064, 0.045),
        ...scorpionCrystal(toolkit, knee, 0.069, 0.049),
      ] });
    }
    const pincer = `${sideName}-pincer`, finger = `${sideName}-finger`;
    const pincerPoints = scorpionPincer(toolkit, side,
      { width: 0.26, length: 0.95, color: iceColor, tipColor: "#f0ffff" });
    pincerPoints.push(...soulGlow(toolkit, { center: [side * 0.10, 0.015, -0.304],
      radii: [0.187, 0.114, 0.171], count: 600,
      pattern: (x, y, z) => y > 0 && Math.abs(Math.abs(x) - 0.32 - 0.19 * Math.sin(z * 11)) < 0.13,
      color: "#31f3e9" }));
    pincerPoints.push(...scorpionSpike(toolkit, [side * 0.28, 0.045, -0.22], [side * 0.43, 0.14, -0.34],
      0.052, "#efffff"));
    for (let stud = 0; stud < 3; stud++) {
      pincerPoints.push(...scorpionCrystal(toolkit, [side * 0.11, 0.12, -0.19 - stud * 0.10], 0.060, 0.052));
    }
    parts.push({ id: pincer, parent: "body", at: [side * 0.34, 0.38, -0.49], points: pincerPoints });
    parts.push({ id: finger, parent: pincer, at: [-side * 0.082, 0.03, -0.437],
      points: scorpionFinger(toolkit, side, 0.235, 0.66, iceColor, "#f0ffff") });
  }
  const tailCenters = [[0, 0.40, 0.66], [0, 0.68, 0.91], [0, 1.02, 0.97], [0, 1.35, 0.78], [0, 1.51, 0.43]];
  for (let segment = 0; segment < 5; segment++) {
    const center = tailCenters[segment];
    const parentCenter = segment ? tailCenters[segment - 1] : [0, 0, 0];
    const radius = 0.16 - segment * 0.019;
    const points = ellipsoid({ radii: [radius, 0.22 - segment * 0.012, 0.20 - segment * 0.010],
      rotation: [(segment - 1) * 0.28, 0, 0], count: 200, color: jadeColor, alpha: 0.99 });
    points.push(...soulGlow(toolkit, { radii: [radius, 0.22 - segment * 0.012, 0.20 - segment * 0.010],
      rotation: [(segment - 1) * 0.28, 0, 0], count: 210,
      pattern: (x, y, z) => Math.abs(y + 0.23 * Math.sin(z * 9)) < 0.13, color: "#31f3e9" }));
    if (segment === 4) points.push(...scorpionCrystal(toolkit, [0, 0.13, 0.01], 0.075, 0.060));
    parts.push({ id: `tail-${segment + 1}`, parent: segment ? `tail-${segment}` : "body",
      at: center.map((value, axis) => value - parentCenter[axis]), points });
  }
  parts.push({ id: "stinger", parent: "tail-5", at: [0, -0.015, -0.10], points: [
    ...ellipsoid({ center: [0, -0.01, -0.08], radii: [0.10, 0.095, 0.15], count: 165, color: jadeColor, alpha: 0.99 }),
    ...scorpionLink(toolkit, [0, -0.01, -0.14], [0, -0.14, -0.27], 0.055, 105, "#d9f4ef"),
    ...scorpionSpike(toolkit, [0, -0.14, -0.27], [0, -0.42, -0.21], 0.039, "#f7ffff"),
  ] });
  return {
    parts,
    pose(seconds, moving, joints) {
      const time = moving ? seconds : 0;
      for (let segment = 1; segment <= 5; segment++) {
        joints[`tail-${segment}`].rotation.z = Math.sin(time * 1.25) * (0.015 + segment * 0.003);
      }
      joints.stinger.rotation.x = Math.sin(time * 1.8) * 0.09;
      for (const side of [-1, 1]) {
        const sideName = side < 0 ? "left" : "right";
        joints[`${sideName}-pincer`].rotation.y = side * (0.22 + Math.sin(time * 1.5) * 0.08);
        joints[`${sideName}-finger`].rotation.y = side * (0.18 + Math.sin(time * 2.4) * 0.12);
      }
      for (const { id, side, phase } of legs) {
        const sweep = moving ? Math.sin(time * 2 + phase) - Math.sin(phase) : 0;
        joints[id].rotation.y = side * sweep * 0.035;
      }
    },
  };
}
