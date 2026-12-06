import { Color, Matrix4, Quaternion, Vector3 } from "three";
import faceCharts from "./gale-wolf-face.json" with { type: "json" };

const clamp = value => Math.max(0, Math.min(1, value));
const mix = (a, b, t) => a + (b - a) * t;
const tau = Math.PI * 2;

// Head-local hinge behind the lower canine row. Negative X opens the mouth.
export const GALE_WOLF_JAW_PIVOT = Object.freeze([0, -0.075, -0.020]);

// Z, dorsal height, ventral height and half width in the head joint's space.
// The long nasal bridge and forehead form one surface through the cheek bones.
const skullSections = [
  [-0.289, -0.098, -0.141, 0.032],
  [-0.252, -0.070, -0.138, 0.043],
  [-0.208, -0.043, -0.130, 0.051],
  [-0.166, 0.052, -0.121, 0.073],
  [-0.137, 0.083, -0.117, 0.095],
  [-0.109, 0.092, -0.119, 0.106],
  [-0.072, 0.113, -0.131, 0.122],
  [-0.020, 0.119, -0.151, 0.126],
  [0.037, 0.105, -0.156, 0.117],
  [0.092, 0.060, -0.132, 0.087],
  [0.136, -0.015, -0.092, 0.038],
  [0.150, -0.050, -0.068, 0.005],
];

// Mandible sections in the same coordinates as the skull.
const jawSections = [
  [-0.253, -0.175, -0.199, 0.020],
  [-0.233, -0.174, -0.209, 0.034],
  [-0.204, -0.168, -0.222, 0.049],
  [-0.161, -0.150, -0.226, 0.067],
  [-0.119, -0.125, -0.204, 0.088],
  [-0.070, -0.092, -0.180, 0.113],
  [-0.027, -0.072, -0.164, 0.122],
  [0.009, -0.128, -0.159, 0.051],
  [0.021, -0.149, -0.154, 0.005],
];

function sectionAt(sections, z) {
  let index = 1;
  while (index < sections.length - 1 && sections[index][0] < z) index++;
  const a = sections[index - 1], b = sections[index];
  const previous = sections[Math.max(0, index - 2)];
  const next = sections[Math.min(sections.length - 1, index + 1)];
  const span = b[0] - a[0], t = clamp((z - a[0]) / span);
  return [1, 2, 3].map(component => {
    const startSlope = (b[component] - previous[component]) / (b[0] - previous[0]);
    const endSlope = (next[component] - a[component]) / (next[0] - a[0]);
    return mix(a[component], b[component], t * t * (3 - 2 * t))
      + span * t * (1 - t) * ((1 - t) * startSlope - t * endSlope);
  });
}

const charts = Object.fromEntries(["side", "front"].map(id => [id, {
  ...faceCharts[id],
  values: Uint8Array.from(atob(faceCharts[id].luminance), character => character.charCodeAt(0)),
}]));

function chartValue(chart, x, y) {
  const [left, top, right, bottom] = chart.box;
  const u = clamp((x - left) / (right - left)) * (chart.width - 1);
  const v = clamp((y - top) / (bottom - top)) * (chart.height - 1);
  const column = Math.floor(u), row = Math.floor(v), offset = row * chart.width + column;
  const dx = column < chart.width - 1 ? 1 : 0, dy = row < chart.height - 1 ? chart.width : 0;
  return mix(mix(chart.values[offset], chart.values[offset + dx], u % 1),
    mix(chart.values[offset + dy], chart.values[offset + dy + dx], u % 1), v % 1);
}

function coatColor(z, angle, index = 0, position) {
  const [top, bottom, width] = sectionAt(skullSections, z);
  const y = position?.y ?? mix(bottom, top, (1 + Math.cos(angle)) / 2);
  const x = position?.x ?? Math.sin(angle) * width;
  // The concept's nose is (14, 432), eyes (89, 372)/(1307, 366),
  // and ear tips (122, 245)/(1277, 262). Both views retain the 494 px height scale.
  const imageY = 844 - (0.952 + y) * 494;
  const side = chartValue(charts.side, 14 + (z + 0.306) * 494, imageY);
  const front = chartValue(charts.front, 1336 + x * 400, imageY);
  const frontal = clamp((-0.055 - z) * 7) * (1 - Math.abs(Math.sin(angle)) * 0.45);
  const value = mix(side, front, frontal) * 1.06 + Math.sin(index * 91.137 + z * 753) * 8;
  const channel = offset => Math.round(Math.max(0, Math.min(255, value + offset)));
  return (channel(-7) << 16) + (channel(2) << 8) + channel(10);
}

