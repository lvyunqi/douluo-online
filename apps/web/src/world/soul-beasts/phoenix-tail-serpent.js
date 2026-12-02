import { CatmullRomCurve3, Color, Matrix4, Quaternion, Vector3 } from "three";
import { soulGlow } from "./glow-markings.js";

const TAU = Math.PI * 2;
const coil = [
  [-0.99, 0.31, 0.48], [-0.76, 0.23, 0.58], [-0.40, 0.185, 0.73],
  [0.26, 0.166, 0.75], [0.73, 0.171, 0.43], [0.81, 0.177, -0.10],
  [0.48, 0.173, -0.54], [-0.17, 0.174, -0.64], [-0.62, 0.175, -0.40],
  [-0.65, 0.179, 0.01], [-0.38, 0.195, 0.32], [-0.01, 0.229, 0.31], [0.13, 0.315, 0.16],
];
const neck = [
  [-0.09, -0.074, 0.075], [0, 0, 0], [0.075, 0.17, -0.10],
  [0.108, 0.37, -0.24], [0.067, 0.59, -0.34], [-0.014, 0.81, -0.42],
  [-0.082, 0.99, -0.52], [-0.09, 1.05, -0.62],
];

function scalePigment(row, column, phase, radialY) {
  const dapple = Math.sin(row * 2.11 + column * 4.73) * Math.cos(column * 1.19 - row * 0.71);
  if (radialY < -0.44) return row % 2 === 0 ? "#ebc893" : "#d4a36f";
  if (Math.cos(phase * 10 * Math.PI + 2.1 * radialY) > 0.41 && radialY > -0.1) {
    return dapple > 0.28 ? "#376c60" : "#254e48";
  }
  if (radialY > 0.66 || dapple > 0.36) return "#56a28d";
  return radialY > -0.17 ? "#397d70" : "#6a9773";
}

function scaleCloud(path, radiusAt, density, phaseFrom, phaseTo) {
  const curve = new CatmullRomCurve3(path.map((p) => new Vector3(...p)));
  const length = curve.getLength();
  const rows = Math.ceil(length / 0.058 * Math.sqrt(density));
  const columns = Math.max(9, Math.round(19 * Math.sqrt(density)));
  const points = [];
  const tangent = new Vector3(), horizontal = new Vector3(), up = new Vector3(0, 1, 0);
  const dorsal = new Vector3(), radial = new Vector3(), across = new Vector3(), normal = new Vector3();
  const center = new Vector3(), p = new Vector3(), basis = new Matrix4(), q = new Quaternion();
  const color = new Color(), light = new Vector3(-0.55, 0.79, -0.26).normalize();
  for (let row = 0; row <= rows; row++) {
    const t = row / rows;
    const phase = phaseFrom + (phaseTo - phaseFrom) * t;
    const radius = radiusAt(t);
    curve.getPointAt(t, center);
    curve.getTangentAt(t, tangent);
    horizontal.crossVectors(tangent, up).normalize();
    dorsal.crossVectors(horizontal, tangent).normalize();
    for (let column = 0; column < columns; column++) {
      const theta = TAU * (column + 0.5 * (row % 2)) / columns;
      const cos = Math.cos(theta), sin = Math.sin(theta);
      radial.copy(dorsal).multiplyScalar(cos * 0.86).addScaledVector(horizontal, sin);
      p.copy(center).addScaledVector(radial, radius);
      across.copy(dorsal).multiplyScalar(-sin * 0.86).addScaledVector(horizontal, cos).normalize();
      normal.crossVectors(across, tangent).normalize();
      // Pick the outward normal so the scale sheen stays on the exposed side.
      if (normal.dot(radial) < 0) normal.negate();
      across.crossVectors(normal, tangent);
      q.setFromRotationMatrix(basis.makeBasis(tangent, across, normal));
      const shade = 0.58 + 0.54 * Math.max(0, normal.dot(light));
      const pigment = color.set(scalePigment(row, column, phase, cos)).multiplyScalar(shade);
      const lengthSigma = length / rows * (cos < -0.44 ? 0.47 : 0.54);
      const widthSigma = TAU * radius / columns * (cos < -0.44 ? 0.73 : 0.66);
      points.push({
        p: p.toArray(), s: [lengthSigma, widthSigma, 0.010], rotation: q.toArray(),
        c: `#${pigment.getHexString()}`, a: 0.97,
      });
      if (cos > 0.24 && Math.cos(phase * 10 * Math.PI + 2.1 * cos) > 0.82) {
        const marking = p.clone().addScaledVector(normal, 0.006).toArray();
        points.push(
          { p: marking, s: [lengthSigma * 0.8, widthSigma * 0.9, 0.018],
            rotation: q.toArray(), c: "#74ffd0", a: 0.14 },
          { p: marking, s: [lengthSigma * 0.34, widthSigma * 0.42, 0.006],
            rotation: q.toArray(), c: "#93ffda", a: 0.98 },
        );
      }
      if (cos > 0.16 && (row + 2 * column) % 5 === 0) {
        p.addScaledVector(normal, 0.003).addScaledVector(tangent, -lengthSigma * 0.29);
        points.push({
          p: p.toArray(), s: [lengthSigma * 0.28, widthSigma * 0.65, 0.006], rotation: q.toArray(),
          c: `#${pigment.multiplyScalar(1.61).getHexString()}`, a: 0.65,
        });
      }
    }
  }
  return points;
}

