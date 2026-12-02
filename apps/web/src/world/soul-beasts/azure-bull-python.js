import { scaledTube } from "./serpent-shapes.js";
import { soulGlow } from "./glow-markings.js";

const coil = [
  [-1.10, 0.03, 0.52], [-0.81, 0.10, 0.81], [-0.10, 0.16, 0.86],
  [0.76, 0.17, 0.56], [0.95, 0.17, -0.06], [0.64, 0.19, -0.59],
  [-0.05, 0.20, -0.69], [-0.69, 0.21, -0.42], [-0.62, 0.24, 0.12],
  [-0.21, 0.31, 0.40], [0.18, 0.40, 0.25],
];
const neck = [
  [0, 0, 0], [0.10, 0.28, -0.10], [0.10, 0.58, -0.19],
  [0.05, 0.86, -0.22], [-0.02, 1.05, -0.31], [-0.03, 1.17, -0.49],
];

function azureScale(t, dorsal, side, row, column) {
  if (dorsal < -0.46) return row % 2 ? "#b5ad74" : "#d0bf86";
  const mottled = Math.sin(row * 0.69 + column * 2.31) * Math.sin(row * 0.27 - column * 0.93);
  if (dorsal > 0.54 && mottled < 0.44) return "#174e51";
  return mottled > 0.28 ? "#5eab98" : dorsal < -0.1 ? "#679788" : "#347e77";
}

