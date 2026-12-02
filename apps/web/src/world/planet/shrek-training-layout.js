export const shrekTrainingGround = Object.freeze({ x: 1840, z: 838, halfWidth: 112, halfLength: 80, grade: 25.4 });

const QUARTER = Math.PI / 2;
const ROWS = 16;
const RISER = 0.245;
const SEAT_WIDTH = 0.55;
export const shrekTrainingGates = Array.from({ length: 4 }, (_, i) => ({
  angle: i * QUARTER,
  gap: i % 2 === 0 ? 0.105 : 0.08,
  distance: i % 2 === 0 ? 103 : 72,
  width: i % 2 === 0 ? 30 : 26,
}));

export function shrekTrainingOutline(angle, x, z) {
  const c = Math.cos(angle), s = Math.sin(angle);
  const stretch = (c ** 4 + s ** 4) ** -0.25;
  return [c * x * stretch, s * z * stretch];
}

// Each quarter has four seating blocks joined by three stepped aisles.
export const shrekTrainingSections = shrekTrainingGates.flatMap(({ angle, gap }, i) => {
  const start = angle + gap;
  const end = angle + QUARTER - shrekTrainingGates[(i + 1) % 4].gap;
  const sections = [];
  let from = start;
  for (let aisle = 1; aisle < 4; aisle++) {
    const center = start + (end - start) * aisle / 4;
    sections.push({ start: from, end: center - 0.02, aisle: false });
    from = center + 0.02;
    sections.push({ start: center - 0.02, end: from, aisle: true });
  }
  sections.push({ start: from, end, aisle: false });
  return sections;
});

function treads(subdivisions) {
  const count = ROWS * subdivisions;
  return Array.from({ length: count }, (_, i) => {
    const inner = i / count, outer = (i + 1) / count;
    return { innerX: 81 + 22 * inner, innerZ: 52 + 19 * inner,
      outerX: 81 + 22 * outer, outerZ: 52 + 19 * outer, y: RISER * 2 * (i + 1) / subdivisions };
  });
}

export const shrekTrainingRows = treads(1);
export const shrekTrainingSteps = treads(2);
export const shrekTrainingBack = Object.freeze({ x: 106, z: 73.7, top: ROWS * 2 * RISER + 1.15 });

function seatRun({ start, end }, { innerX, innerZ }) {
  // The bench is continuous. Measure its front edge as short chords.
  let [px, pz] = shrekTrainingOutline(start, innerX, innerZ);
  let length = 0;
  for (let i = 1; i <= 16; i++) {
    const [x, z] = shrekTrainingOutline(start + (end - start) * i / 16, innerX, innerZ);
    length += Math.hypot(x - px, z - pz);
    px = x;
    pz = z;
  }
  return length;
}

export const shrekTrainingCapacity = shrekTrainingRows.reduce((total, row) =>
  total + shrekTrainingSections.filter(section => !section.aisle).reduce((seats, section) =>
    seats + Math.floor(seatRun(section, row) / SEAT_WIDTH), 0), 0);

export const shrekPracticeCircles = [
  { x: 0, z: 0, radius: 23.6, surface: 0.24, main: true },
  { x: -50, z: 0, radius: 13.8, surface: 0.22 },
  { x: 50, z: 0, radius: 13.8, surface: 0.22 },
  { x: 0, z: -34, radius: 8.7, surface: 0.22 },
  { x: 0, z: 34, radius: 8.7, surface: 0.22 },
];

export function shrekTrainingEdge(x, z) {
  const { x: cx, z: cz, halfWidth, halfLength } = shrekTrainingGround;
  const a = Math.abs(x - cx) / halfWidth, b = Math.abs(z - cz) / halfLength;
  return (Math.hypot(a * a, b * b) ** .5 - 1) * halfLength;
}

function stripBoxes({ start, end }, innerX, innerZ, outerX, outerZ, count) {
  const { x, z, grade } = shrekTrainingGround;
  const boxes = [];
  for (let i = 0; i < count; i++) {
    const a = start + (end - start) * i / count, b = start + (end - start) * (i + 1) / count;
    const corners = [shrekTrainingOutline(a, innerX, innerZ), shrekTrainingOutline(b, innerX, innerZ),
      shrekTrainingOutline(a, outerX, outerZ), shrekTrainingOutline(b, outerX, outerZ)];
    const [ax, az] = corners[0], [bx, bz] = corners[1];
    const yaw = -Math.atan2(bz - az, bx - ax);
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const u = corners.map(([px, pz]) => px * c - pz * s);
    const v = corners.map(([px, pz]) => px * s + pz * c);
    const uMin = Math.min(...u), uMax = Math.max(...u);
    const vMin = Math.min(...v), vMax = Math.max(...v);
    const cu = (uMin + uMax) / 2, cv = (vMin + vMax) / 2;
    boxes.push({ x: x + cu * c + cv * s, z: z - cu * s + cv * c,
      halfX: (uMax - uMin) / 2 + 0.025, halfZ: (vMax - vMin) / 2 + 0.025, yaw, base: grade });
  }
  return boxes;
}

export function shrekTrainingFloors() {
  const { x, z, grade } = shrekTrainingGround;
  const floors = shrekPracticeCircles.map(({ x: dx, z: dz, radius, surface }) => ({
    x: x + dx, z: z + dz, r: radius, top: grade + surface, thick: surface, tag: "shrek-training-platform",
  }));
  for (const section of shrekTrainingSections) {
    const steps = section.aisle ? shrekTrainingSteps : shrekTrainingRows;
    for (const { innerX, innerZ, outerX, outerZ, y } of steps) {
      const slabs = stripBoxes(section, innerX, innerZ, outerX, outerZ, section.aisle ? 1 : 5);
      for (const { x, z, halfX, halfZ, yaw } of slabs) {
        floors.push({ box: true, x, z, hw: halfX, hd: halfZ, rot: yaw, top: grade + y,
          thick: y, tag: section.aisle ? "shrek-training-stair" : "shrek-training-seat" });
      }
    }
  }
  return floors;
}

export function shrekTrainingWalls() {
  const { x, z, grade: base } = shrekTrainingGround;
  const { x: backX, z: backZ, top: height } = shrekTrainingBack;
  const walls = [];
  for (const [i, { angle, gap, width, distance }] of shrekTrainingGates.entries()) {
    const end = angle + QUARTER - shrekTrainingGates[(i + 1) % 4].gap;
    for (const box of stripBoxes({ start: angle + gap, end }, backX - 2.7, backZ - 2.7, backX, backZ, 20)) {
      walls.push({ ...box, height });
    }
    const c = Math.cos(angle), s = Math.sin(angle);
    for (const side of [-1, 1]) {
      const offset = side * width * 0.42;
      walls.push({ x: x + c * distance + s * offset, z: z + s * distance - c * offset,
        halfX: width * 0.08, halfZ: 3.45, yaw: Math.PI / 2 - angle, height: 9.5, base });
    }
  }
  return walls;
}