const crownProfile = [
  [0, 0.065], [0.12, 0.175], [0.22, 0.204], [0.32, 0.148], [0.45, 0.305],
  [0.53, 0.354], [0.63, 0.232], [0.75, 0.316], [0.81, 0.335], [0.93, 0.182], [1, 0.064],
];

function crownCloud(density) {
  const rows = Math.round(26 * Math.sqrt(density));
  const columns = Math.round(10 * Math.sqrt(density));
  const points = [];
  for (let row = 0; row <= rows; row++) {
    const span = row / rows;
    const next = Math.max(1, crownProfile.findIndex(([sample]) => sample >= span));
    const [t0, h0] = crownProfile[next - 1], [t1, h1] = crownProfile[next];
    const ease = (1 - Math.cos(Math.PI * (span - t0) / (t1 - t0))) * 0.5;
    const height = h0 + (h1 - h0) * ease;
    for (let col = 0; col <= columns; col++) {
      const s = col / columns;
      const red = s < 0.18 ? "#8e262e" : s > 0.91 ? "#b12c37"
        : Math.cos(span * 51 - s * 3.4) > 0.38 ? "#fa7861" : "#e04446";
      const width = 0.009 + 0.044 * Math.sin(s * Math.PI) * Math.sin(span * Math.PI);
      const y = 0.060 + (height - 0.060) * s;
      const z = -0.217 + span * 0.355 + 0.035 * s;
      for (const side of [-1, 1]) {
        points.push({ p: [side * width, y, z], s: [0.009, 0.019, 0.011], c: red, a: 0.96 });
      }
    }
  }
  return points;
}

function headCloud({ ellipsoid, dot, density }) {
  const jade = (x, y, z) => {
    if (y > 0.42) return "#58a28e";
    if (y < -0.34) return "#b0ad79";
    return Math.cos(12 * z + 4 * x + 6 * y) > 0.28 ? "#3c7568" : "#528e76";
  };
  const points = [
    ...ellipsoid({ center: [0, 0.004, 0.022], radii: [0.140, 0.101, 0.155], count: 248, color: jade }),
    ...ellipsoid({ center: [0, -0.001, -0.094], radii: [0.117, 0.074, 0.151], count: 172, color: jade }),
    ...ellipsoid({ center: [0, -0.045, -0.068], radii: [0.105, 0.036, 0.169], count: 115, color: "#efc58f" }),
    ...crownCloud(density),
  ];
  for (const side of [-1, 1]) {
    points.push(
      ...ellipsoid({ center: [side * 0.108, 0.044, -0.069], radii: [0.033, 0.021, 0.055],
        count: 35, color: "#326559", rotation: [0.15, 0, -side * 0.53] }),
      ...ellipsoid({ center: [side * 0.119, 0.019, -0.096], radii: [0.020, 0.026, 0.037],
        count: 45, color: "#382329" }),
      ...ellipsoid({ center: [side * 0.131, 0.021, -0.100], radii: [0.013, 0.019, 0.028],
        count: 37, color: (x, y) => y > 0.2 ? "#ffd87c" : "#e59a38" }),
      dot([side * 0.143, 0.022, -0.104], [0.004, 0.018, 0.004], "#361d25", 1),
      dot([side * 0.141, 0.031, -0.116], 0.005, "#fff0cb", 1),
      dot([side * 0.053, 0.018, -0.224], [0.007, 0.005, 0.009], "#633725", 0.90),
    );
    for (let index = 0; index < 14; index++) {
      const t = index / 13;
      points.push(dot([side * (0.052 + 0.069 * Math.sin(1.58 * t)), -0.039 - 0.005 * t, -0.224 + 0.255 * t],
        [0.0045, 0.004, 0.010], "#70462f", 0.9));
    }
  }
  return points;
}