export function makeAzureBullPython(toolkit) {
  const { ellipsoid, dot, density } = toolkit;
  const sculpt = (center, radii, count, color, rotation) =>
    ellipsoid({ center, radii, count, color, rotation, alpha: 0.98 });
  const upperMuzzle = sculpt([0, -0.006, -0.385], [0.238, 0.118, 0.385], 550,
    (x, y, z) => y < -0.28 ? "#5c8072" : Math.cos(z * 21 + x * 7) > 0.28 ? "#2e655e" : "#418274");
  for (const point of upperMuzzle) {
    const x = point.p[0] / 0.238;
    const y = (point.p[1] + 0.006) / 0.118;
    point.p[0] = Math.sign(x) * Math.abs(x) ** 0.64 * 0.238;
    point.p[1] = -0.006 + Math.sign(y) * Math.abs(y) ** 0.70 * 0.118;
  }
  const head = [
    ...sculpt([0, 0.040, 0.055], [0.295, 0.211, 0.354], 550,
      (x, y, z) => Math.cos(19 * x + 23 * z - 9 * y) > 0.37 ? "#245c55" : y > 0.24 ? "#428e7c" : "#347568"),
    ...upperMuzzle,
    ...sculpt([0, 0.018, -0.705], [0.278, 0.137, 0.119], 330,
      (x, y) => y > 0.45 ? "#58937e" : Math.abs(x) > 0.65 ? "#2c6556" : "#3e7968"),
    ...sculpt([0, -0.173, -0.424], [0.235, 0.074, 0.341], 265, "#182b27"),
    ...sculpt([0, 0.132, -0.246], [0.164, 0.122, 0.244], 210, "#367d6b"),
    ...scaledTube({ path: [[0, 0.154, -0.283], [0, 0.268, -0.105], [0, 0.304, 0.120], [0, 0.235, 0.352]],
      radiusAt: (t) => 0.012 + 0.055 * Math.sin(Math.PI * t) ** 0.75, density,
      columns: 10, rowsPerUnit: 26, flatten: 0.75, colorAt: () => "#6ba18a" }),
    ...soulGlow(toolkit, { center: [0, 0.132, -0.246], radii: [0.164, 0.122, 0.244], count: 1250,
      pattern: (x, y, z) => y > 0.15 && z < 0.3 && (Math.abs(x) < 0.085 || Math.abs(Math.abs(x) - (0.18 + z * 0.43)) < 0.070),
      color: "#8bfff1" }),
  ];
  const jaw = [
    ...sculpt([0, 0, -0.294], [0.230, 0.057, 0.370], 310, "#6c927b"),
    ...sculpt([0, 0.045, -0.294], [0.213, 0.012, 0.346], 110, "#444c3c"),
  ];
  for (const side of [-1, 1]) {
    head.push(
      ...sculpt([side * 0.288, 0.059, 0.205], [0.096, 0.045, 0.194], 110, "#417d68", [0, side * 0.52, -side * 0.12]),
      ...sculpt([side * 0.224, 0.067, -0.248], [0.080, 0.049, 0.075], 110, "#153b33"),
      ...sculpt([side * 0.248, 0.065, -0.307], [0.047, 0.029, 0.024], 80, "#a5762c"),
      ...sculpt([side * 0.255, 0.065, -0.324], [0.035, 0.022, 0.016], 60, "#f4c260"),
      dot([side * 0.257, 0.065, -0.341], [0.008, 0.020, 0.005], "#152a24", 1),
      dot([side * 0.255 - 0.010, 0.075, -0.343], 0.006, "#fff2ce", 1),
      ...scaledTube({ path: [[side * 0.106, 0.106, -0.369], [side * 0.247, 0.141, -0.292],
        [side * 0.368, 0.169, -0.124], [side * 0.410, 0.213, 0.075]],
        radiusAt: (t) => 0.007 + 0.044 * (1 - t) ** 0.7, density, columns: 10, rowsPerUnit: 30, flatten: 0.67,
        colorAt: (t) => t > 0.65 ? "#8aaf8c" : "#44856f" }),
      ...sculpt([side * 0.128, 0.025, -0.797], [0.077, 0.049, 0.030], 80, "#2f5d4c", [0, 0, -side * 0.17]),
      ...sculpt([side * 0.128, 0.026, -0.821], [0.061, 0.036, 0.014], 65, "#132f27", [0, 0, -side * 0.17]),
      ...scaledTube({
        path: [[side * 0.208, 0.176, 0.130], [side * 0.293, 0.327, 0.277],
          [side * 0.376, 0.504, 0.475], [side * 0.446, 0.578, 0.680], [side * 0.468, 0.552, 0.833]],
        radiusAt: (t) => 0.007 + 0.070 * (1 - t) ** 0.8, density, columns: 11, rowsPerUnit: 30, flatten: 1,
        colorAt: (t) => t < 0.16 ? "#688b6d" : t > 0.87 ? "#efe0b0" : "#c5c69b",
      }),
      ...scaledTube({
        path: [[side * 0.352, 0.455, 0.421], [side * 0.456, 0.587, 0.455], [side * 0.514, 0.648, 0.500]],
        radiusAt: (t) => 0.004 + 0.035 * (1 - t), density, columns: 8, rowsPerUnit: 29, flatten: 1,
        colorAt: () => "#d5d1a3",
      }),
      ...scaledTube({
        path: [[side * 0.231, -0.012, -0.661], [side * 0.406, 0.023, -0.724],
          [side * 0.590, 0.088, -0.554], [side * 0.665, 0.180, -0.318], [side * 0.616, 0.233, -0.109]],
        radiusAt: (t) => 0.003 + 0.022 * (1 - t), density, columns: 8, rowsPerUnit: 28, flatten: 1,
        colorAt: (t) => t > 0.68 ? "#bbd4b1" : "#76b298",
      }),
    );
    for (let ridge = 0; ridge < 3; ridge++) {
      head.push(...scaledTube({
        path: [[side * 0.250, 0.018 - ridge * 0.057, -0.021],
          [side * (0.385 + ridge * 0.036), 0.048 - ridge * 0.052, 0.174],
          [side * (0.540 + ridge * 0.038), 0.148 - ridge * 0.066, 0.389 - ridge * 0.043]],
        radiusAt: (t) => 0.003 + 0.071 * (1 - t) ** 0.75, density, columns: 9, rowsPerUnit: 27, flatten: 0.47,
        colorAt: (t) => t > 0.75 ? "#a6c494" : t > 0.4 ? "#6caa84" : "#3e8069",
      }));
      jaw.push(...scaledTube({
        path: [[side * (0.038 + ridge * 0.049), -0.027, -0.440 + ridge * 0.100],
          [side * (0.058 + ridge * 0.053), -0.168, -0.330 + ridge * 0.100],
          [side * (0.073 + ridge * 0.059), -0.244, -0.158 + ridge * 0.092]],
        radiusAt: (t) => 0.003 + 0.028 * (1 - t), density, columns: 7, rowsPerUnit: 25, flatten: 0.72,
        colorAt: (t) => t > 0.5 ? "#abc2a0" : "#71a487",
      }));
    }
    for (let tooth = 0; tooth < 2; tooth++) {
      head.push(...scaledTube({
        path: [[side * (0.196 + tooth * 0.013), -0.093, -0.625 + tooth * 0.213],
          [side * (0.205 + tooth * 0.013), -0.187, -0.648 + tooth * 0.213],
          [side * (0.175 + tooth * 0.013), -0.267, -0.661 + tooth * 0.213]],
        radiusAt: (t) => 0.004 + 0.029 * (1 - t), density, columns: 9, rowsPerUnit: 45, flatten: 1,
        colorAt: (t) => t > 0.7 ? "#f1e5bc" : "#c8c39d",
      }));
      jaw.push(...sculpt([side * (0.16 + tooth * 0.025), 0.064, -0.516 + tooth * 0.213],
        [0.014, 0.039, 0.017], 25, "#ddd6b2", [0.14, 0, -side * 0.12]));
    }
  }
  const neckPoints = scaledTube({ path: neck, radiusAt: (t) => 0.239 - 0.036 * t, density,
    colorAt: azureScale, rowsPerUnit: 31, columns: 25 });
  const shoulderRunes = neckPoints.filter(({ p: [x, y, z] }) => y > 0.27 && y < 0.96 && z < -0.22
    && Math.abs(Math.sin(y * 22 + Math.abs(x) * 13)) < 0.15);
  neckPoints.push(...shoulderRunes.map((point) => ({ ...point, s: point.s.map((sigma) => sigma * 2.1), c: "#72f9e7", a: 0.14 })),
    ...shoulderRunes.map((point) => ({ ...point, s: point.s.map((sigma) => sigma * 0.72), c: "#92ffed", a: 0.98 })));
  return {
    parts: [
      { id: "coil", points: scaledTube({ path: coil, radiusAt: (t) => 0.025 + 0.215 * Math.sin(t * Math.PI * 0.5) ** 0.75,
        density, colorAt: azureScale, rowsPerUnit: 26, columns: 24 }) },
      { id: "neck", parent: "coil", at: coil.at(-1),
        points: neckPoints },
      { id: "head", parent: "neck", at: neck.at(-1), points: head },
      { id: "jaw", parent: "head", at: [0, -0.279, -0.110], points: jaw },
    ],
    pose(seconds, moving, joints) {
      const phase = moving ? seconds * 1.38 : 0;
      const sway = Math.sin(phase);
      joints.neck.rotation.set(0.025 * Math.sin(phase * 0.71), 0.062 * sway, 0.025 * sway);
      joints.head.rotation.set(-0.032 * Math.sin(phase * 0.71), 0.083 * Math.sin(phase * 0.81), -0.023 * sway);
      joints.jaw.rotation.set(0.018 * (1 - Math.cos(phase * 0.76)), 0, 0);
    },
  };
}
