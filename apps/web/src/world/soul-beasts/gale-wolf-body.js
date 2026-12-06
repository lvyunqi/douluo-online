import { Matrix4, Quaternion, Vector3 } from "three";
import coatCharts from "./gale-wolf-coat.json" with { type: "json" };

// Longitudinal sections through the nape, rib cage, tucked flank and croup.
// Each row gives Z, dorsal height, ventral height and transverse radius.
const sections = [
  [-0.585, 1.018, 0.844, 0.061], [-0.525, 1.118, 0.780, 0.133],
  [-0.442, 1.182, 0.686, 0.181], [-0.349, 1.220, 0.577, 0.215],
  [-0.252, 1.232, 0.515, 0.239], [-0.158, 1.194, 0.523, 0.241],
  [-0.034, 1.119, 0.555, 0.217], [0.090, 1.078, 0.613, 0.188],
  [0.212, 1.080, 0.680, 0.156], [0.315, 1.092, 0.714, 0.145],
  [0.432, 1.087, 0.684, 0.164], [0.535, 1.049, 0.623, 0.186],
  [0.642, 0.990, 0.607, 0.170], [0.721, 0.906, 0.643, 0.128],
  [0.774, 0.817, 0.710, 0.059], [0.790, 0.772, 0.755, 0.010],
];
const startZ = sections[0][0], endZ = sections.at(-1)[0];
const tau = Math.PI * 2;
const sat = value => Math.max(0, Math.min(1, value));
const mix = (a, b, t) => a + (b - a) * t;
const bump = (x, center, width) => Math.exp(-(((x - center) / width) ** 2));
function noise(i) {
  const value = Math.sin(i * 127.113 + 311.731) * 43758.545312;
  return value - Math.floor(value);
}

function section(z, output) {
  let j = 1;
  while (j < sections.length - 1 && sections[j][0] < z) j++;
  const a = sections[j - 1], b = sections[j], h = b[0] - a[0];
  const prev = sections[Math.max(0, j - 2)], next = sections[Math.min(sections.length - 1, j + 1)];
  const t = sat((z - a[0]) / h);
  for (let k = 1; k <= 3; k++) {
    const m = (b[k] - prev[k]) / (b[0] - prev[0]);
    const n = (next[k] - a[k]) / (next[0] - a[0]);
    output[k - 1] = mix(a[k], b[k], t * t * (3 - 2 * t))
      + h * t * (1 - t) * ((1 - t) * m - t * n);
  }
}

function decodeChart(chart) {
  return { ...chart, values: Uint8Array.from(atob(chart.luminance), char => char.charCodeAt(0)) };
}
function sample(chart, u, v) {
  const x = sat(u) * (chart.width - 1), y = sat(v) * (chart.height - 1);
  const index = Math.floor(y) * chart.width + Math.floor(x);
  const dx = x < chart.width - 1 ? 1 : 0, dy = y < chart.height - 1 ? chart.width : 0;
  return mix(mix(chart.values[index], chart.values[index + dx], x % 1),
    mix(chart.values[index + dy], chart.values[index + dy + dx], x % 1), y % 1);
}

