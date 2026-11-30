import type { AvatarMesh, Binding } from "./mesh";
import { avatarBindPoint, avatarJoints as joints } from "./motion";

type Section = readonly [height: number, halfWidth: number, halfDepth: number, forward: number];
type SurfacePoint = readonly [x: number, y: number];

// Modeling units. Body and clothes sample the same cross-sections at assembly.
const sections: readonly Section[] = [
  [53.4, 7.50, 4.18, 0.12],
  [56.7, 7.55, 4.46, 0.20],
  [59.5, 7.00, 4.16, 0.30],
  [62.5, 6.25, 3.72, 0.34],
  [65.0, 6.33, 3.74, 0.35],
  [67.6, 6.78, 4.00, 0.42],
  [70.1, 7.55, 4.65, 0.70],
  [72.3, 8.28, 5.15, 0.85],
  [74.3, 8.88, 5.10, 0.75],
  [76.6, 10.75, 4.87, 0.30],
  [78.3, 9.78, 4.46, 0.08],
  [79.8, 8.40, 3.95, 0.03],
  [81.5, 4.30, 3.47, 0],
];
// Local subdivision keeps the bent waist round without densifying other assets.
export const torsoSections: readonly Section[] = sections.flatMap((section, index) => {
  const next = sections[index + 1];
  if (!next) return [section];
  const midpoint: Section = [(section[0] + next[0]) * 0.5, (section[1] + next[1]) * 0.5,
    (section[2] + next[2]) * 0.5, (section[3] + next[3]) * 0.5];
  return [section, midpoint];
});

const spine = [joints.pelvis, ...joints.extra.spine, joints.chest];
const spineHeight = [avatarBindPoint(joints.pelvis)[1], ...joints.extra.spine.map(id => avatarBindPoint(id)[1]), 73];

export function torsoBinding(y: number): Binding {
  if (y > 79.8) return [joints.chest, joints.neck, Math.min(1, (y - 79.8) / 1.7)];
  for (let i = 1; i < spine.length; i++) {
    if (y <= spineHeight[i]) return [spine[i - 1], spine[i], Math.max(0, (y - spineHeight[i - 1]) / (spineHeight[i] - spineHeight[i - 1]))];
  }
  return joints.chest;
}

function frontVertex(mesh: AvatarMesh, [x, y]: SurfacePoint, color: string, clearance: number) {
  let row = 1;
  while (row < torsoSections.length - 1 && torsoSections[row][0] < y) row++;
  const a = torsoSections[row - 1], b = torsoSections[row];
  const t = Math.max(0, Math.min(1, (y - a[0]) / (b[0] - a[0])));
  const width = a[1] + (b[1] - a[1]) * t;
  const depth = a[2] + (b[2] - a[2]) * t;
  const forward = a[3] + (b[3] - a[3]) * t;
  const radial = (x + 1) / width;
  const z = forward + depth * Math.sqrt(Math.max(0, 1 - radial * radial));
  return mesh.vertex([x, y, z + clearance], color, torsoBinding(y));
}

/** Project a subdivided trim panel onto the torso with matching skin weights. */
export function torsoPanel(mesh: AvatarMesh, a: SurfacePoint, b: SurfacePoint, c: SurfacePoint, color: string, clearance = 0.12) {
  const steps = 6;
  let previous: number[] = [];
  for (let row = 0; row <= steps; row++) {
    const current: number[] = [];
    for (let column = 0; column <= steps - row; column++) {
      const u = column / steps, v = row / steps;
      const point: SurfacePoint = [a[0] + (b[0] - a[0]) * u + (c[0] - a[0]) * v,
        a[1] + (b[1] - a[1]) * u + (c[1] - a[1]) * v];
      const vertex = frontVertex(mesh, point, color, clearance);
      current.push(vertex);
      if (row === 0) continue;
      mesh.triangle(previous[column], previous[column + 1], vertex);
      if (column > 0) mesh.triangle(previous[column], vertex, current[column - 1]);
    }
    previous = current;
  }
}
