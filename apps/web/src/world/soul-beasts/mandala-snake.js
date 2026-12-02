import { scaledTube } from "./serpent-shapes.js";
import { soulGlow } from "./glow-markings.js";

const body = [
  [-1.40, 0.035, 0.50], [-1.15, 0.09, 0.67], [-0.70, 0.11, 0.61],
  [-0.38, 0.12, 0.20], [-0.04, 0.13, -0.10], [0.43, 0.14, 0.05],
  [0.69, 0.14, 0.43], [0.55, 0.16, 0.83], [0.05, 0.18, 0.90],
  [-0.29, 0.21, 0.66], [-0.11, 0.23, 0.40],
];
const neck = [
  [0, 0, 0], [0.18, 0.12, -0.20], [0.24, 0.33, -0.45],
  [0.17, 0.51, -0.67], [0.04, 0.55, -0.80],
];

function greenScale(t, dorsal, side, row, column) {
  if (dorsal < -0.50) return row % 2 ? "#a4a24d" : "#c1b965";
  const diagonal = Math.cos(row * 0.58 + column * 0.76);
  if (Math.abs(dorsal + 0.12) < 0.19) return diagonal > 0.25 ? "#b3ae4d" : "#687c37";
  if (diagonal > 0.42) return "#173c2c";
  return (row + column) % 7 === 0 ? "#627b39" : dorsal > 0.6 ? "#28593a" : "#3a6b41";
}

export function makeMandalaSnake(toolkit) {
  const { ellipsoid, dot, density } = toolkit;
  const sculpt = (center, radii, count, color, rotation) =>
    ellipsoid({ center, radii, count, color, rotation, alpha: 0.98 });
  const head = [
    ...scaledTube({ path: [[0, 0, 0.11], [0, 0.006, -0.045], [0, -0.007, -0.300]],
      radiusAt: (t) => 0.222 * (1 - t * 0.70), density, colorAt: greenScale,
      rowsPerUnit: 45, columns: 28, flatten: 0.48 }),
    ...sculpt([0, -0.066, -0.102], [0.145, 0.016, 0.181], 170, "#9d9d50"),
    ...sculpt([0, -0.040, -0.169], [0.121, 0.021, 0.120], 95, "#282e20"),
    ...soulGlow(toolkit, { center: [0, 0.006, -0.045], radii: [0.186, 0.085, 0.122], count: 950,
      pattern: (x, y, z) => y > 0.45 && Math.abs(Math.abs(x) - (0.13 + 0.52 * z)) < 0.08,
      color: "#b8ff50" }),
  ];
  for (const side of [-1, 1]) {
    head.push(
      ...sculpt([side * 0.173, 0.038, -0.025], [0.053, 0.044, 0.061], 65, "#173f2a"),
      ...sculpt([side * 0.190, 0.044, -0.039], [0.030, 0.022, 0.033], 50, "#ae2735"),
      ...sculpt([side * 0.206, 0.047, -0.050], [0.013, 0.016, 0.019], 35, "#ec4a4c"),
      dot([side * 0.217, 0.048, -0.052], [0.004, 0.019, 0.010], "#251a21", 1),
      dot([side * 0.216, 0.061, -0.065], 0.005, "#ffd4b2", 1),
      ...sculpt([side * 0.165, 0.067, -0.029], [0.054, 0.019, 0.063], 80, "#294725", [0, 0, side * 0.37]),
      ...scaledTube({ path: [[side * 0.090, -0.018, -0.183], [side * 0.092, -0.070, -0.209], [side * 0.071, -0.119, -0.225]],
        radiusAt: (t) => 0.003 + 0.016 * (1 - t), density, columns: 8, rowsPerUnit: 45, flatten: 1,
        colorAt: () => "#f0dfb0" }),
      dot([side * 0.039, 0.020, -0.324], [0.008, 0.005, 0.005], "#172d1d", 1),
    );
  }
  const tongue = [];
  for (let index = 0; index < 20; index++) {
    const t = index / 19;
    tongue.push(dot([0, 0.004 * Math.sin(t * Math.PI), -t * 0.121], [0.005, 0.003, 0.009], "#a9414e", 0.98));
  }
  for (const side of [-1, 1]) {
    for (let index = 0; index < 10; index++) {
      const t = index / 9;
      tongue.push(dot([side * 0.032 * t, 0, -0.118 - t * 0.065], [0.004, 0.003, 0.008], "#c65b64", 0.98));
    }
  }
  const bodyPoints = scaledTube({ path: body, radiusAt: (t) => 0.014 + 0.150 * Math.sin(t * Math.PI * 0.5) ** 0.63,
    density, colorAt: greenScale, rowsPerUnit: 30, columns: 21 });
  const venomScales = bodyPoints.filter(({ p: [x, y, z] }) => y > 0.18
    && Math.abs(Math.sin(z * 17 + Math.abs(x) * 8)) < 0.12);
  bodyPoints.push(...venomScales.map((point) => ({ ...point, s: point.s.map((sigma) => sigma * 2.1), c: "#b9ff4c", a: 0.14 })),
    ...venomScales.map((point) => ({ ...point, s: point.s.map((sigma) => sigma * 0.73), c: "#ceff76", a: 0.98 })));
  return {
    parts: [
      { id: "body", points: bodyPoints },
      { id: "neck", parent: "body", at: body.at(-1), points: scaledTube({ path: neck,
        radiusAt: (t) => 0.164 - 0.055 * t, density, colorAt: greenScale, rowsPerUnit: 33, columns: 21 }) },
      { id: "head", parent: "neck", at: neck.at(-1), points: head },
      { id: "tongue", parent: "head", at: [0, -0.042, -0.306], points: tongue },
    ],
    pose(seconds, moving, joints) {
      const phase = moving ? seconds * 2.35 : 0;
      const sway = Math.sin(phase);
      joints.neck.rotation.set(0.035 * Math.sin(phase * 0.68), 0.106 * sway, -0.031 * sway);
      joints.head.rotation.set(-0.035 * Math.sin(phase * 0.68), 0.085 * Math.sin(phase * 0.83), 0.023 * sway);
      joints.tongue.rotation.set(0.055 * Math.sin(phase * 3.1), 0.065 * Math.sin(phase * 2.7), 0);
      joints.tongue.scale.set(1, 1, 0.62 + 0.38 * Math.cos(phase * 2.4) ** 4);
    },
  };
}