export function makeGaleWolfHead({ sculpt, strand, density }) {
  const head = [], jaw = [], ears = [];
  const light = new Vector3(-0.46, 0.72, -0.52).normalize();
  const matrix = new Matrix4(), orientation = new Quaternion(), pigment = new Color();
  const tangent = new Vector3(), across = new Vector3(), normal = new Vector3();
  const stepU = new Vector3(), stepV = new Vector3();
  const resolution = Math.sqrt(density);

  function surfacePoint(position, du, dv, color, thickness = 0.0015, lit = true) {
    tangent.copy(du).normalize();
    normal.crossVectors(du, dv).normalize();
    across.crossVectors(normal, tangent).normalize();
    orientation.setFromRotationMatrix(matrix.makeBasis(tangent, across, normal));
    const width = Math.max(0.0007, Math.abs(dv.dot(across)) * 0.76);
    pigment.set(color).multiplyScalar(lit ? 0.79 + 0.24 * Math.max(0, normal.dot(light)) : 1);
    return {
      p: position.toArray(),
      s: [Math.max(0.0007, du.length() * 0.76), width, thickness],
      c: `#${pigment.getHexString()}`,
      a: 0.99,
      rotation: orientation.toArray(),
    };
  }

  function samplePatch(points, rows, columns, positionAt, colorAt, thickness, lit = true, jawWeightAt) {
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const u = (row + 0.5) / rows, v = (column + 0.5) / columns;
        const position = positionAt(u, v);
        stepU.copy(positionAt(u + 0.001, v)).sub(position).multiplyScalar(1000 / rows);
        stepV.copy(positionAt(u, v + 0.001)).sub(position).multiplyScalar(1000 / columns);
        const point = surfacePoint(position, stepU, stepV, colorAt(u, v, row * columns + column), thickness, lit);
        if (jawWeightAt) point.jawWeight = jawWeightAt(u, v);
        points.push(point);
      }
    }
  }

  function loftPosition(sections, z, angle) {
    const [top, bottom, width] = sectionAt(sections, z);
    const sin = Math.sin(angle), cos = Math.cos(angle);
    const cheek = 1 + 0.075 * Math.exp(-(((z + 0.018) / 0.078) ** 2)) * clamp(-cos);
    const position = new Vector3(sin * width * cheek, mix(bottom, top, (1 + cos) / 2), z);
    if (sections === jawSections) position.y = mix(top, bottom, ((1 - cos) / 2) ** 4);
    if (sections === skullSections) {
      const eye = Math.exp(-(((z + 0.127) / 0.027) ** 2)
        - ((Math.abs(Math.atan2(sin, cos)) - 1.02) / 0.14) ** 2);
      position.x -= Math.sign(sin) * eye * 0.006;
    }
    return position;
  }

  const skullStart = skullSections[0][0], skullEnd = skullSections.at(-1)[0];
  const skullPoint = (u, v) => loftPosition(skullSections, mix(skullStart, skullEnd, u), tau * v);
  samplePatch(head, Math.ceil(64 * resolution), Math.ceil(58 * resolution), skullPoint,
    (u, v, index) => coatColor(mix(skullStart, skullEnd, u), v * tau, index), 0.0021);

  // Short guard hairs follow the nasal bridge and lie back over the cheek.
  const follicles = Math.max(120, Math.round(3300 * density));
  for (let index = 0; index < follicles; index++) {
    const u = (index + 0.5) / follicles;
    const z = mix(skullStart, skullEnd - 0.008, u), angle = index * 2.39996323;
    const position = loftPosition(skullSections, z, angle);
    const dz = loftPosition(skullSections, z + 0.0005, angle).sub(position);
    const da = loftPosition(skullSections, z, angle + 0.001).sub(position);
    const n = new Vector3().crossVectors(dz, da).normalize();
    const direction = new Vector3(position.x * 1.7, -0.20, 1);
    direction.addScaledVector(n, -direction.dot(n)).normalize();
    const cheek = clamp((z + 0.10) * 9) * clamp(0.9 - Math.cos(angle));
    const length = (0.014 + 0.025 * cheek) * (0.55 + 0.45 * Math.sin(index * 14.37) ** 2);
    const root = position.addScaledVector(n, 0.0050);
    const tip = root.clone().addScaledVector(direction, length).addScaledVector(n, length * 0.10);
    head.push(...strand(root.toArray(), tip.toArray(), 0.00135 / resolution, coatColor(z, angle, index + 17)));
  }

  const jawStart = jawSections[0][0], jawEnd = jawSections.at(-1)[0];
  const jawPoint = (u, v) => loftPosition(jawSections, mix(jawStart, jawEnd, u), v * tau);
  samplePatch(jaw, Math.ceil(44 * resolution), Math.ceil(34 * resolution), jawPoint,
    (u, v, index) => Math.cos(v * tau) > 0.45 ? "#34313a" : coatColor(-0.12, v * tau, index), 0.0015);

  // The nasal leather ends at the retained landmark [0, -0.118, -0.306].
  head.push(
    ...sculpt([0, -0.118, -0.294], [0.032, 0.026, 0.014], 160, "#17212a"),
    ...sculpt([0, -0.108, -0.303], [0.024, 0.005, 0.002], 35, "#52636d"),
    { p: [0, -0.118, -0.306], s: [0.002, 0.002, 0.001], c: "#101b24", a: 0.99 },
  );

  function lipPoint(t, side, lower) {
    const z = mix(-0.281, -0.042, t) + (lower ? 0.030 * (1 - t) ** 2.2 : 0);
    const width = mix(0.030, 0.123, t) - 0.008 * Math.sin(t * Math.PI);
    const upper = -0.139 + 0.072 * t;
    const gap = 0.036 * (1 - t) ** 0.65 + 0.022 * Math.sin(t * Math.PI);
    return new Vector3(side * width, upper - (lower ? gap : 0), z);
  }

  function fineTooth(points, root, tip, radius, color) {
    const base = new Vector3(...root), end = new Vector3(...tip);
    const direction = end.clone().sub(base).normalize();
    const radial = new Vector3(1, 0, 0);
    radial.addScaledVector(direction, -direction.dot(radial)).normalize();
    const cross = new Vector3().crossVectors(radial, direction).normalize();
    samplePatch(points, 5, 8, (u, v) => {
      const size = radius * (1 - u) ** 0.83;
      return base.clone().lerp(end, u)
        .addScaledVector(radial, Math.cos(v * tau) * size)
        .addScaledVector(cross, Math.sin(v * tau) * size);
    }, () => color, 0.00065);
  }

  for (const side of [-1, 1]) {
    head.push(...sculpt([side * 0.022, -0.119, -0.304], [0.009, 0.0055, 0.0015], 35, "#050c12"));

    // Oblique almond-shaped eyes sit above the undercoat's Gaussian support.
    const eyePosition = (u, v, halfHeight, lift = 0) => {
      const longitudinal = 2 * u - 1;
      const z = -0.143 + longitudinal * 0.024;
      const y = 0.018 + longitudinal * 0.009
        + (2 * v - 1) * halfHeight * Math.sqrt(Math.max(0, 1 - longitudinal * longitudinal));
      const [top, bottom, width] = sectionAt(skullSections, z);
      const cos = Math.max(-0.96, Math.min(0.96, 2 * (y - bottom) / (top - bottom) - 1));
      const position = new Vector3(side * width * Math.sqrt(1 - cos * cos), y, z);
      position.add(new Vector3(side * 0.88, 0.10, -0.46).multiplyScalar(lift));
      return position;
    };
    samplePatch(head, Math.ceil(22 * resolution), Math.ceil(9 * resolution),
      (u, v) => eyePosition(u, side < 0 ? 1 - v : v, 0.009, 0.011), () => "#101b24", 0.0012);
    samplePatch(head, Math.ceil(21 * resolution), Math.ceil(7 * resolution),
      (u, v) => eyePosition(0.10 + u * 0.80, side < 0 ? 1 - v : v, 0.0036, 0.014),
      (u, v) => Math.abs(u - 0.46) < 0.045 ? "#123d45" : v > 0.7 ? "#55bfca" : "#90f8f1", 0.0008, false);
    const highlight = eyePosition(0.38, 0.68, 0.0036, 0.015);
    head.push(...sculpt(highlight.toArray(), [0.0018, 0.0018, 0.0021], 20, "#edffff"));

    samplePatch(head, Math.ceil(19 * resolution), 5, (u, v) => {
      const position = eyePosition(u, 1, 0.009, 0.010);
      const ridge = Math.sin(Math.PI * u);
      position.y += ridge * (0.004 + 0.018 * v);
      position.x += side * ridge * 0.005 * Math.sin(v * Math.PI);
      return position;
    }, (u, v) => v < 0.35 ? "#303b47" : u < 0.4 ? "#5e6c78" : "#8796a1", 0.0013);

    // A low, oblique brow tucks the upper eyelid into the forehead coat.
    for (let index = 0; index < 28; index++) {
      const t = index / 27;
      const root = eyePosition(t, 1, 0.011, 0.014);
      const tip = root.clone().add(new Vector3(side * 0.005, 0.006, 0.021));
      head.push(...strand(root.toArray(), tip.toArray(), 0.0036, t < 0.45 ? "#343d49" : "#84939e"));
    }

    // Blend the mouth lining from the skull to the mandible so opening the jaw
    // carries its lower edge with the lower lip within the shared skin batch.
    samplePatch(head, Math.ceil(30 * resolution), 7, (u, v) => {
      const position = lipPoint(u, side, false).lerp(lipPoint(u, side, true), side < 0 ? 1 - v : v);
      position.x -= side * 0.002;
      return position;
    }, () => "#171c23", 0.0012, true, (u, v) => side < 0 ? 1 - v : v);
    for (let index = 0; index < 26; index++) {
      const t = index / 26, next = (index + 1) / 26;
      head.push(...strand(lipPoint(t, side, false).toArray(), lipPoint(next, side, false).toArray(),
        0.0017, "#202930"));
      jaw.push(...strand(lipPoint(t, side, true).toArray(), lipPoint(next, side, true).toArray(),
        0.0022, "#4d4d52"));
    }
    const toothStations = [0.05, 0.14, 0.27, 0.42, 0.60, 0.80];
    for (let tooth = 0; tooth < toothStations.length; tooth++) {
      const t = toothStations[tooth];
      const root = lipPoint(t, side, false);
      root.x -= side * 0.0015;
      const height = tooth === 2 ? 0.048 : 0.010 + 0.008 * Math.sin(tooth * 2.1) ** 2;
      const tip = root.clone().add(new Vector3(-side * 0.003, -height, -0.004 + tooth % 3 * 0.002));
      fineTooth(head, root.toArray(), tip.toArray(), tooth === 2 ? 0.0090 : 0.0046, "#dad8ca");
    }
    for (let tooth = 0; tooth < 6; tooth++) {
      const t = 0.12 + tooth * 0.12;
      const root = lipPoint(t, side, true);
      const height = tooth === 1 ? 0.026 : 0.012;
      const tip = root.clone().add(new Vector3(-side * 0.002, height, -0.003));
      fineTooth(jaw, root.toArray(), tip.toArray(), tooth === 1 ? 0.0052 : 0.0040, "#cbcfc5");
    }

    // A dark gum band under the upper lip separates the teeth from the coat.
    samplePatch(head, Math.ceil(26 * resolution), 3, (u, v) => {
      const position = lipPoint(0.03 + u * 0.90, side, false);
      position.y -= 0.0012 + v * 0.0055;
      position.x -= side * 0.0012;
      return position;
    }, () => "#3a2b30", 0.0011);

    // Curved overlapping guard hairs keep the silver cheek edge irregular.
    for (let index = 0; index < Math.round(210 * density); index++) {
      const angle = side * (1.12 + 1.10 * ((index * 0.61803398875) % 1));
      const z = -0.054 + 0.145 * ((index * 0.41421356237) % 1);
      const root = loftPosition(skullSections, z, angle);
      root.x += side * 0.005;
      const lock = Math.sin(12 * angle + z * 29 + Math.sin(5 * angle));
      const length = 0.044 + 0.055 * Math.sin(index * 17.13) ** 2;
      const down = 0.25 + 0.77 * clamp((Math.abs(angle) - 1.12) / 1.1);
      const mid = root.clone().add(new Vector3(side * length * 0.34, -length * down * 0.24, length * 0.51));
      const tip = root.clone().add(new Vector3(side * length * (0.30 + 0.13 * lock),
        length * (-down + 0.17 * lock), length));
      const width = (0.0027 + 0.0017 * Math.sin(index * 1.73) ** 2) / resolution;
      const value = coatColor(z, angle, index, root);
      head.push(...strand(root.toArray(), mid.toArray(), width, value),
        ...strand(mid.toArray(), tip.toArray(), width * 0.65, value));
    }
    for (let index = 0; index < 3; index++) {
      const root = [side * (0.042 + index * 0.002), -0.102 - index * 0.008, -0.236 + index * 0.017];
      const tip = [root[0] + side * 0.034, root[1] + 0.002 - index * 0.003, root[2] + 0.010];
      head.push(...strand(root, tip, 0.00045, "#52616c", 0.76));
    }

    const ear = [];
    const earPoint = (u, v, back = false) => {
      const root = new Vector3(side * mix(0.048, 0.174, v), mix(0.090, 0.071, v), mix(-0.064, 0.090, v));
      const position = root.lerp(new Vector3(side * 0.137, 0.261, -0.108), u);
      position.z += Math.sin(Math.PI * u) * (0.020 * Math.sin(Math.PI * v) + (back ? 0.023 : 0));
      return position;
    };
    samplePatch(ear, Math.ceil(28 * resolution), Math.ceil(21 * resolution),
      (u, v) => earPoint(u, side < 0 ? 1 - v : v), (u, v, index) => {
        const edge = Math.min(v, 1 - v) * (1 - u);
        if (edge < 0.065) return index % 4 ? "#5a6671" : "#919ea8";
        return u < 0.25 ? "#606b74" : v < 0.35 ? "#5f6b75" : "#303a47";
      }, 0.0016);
    samplePatch(ear, Math.ceil(25 * resolution), Math.ceil(19 * resolution),
      (u, v) => earPoint(u, side < 0 ? v : 1 - v, true), (u, v, index) => coatColor(0, 0.15, index), 0.002);

    for (let index = 0; index < Math.round(190 * density); index++) {
      const u = 0.08 + 0.76 * ((index * 0.61803398875) % 1);
      const v = 0.13 + 0.74 * ((index * 0.41421356237) % 1);
      const root = earPoint(u, v);
      root.z -= 0.001;
      const tip = earPoint(Math.min(0.96, u + 0.055 + 0.022 * Math.sin(index) ** 2), v);
      tip.z -= 0.007;
      ear.push(...strand(root.toArray(), tip.toArray(), 0.0019 / resolution,
        index % 3 ? "#838f9b" : "#a9b2ba"));
    }
    // A small terminal splat keeps the original pointed ear landmark exact.
    ear.push({ p: [side * 0.137, 0.261, -0.108], s: [0.0016, 0.0032, 0.0016], c: "#657480", a: 0.99 });
    ears.push({ id: side < 0 ? "left-ear" : "right-ear", parent: "head", points: ear });
  }

  // Keep both jaws in the rig's shared depth-sorted skin while allowing the
  // mandible, lower lip and lower teeth to rotate together at the hinge.
  return { head, jaw, ears };
}
