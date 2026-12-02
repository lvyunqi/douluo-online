import { Matrix4, Quaternion, Vector3 } from "three";
import { soulGlow } from "./glow-markings.js";

const tau = 2 * Math.PI;
const abdomenRadii = [0.43, 0.31, 0.56];
const abdomenOffset = [0, 0.065, 0.15];

const legProfile = [
  { hip: [0.23, 0.55, -0.45], knee: [0.78, 0.76, -0.77], toe: [1.18, 0.018, -1.18], thickness: 0.079 },
  { hip: [0.30, 0.58, -0.31], knee: [0.97, 0.88, -0.45], toe: [1.49, 0.018, -0.64], thickness: 0.087 },
  { hip: [0.31, 0.60, -0.13], knee: [0.98, 0.91, 0.19], toe: [1.53, 0.018, 0.45], thickness: 0.086 },
  { hip: [0.26, 0.61, 0.02], knee: [0.76, 0.85, 0.62], toe: [1.21, 0.018, 1.08], thickness: 0.076 },
];

function shellColor(x, y, z, i) {
  const fleck = Math.sin(i * 2.63) * Math.cos(i * 0.79);
  const seam = Math.abs(Math.abs(x) - (0.32 + 0.10 * Math.cos(z * 5))) < 0.028;
  const band = Math.abs(Math.sin(z * 9.5 + 1.4 * Math.abs(x))) < 0.16;
  if (y > -0.04 && seam) return y > 0.46 ? "#8e74ab" : "#605276";
  if (y > 0.25 && band) return "#383345";
  if (y > 0.56 || fleck > 0.64) return "#5c546d";
  if (y < -0.46) return "#2a2034";
  return fleck < -0.65 ? "#332c40" : "#453d55";
}

// Sample a curved cross-section with splats aligned to the shell rather than to the camera.
function armoredLimb(end, thickness, density, taper) {
  const points = [];
  const target = new Vector3(...end), along = new Vector3(), side = new Vector3(), up = new Vector3();
  const vertical = new Vector3(0, 1, 0), horizontal = new Vector3(1, 0, 0);
  const center = new Vector3(), normal = new Vector3(), tangent = new Vector3(), position = new Vector3();
  const basis = new Matrix4(), rotation = new Quaternion();
  const span = target.length();
  const rows = Math.max(12, Math.round(span * 28 * Math.sqrt(density)));
  const columns = Math.max(7, Math.round(11 * Math.sqrt(density)));
  const bow = taper ? 0.075 : 0.048;
  for (let row = 0; row <= rows; row++) {
    const progress = row / rows;
    center.copy(target).multiplyScalar(progress);
    center.y += bow * Math.sin(Math.PI * progress);
    along.copy(target);
    along.y += Math.PI * bow * Math.cos(Math.PI * progress);
    along.normalize();
    side.crossVectors(along, Math.abs(along.y) > 0.92 ? horizontal : vertical).normalize();
    up.crossVectors(side, along);
    const girth = taper ? 0.05 + 0.95 * (1 - progress) ** 0.66 : 0.51 + 0.49 * Math.sin(Math.PI * progress) ** 0.62;
    const radius = thickness * girth;
    for (let column = 0; column < columns; column++) {
      const angle = tau * (column + 0.5 * (row % 2)) / columns;
      const cos = Math.cos(angle), sin = Math.sin(angle);
      position.copy(center).addScaledVector(side, cos * radius).addScaledVector(up, sin * radius * 0.81);
      normal.copy(side).multiplyScalar(cos).addScaledVector(up, sin).normalize();
      tangent.crossVectors(normal, along).normalize();
      rotation.setFromRotationMatrix(basis.makeBasis(along, tangent, normal));
      const seam = Math.abs(progress - 0.20) < 0.045 || Math.abs(progress - 0.72) < 0.035;
      const c = taper && progress > 0.89 ? "#a58bb4" : seam && normal.y > -0.26 ? "#77618e"
        : normal.y > 0.57 ? "#625572" : normal.y > -0.13 ? "#494154" : "#302638";
      points.push({ p: position.toArray(), s: [span * 0.70 / rows, Math.max(0.003, radius * 3.9 / columns),
        Math.max(0.003, radius * 0.16)], rotation: rotation.toArray(), c, a: 0.97 });
    }
  }
  return points;
}

function abdomenSurface(u, v, offset) {
  const x = u * 0.53, y = v * 0.48;
  const outward = Math.sqrt(1 - x * x - y * y);
  return [x, -0.47 * outward + 0.883 * y, 0.883 * outward + 0.47 * y]
    .map((coordinate, i) => abdomenOffset[i] + coordinate * abdomenRadii[i] * offset);
}