function tailCloud(density) {
  const points = [];
  const rows = Math.round(16 * Math.sqrt(density));
  const columns = Math.max(4, Math.round(7 * Math.sqrt(density)));
  const lengthwise = new Vector3(), widthwise = new Vector3(), normal = new Vector3();
  const q = new Quaternion(), basis = new Matrix4();
  for (let lobe = -3; lobe <= 3; lobe++) {
    const angle = 0.76 + lobe * 0.20;
    const length = 0.53 - 0.032 * Math.abs(lobe);
    const lift = 0.24 + 0.042 * (3 - Math.abs(lobe));
    const x = -Math.cos(angle), z = Math.sin(angle);
    lengthwise.set(x * length, lift, z * length).normalize();
    widthwise.set(z, 0, -x);
    normal.crossVectors(lengthwise, widthwise);
    const rotation = q.setFromRotationMatrix(basis.makeBasis(lengthwise, widthwise, normal)).toArray();
    for (let row = 0; row <= rows; row++) {
      const t = row / rows;
      const width = (0.017 + 0.057 * Math.sin(Math.PI * t) ** 0.60) * (0.59 + t * 0.41);
      for (let column = 0; column <= columns; column++) {
        const across = (column / columns) * 2 - 1;
        const edge = Math.abs(across);
        const pigment = t > 0.83 ? "#8b2b39" : t < 0.20 ? "#9b4434" : edge > 0.75 ? "#ab3339"
          : edge < 0.20 ? "#f39364" : Math.sin(t * 34 - edge * 4) > 0.58 ? "#f16b50" : "#d24b48";
        points.push({
          p: [x * length * t + across * width * z, lift * t + (1 - edge * edge) * 0.018 * Math.sin(Math.PI * t),
            z * length * t - across * width * x],
          s: [0.021 / Math.sqrt(density), Math.max(0.005, width / columns * 1.26), 0.007], rotation,
          c: pigment, a: 0.96,
        });
      }
    }
  }
  return points;
}

function wingCloud(side, density) {
  const points = [];
  const rows = Math.round(13 * Math.sqrt(density));
  const columns = Math.max(4, Math.round(8 * Math.sqrt(density)));
  for (let row = 0; row <= rows; row++) {
    const t = row / rows;
    const chord = 0.017 + 0.100 * Math.sin(Math.PI * t) ** 0.83;
    for (let col = 0; col <= columns; col++) {
      const s = (col / columns) * 2 - 1;
      const y = -0.16 * t + chord * s;
      const z = 0.188 * t + 0.058 * s * Math.sin(Math.PI * t);
      const silverRib = Math.cos(s * 12 + t * 4.7) > 0.84;
      const color = Math.abs(s) > 0.81 ? "#a84840" : silverRib ? "#f5b283" : "#de795e";
      points.push({ p: [side * t * 0.26, y, z], s: [0.018, 0.017, 0.010], c: color, a: 0.87 });
    }
  }
  return points;
}

export function makePhoenixTailSerpent(toolkit) {
  const { density } = toolkit;
  const parts = [
    { id: "coil", points: scaleCloud(coil, (t) => 0.033 + 0.125 * Math.sin(Math.PI * t * 0.55) ** 0.66, density, 0, 0.77) },
    { id: "neck", parent: "coil", at: coil.at(-1),
      points: scaleCloud(neck, (t) => 0.158 - 0.067 * t ** 1.3, density, 0.75, 1) },
    { id: "head", parent: "neck", at: neck.at(-1), points: [
      ...headCloud(toolkit),
      ...soulGlow(toolkit, { center: [0, 0.004, 0.022], radii: [0.140, 0.101, 0.155],
        count: 950, color: "#9dffba",
        pattern: (x, y, z) => y > 0.18 && Math.abs(Math.abs(x) - 0.43 - z * 0.18) < 0.055 }),
    ] },
    { id: "tail-fan", parent: "coil", at: coil[0], points: tailCloud(density) },
  ];
  for (const side of [-1, 1]) {
    parts.push({ id: side < 0 ? "left-wing" : "right-wing", parent: "neck", at: [side * 0.115, 0.67, -0.35],
      points: wingCloud(side, density) });
  }
  return {
    parts,
    pose(seconds, moving, joints) {
      const phase = moving ? seconds * 2.3 : 0;
      const lift = Math.sin(phase * 0.79);
      const sway = Math.sin(phase);
      joints.neck.rotation.set(0.052 * lift, 0.092 * sway, 0.067 * sway);
      joints.head.rotation.set(-0.075 * lift, 0.11 * Math.sin(phase * 0.78), -0.042 * sway);
      joints["tail-fan"].rotation.set(0.076 * Math.sin(phase * 0.65), -0.080 * sway, 0.038 * lift);
      const flare = 0.25 * Math.sin(phase * 2.2);
      joints["left-wing"].rotation.set(0.055 * lift, -0.10 - flare, -0.11 * sway);
      joints["right-wing"].rotation.set(0.055 * lift, 0.10 + flare, 0.11 * sway);
    },
  };
}