export function makeGaleWolfBody(density) {
  const flank = decodeChart(coatCharts.flank), bib = decodeChart(coatCharts.bib);
  const points = [], radii = [0, 0, 0];
  const p = new Vector3(), dz = new Vector3(), da = new Vector3(), n = new Vector3();
  const flow = new Vector3(), cross = new Vector3(), axis = new Vector3(), pos = new Vector3(), bend = new Vector3();
  const matrix = new Matrix4(), q = new Quaternion();
  function surface(z, a, out) {
    section(z, radii);
    const [top, bottom, width] = radii, cos = Math.cos(a), sin = Math.sin(a);
    const rib = 1 + 0.07 * cos - 0.13 * sat(-cos) ** 2;
    const scapula = bump(z + 0.13 * cos, -0.14, 0.083) * Math.abs(sin) ** 2;
    return out.set(sin * (width * rib + 0.016 * scapula), mix(bottom, top, 0.5 + 0.5 * cos), z);
  }
  function splat(point, tangent, normal, sx, sy, sz, value) {
    cross.crossVectors(normal, tangent).normalize();
    axis.crossVectors(tangent, cross).normalize();
    q.setFromRotationMatrix(matrix.makeBasis(tangent, cross, axis));
    const v = Math.round(Math.min(239, Math.max(20, value)));
    const color = (Math.max(0, v - 5) << 16) + (v << 8) + Math.min(255, v + 8);
    points.push({ p: point.toArray(), s: [sx, sy, sz], c: color, a: 0.99, rotation: q.toArray() });
  }

  const rows = Math.ceil(98 * Math.sqrt(density)), columns = Math.ceil(68 * Math.sqrt(density));
  for (let row = 0; row <= rows; row++) {
    for (let col = 0; col < columns; col++) {
      const id = row * columns + col;
      const u = sat((row + (noise(id + 1) - 0.5) * 0.70) / rows);
      const z = mix(startZ, endZ, u);
      const a = tau * (col + row * 0.381966 + 0.62 * noise(id + 7)) / columns;
      const cos = Math.cos(a), sin = Math.sin(a), side = Math.sign(sin);
      surface(z, a, p);
      // A backwards difference at the last station keeps the cap frame defined.
      const step = z < endZ - 0.001 ? 0.001 : -0.001;
      surface(z + step, a, dz).sub(p).multiplyScalar(1 / step);
      surface(z, a + 0.001, da).sub(p).multiplyScalar(1000);
      n.crossVectors(dz, da).normalize();
      const dzLength = dz.length(), daLength = da.length();
      dz.normalize();
      da.normalize();
      const ruff = bump(z, -0.30, 0.22);
      const down = sat((-cos + 0.90) * 0.8);
      const haunch = bump(z, 0.56, 0.19);
      const flankSweep = 0.17 + (0.45 + 1.90 * ruff + 0.75 * haunch) * down;
      flow.copy(dz).addScaledVector(da, side * flankSweep * Math.abs(sin)).normalize();
      const v = 0.5 - 0.5 * cos;
      const flankGray = sample(flank, (448 + z * 494 - 159) / 665, v);
      const bibWeight = sat((-z - 0.13) * 4.8) * sat((0.55 - cos) * 1.25);
      const gray = mix(flankGray, sample(bib, Math.abs(sin), v), bibWeight);
      const light = 0.91 + 0.065 * n.y - 0.035 * n.z;
      splat(p, dz, n, Math.max(0.002, dzLength * (endZ - startZ) / rows * 0.77),
        Math.max(0.0015, daLength * tau / columns * 0.81), 0.003, gray * light + 3);

      // Downy undercoat above is continuous. The guard hairs have irregular
      // roots, silver tips, and lie in curved bunches on the shoulder and bib.
      const tuftNoise = noise(id + 97);
      // Roots in a lock sweep towards the same tip. Vary both sides of each
      // lock so the outer ruff breaks into bent wisps around the neck.
      const lock = Math.sin(13 * a + z * 24 + 1.3 * Math.sin(4 * a - z * 11));
      const length = (0.029 + 0.108 * ruff + 0.034 * haunch + 0.012 * v)
        * (0.55 + 0.49 * tuftNoise + 0.18 * lock) * (0.35 + 0.65 * sat((1 - u) * 14))
        * (1 - 0.75 * ruff * down);
      const lift = length * (0.12 + 0.23 * ruff + 0.06 * v) * (1 - 0.40 * Math.abs(sin))
        * (1 - 0.60 * ruff * down) * (1 - 0.35 * ruff * Math.abs(sin));
      const curl = (0.15 * Math.sin(6 * a + z * 18) - 0.24 * lock) * length;
      const shade = gray * light + (tuftNoise - 0.44) * 21 + lock * (7 + 6 * ruff);
      const width = (0.0018 + ruff * 0.002 + v * 0.0009) / Math.sqrt(density);
      bend.crossVectors(n, flow).normalize();
      for (let k = 0; k < 3; k++) {
        const t = (k + 0.5) / 3;
        pos.copy(p).addScaledVector(flow, length * t).addScaledVector(n, 0.0015 + lift * t * t)
          .addScaledVector(bend, curl * t * t);
        dz.copy(flow).addScaledVector(n, 2 * t * lift / length)
          .addScaledVector(bend, 2 * t * curl / length).normalize();
        splat(pos, dz, n, length * (0.22 - k * 0.025), width * (1 - t * 0.72), 0.0012, shade + t * 12);
      }
    }
  }
  // Overlapping, curved locks give the wind-blown ruff an actual edge in
  // profile. Each lock fans from several roots and narrows to a split tip.
  const locks = Math.max(60, Math.round(400 * Math.sqrt(density)));
  const lockRoot = new Vector3(), offset = new Vector3();
  const lanes = Math.max(3, Math.round(4 * Math.sqrt(density)));
  for (let i = 0; i < locks; i++) {
    const a = tau * ((i * 0.618034 + 0.06 * noise(i)) % 1);
    const z = mix(-0.50, -0.115, (i + 0.4) / locks);
    const cos = Math.cos(a), sin = Math.sin(a);
    const down = sat((0.60 - cos) * 0.83);
    // The concept shows a dorsal crest, not a ruff around the whole neck, so
    // locks stay inside the upper band. Flanks and bib keep the grid fur.
    if (Math.abs(sin) > 0.55) continue;
    surface(z, a, lockRoot);
    surface(z + 0.001, a, dz).sub(lockRoot).normalize();
    surface(z, a + 0.001, da).sub(lockRoot).normalize();
    n.crossVectors(dz, da).normalize();
    flow.copy(dz).addScaledVector(da, Math.sign(sin) * (0.05 + 0.35 * down) * Math.abs(sin)).normalize();
    bend.crossVectors(n, flow).normalize();
    const length = (0.100 + 0.100 * noise(i + 301)) * (1 - 0.50 * down);
    const halfWidth = 0.008 + noise(i + 456) * 0.007;
    const sweep = 0.018 * Math.sin(a * 5 + z * 23);
    const lift = length * (0.26 + 0.20 * noise(i + 99)) * (1 - 0.65 * Math.abs(sin)) * (1 - 0.50 * down);
    const flankGray = sample(flank, (448 + z * 494 - 159) / 665, 0.5 - 0.5 * cos);
    const throat = sat((-z - 0.15) * 4.1) * down;
    const value = mix(0.66 * flankGray + 38, 135, throat);
    for (let lane = 0; lane < lanes; lane++) {
      const s = lane * 2 / (lanes - 1) - 1;
      const strandLength = length * (1 - 0.25 * Math.abs(s) + 0.09 * noise(i * 11 + lane));
      for (let k = 0; k < 5; k++) {
        const t = (k + 0.5) / 5;
        const arch = Math.sin(Math.PI * t);
        offset.copy(flow).multiplyScalar(strandLength * t)
          .addScaledVector(n, -0.007 + lift * t * t + halfWidth * arch * (1 - s * s) * 0.37)
          .addScaledVector(bend, s * halfWidth * (1 - t * 0.92) + sweep * t * t);
        pos.copy(lockRoot).add(offset);
        dz.copy(flow).multiplyScalar(strandLength).addScaledVector(n, 2 * lift * t)
          .addScaledVector(bend, -s * halfWidth * 0.92 + 2 * sweep * t).normalize();
        const tone = value - 12 + 19 * t + (1 - Math.abs(s + 0.23)) * 23;
        splat(pos, dz, n, strandLength * 0.135, halfWidth * (1 - t * 0.89) * 1.36 / lanes, 0.0019, tone);
      }
    }
  }
  return points;
}
