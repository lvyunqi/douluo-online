import { soulGlow } from "./glow-markings.js";

const SEGMENTS = 10;

export function makeSkydreamIceworm(toolkit) {
  const { ellipsoid, dot } = toolkit;
  const sculpt = (center, radii, count, color, rotation) =>
    ellipsoid({ center, radii, count, color, rotation, alpha: 0.98 });
  const parts = [];
  const anchors = [];
  for (let index = 0; index < SEGMENTS; index++) {
    const t = index / (SEGMENTS - 1);
    const radius = 0.320 - 0.155 * t ** 2.5;
    const center = [0, radius + 0.035, -0.905 + index * 0.226];
    anchors.push(center);
    const points = sculpt([0, 0, 0], [radius, radius * 0.91, 0.170 - 0.031 * t], 430,
      (x, y, z) => {
        // Each segment carries one equatorial gold band, giving ten bands in total.
        if (Math.abs(z) < 0.115) return y > 0.25 ? "#f5d478" : "#cba352";
        const sheen = Math.sin(7 * x + 4 * y + index * 1.7);
        if (y < -0.45) return "#bfd4df";
        return sheen > 0.33 ? "#f4f5eb" : y > 0.2 ? "#e5f4f7" : "#d4e4ec";
      });
    points.push(...soulGlow(toolkit, { center: [0, 0, 0], radii: [radius, radius * 0.91, 0.170 - 0.031 * t], count: 390,
      pattern: (x, y, z) => y > -0.17 && Math.abs(z) > 0.27 && Math.abs(Math.abs(x) - (0.18 + y * 0.62)) < 0.078,
      color: "#8ee8ff" }));
    if (index > 0 && index < 8) {
      for (const side of [-1, 1]) {
        points.push(
          ...sculpt([side * radius * 0.69, -radius * 0.73, 0.015], [0.052, 0.075, 0.066], 43, "#d7e3df", [0, 0, side * 0.30]),
          ...sculpt([side * radius * 0.79, -radius * 0.91, -0.009], [0.055, 0.031, 0.064], 32, "#b8cacb"),
        );
      }
    }
    parts.push({ id: index === 0 ? "body" : `segment-${index}`, at: center, points });
  }
  const head = [
    ...sculpt([0, 0, -0.069], [0.314, 0.278, 0.289], 610,
      (x, y, z) => y > 0.22 ? "#eef6f2" : y < -0.46 ? "#bdcfd9" : "#dcecf0"),
    ...sculpt([0, -0.113, -0.270], [0.142, 0.089, 0.084], 140, "#d9e7e4"),
    ...sculpt([0, -0.123, -0.346], [0.078, 0.010, 0.013], 58, "#677c84"),
    ...soulGlow(toolkit, { center: [0, 0, -0.069], radii: [0.314, 0.278, 0.289], count: 1000,
      pattern: (x, y, z) => z < -0.65 && y > 0.10 && Math.abs(Math.abs(x) - (0.13 + y * 0.45)) < 0.047,
      color: "#a3efff" }),
  ];
  for (const side of [-1, 1]) {
    head.push(
      ...sculpt([side * 0.166, 0.041, -0.313], [0.049, 0.028, 0.018], 72, "#797d5a"),
      ...sculpt([side * 0.166, 0.043, -0.327], [0.037, 0.022, 0.009], 62, "#f2cc60"),
      dot([side * 0.166, 0.043, -0.336], [0.008, 0.019, 0.004], "#3f493d", 1),
      dot([side * 0.166 - 0.010, 0.053, -0.340], 0.005, "#fff6b4", 1),
      ...sculpt([side * 0.151, 0.083, -0.318], [0.082, 0.023, 0.025], 72, "#8faebe", [0, 0, side * 0.47]),
      ...sculpt([side * 0.072, -0.108, -0.340], [0.013, 0.026, 0.012], 22, "#718e99", [0, 0, -side * 0.49]),
    );
  }
  parts.push({ id: "head", parent: "body", at: [0, 0.096, -0.206], points: head });
  return {
    parts,
    pose(seconds, moving, joints) {
      const phase = moving ? seconds * 2.1 : 0;
      const amplitude = moving ? 1 : 0;
      for (let index = 0; index < SEGMENTS; index++) {
        const joint = joints[index === 0 ? "body" : `segment-${index}`];
        const [x, y, z] = anchors[index];
        const wave = phase - index * 0.47;
        joint.position.set(x + amplitude * 0.020 * Math.sin(wave), y + amplitude * 0.012 * (1 + Math.sin(wave * 1.2)), z);
        joint.rotation.set(0, amplitude * 0.035 * Math.cos(wave), amplitude * 0.023 * Math.sin(wave));
      }
      joints.head.rotation.set(amplitude * 0.045 * Math.sin(phase * 0.68), amplitude * 0.060 * Math.sin(phase * 0.81), 0);
    },
  };
}