function ventralMark({ dot, ellipsoid, density }) {
  const points = [];
  const rows = Math.max(19, Math.round(31 * Math.sqrt(density)));
  const columns = Math.max(16, Math.round(27 * Math.sqrt(density)));
  for (let row = 0; row <= rows; row++) {
    const v = 2 * row / rows - 1;
    const width = v < -0.20 ? 0.93 + 0.37 * (v + 0.20) : 0.93;
    for (let column = 0; column <= columns; column++) {
      const u = 2 * (column + 0.5 * (row % 2)) / columns - 1;
      const distance = (u / width) ** 2 + v ** 2;
      if (distance > 1) continue;
      const p = abdomenSurface(u, v, 1.029);
      const eye = ((Math.abs(u) - 0.34) / 0.183) ** 2 + ((v - 0.16 - 0.13 * Math.abs(u)) / 0.103) ** 2;
      const brow = ((Math.abs(u) - 0.34) / 0.23) ** 2 + ((v - 0.37 + 0.16 * Math.abs(u)) / 0.060) ** 2;
      const mouth = (u / 0.30) ** 2 + ((v + 0.44 + 0.10 * u ** 2) / 0.076) ** 2;
      const nose = (u / 0.096) ** 2 + ((v + 0.11) / 0.20) ** 2;
      const c = eye < 1 ? "#31233f" : mouth < 1 ? "#51435a" : brow < 1 ? "#95818e"
        : nose < 1 ? "#fff4d6" : distance > 0.79 ? "#a3939e" : v < -0.29 ? "#cabac0" : "#efe1cf";
      points.push(dot(p, [0.29 / columns, 0.195 / rows, 0.010], c, 0.985));
    }
  }
  for (const side of [-1, 1]) {
    for (const [u, v, radius] of [[0.86, 0.59, 0.030], [1.04, 0.25, 0.035], [1.04, -0.12, 0.039], [0.86, -0.51, 0.031]]) {
      const center = abdomenSurface(side * u, v, 1.05);
      points.push(...ellipsoid({ center, radii: [radius, radius * 0.86, radius * 0.72], count: 44,
        color: (x, y, z) => z > 0.40 && y > -0.28 ? "#db9efa" : y < -0.3 ? "#634071" : "#9661be",
        alpha: 0.99 }));
      points.push(dot([center[0] - radius * 0.25, center[1] + radius * 0.33, center[2] + radius * 0.66],
        radius * 0.23, "#f3dffa"));
    }
  }
  return points;
}

function carapace({ ellipsoid }) {
  const points = ellipsoid({ center: [0, 0.59, -0.25], radii: [0.35, 0.22, 0.37], count: 730,
    color: shellColor, alpha: 0.98 });
  points.push(...ellipsoid({ center: [0, 0.64, 0.09], radii: [0.18, 0.14, 0.18], count: 114,
    color: "#372f42", alpha: 0.98 }));
  return points;
}

const mirror = ([x, y, z], side) => [x * side, y, z];
const subtract = (point, origin) => point.map((coordinate, i) => coordinate - origin[i]);

export function makeManFacedSpider(toolkit) {
  const { ellipsoid, density } = toolkit;
  const parts = [
    { id: "carapace", points: [
      ...carapace(toolkit),
      ...soulGlow(toolkit, { center: [0, 0.59, -0.25], radii: [0.35, 0.22, 0.37],
        count: 1500, color: "#d27cff",
        pattern: (x, y, z) => y > 0.3 && Math.abs(Math.abs(x) - 0.24 - Math.abs(z) * 0.35) < 0.055 }),
    ] },
    { id: "abdomen", parent: "carapace", at: [0, 0.72, 0.28], points: [
      ...ellipsoid({ center: abdomenOffset, radii: abdomenRadii, count: 1310, color: shellColor, alpha: 0.98 }),
      ...ventralMark(toolkit),
      ...soulGlow(toolkit, { center: abdomenOffset, radii: abdomenRadii,
        count: 1550, color: "#bd5cff",
        pattern: (x, y, z) => y > 0.25 && Math.abs(Math.abs(x) - 0.47 - Math.sin(z * 8) * 0.11) < 0.05 }),
    ] },
  ];
  const legs = [];
  const fangs = [];
  for (const side of [-1, 1]) {
    const sideName = side < 0 ? "left" : "right";
    const fang = `${sideName}-fang`;
    fangs.push({ id: fang, side });
    parts.push({ id: fang, parent: "carapace", at: [side * 0.119, 0.509, -0.558],
      points: armoredLimb([-side * 0.076, -0.211, -0.205], 0.068, density, true) });
    for (const [index, { hip, knee, toe, thickness }] of legProfile.entries()) {
      const upper = `${sideName}-leg-${index + 1}`;
      const lower = `${upper}-tibia`;
      const upperSpan = mirror(subtract(knee, hip), side);
      const lowerSpan = mirror(subtract(toe, knee), side);
      legs.push({ upper, lower, side, phase: 1.1 * index + side * 0.33 });
      parts.push(
        { id: upper, parent: "carapace", at: mirror(hip, side), points: [
          ...armoredLimb(upperSpan, thickness, density, false),
          ...ellipsoid({ center: upperSpan, radii: [thickness * 0.83, thickness * 0.76, thickness * 0.83],
            count: 60, color: shellColor, alpha: 0.98 }),
        ] },
        { id: lower, parent: upper, at: upperSpan, points: armoredLimb(lowerSpan, thickness * 0.83, density, true) },
      );
    }
  }

  return {
    parts,
    pose(seconds, moving, joints) {
      const phase = moving ? seconds * 3.1 : 0;
      joints.abdomen.rotation.x = Math.sin(phase * 0.52) * 0.043;
      joints.abdomen.scale.set(1 + Math.sin(phase * 0.55) * 0.016, 1, 1);
      for (const { id, side } of fangs) joints[id].rotation.y = side * 0.16 * Math.sin(phase);
      for (const { upper, lower, side, phase: offset } of legs) {
        const sweep = moving ? Math.sin(phase + offset) - Math.sin(offset) : 0;
        joints[upper].rotation.y = side * 0.042 * sweep;
        joints[lower].rotation.y = -side * 0.076 * sweep;
      }
    },
  };
}
