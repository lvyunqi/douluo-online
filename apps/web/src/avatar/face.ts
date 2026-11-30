import { heroJoints, unit } from "../hero-motion";
import { AvatarMesh, avatarHeadFit } from "./mesh";

export const faceSkin = "#efb180";
const center = -1;
const rows = [
  [87.3, 2.0, 2.7, 2.2, "#e7a479"],
  [88.4, 3.96, 4.15, 2.0, "#e9a87c"],
  [90.4, 6.80, 6.55, 1.3, "#edac7f"],
  [93.4, 9.02, 8.7, 0.72, faceSkin],
  [96.8, 10.87, 10.22, 0.2, faceSkin],
  [100.4, 12.15, 11.15, -0.17, "#f2b887"],
  [105, 12.90, 11.70, -0.7, "#f5be91"],
  [110, 12.45, 11.35, -1.1, "#f6c294"],
  [114.5, 10.3, 9.4, -1.2, "#f5ba8c"],
  [118, 6.8, 6.0, -1.2, "#efa87c"],
  [120, 0.35, 0.35, -1.1, "#efa87c"],
] as const;
const head = heroJoints.head;
type Pixel = readonly [x: number, y: number];

function faceDepth(x: number, y: number, lift: number) {
  const i = rows.findIndex(([height]) => height >= y);
  const lo = rows[Math.max(0, i - 1)], hi = rows[Math.max(0, i)];
  const f = lo === hi ? 0 : (y - lo[0]) / (hi[0] - lo[0]);
  const width = lo[1] + (hi[1] - lo[1]) * f;
  const radius = lo[2] + (hi[2] - lo[2]) * f;
  return lo[3] + (hi[3] - lo[3]) * f + radius * Math.sqrt(Math.max(0, 1 - ((x - center) / width) ** 2)) + lift;
}

const jaw = (x: number, y: number) => (x - center) * Math.max(0, Math.min(1, (99.5 - y) / 10)) * 0.16;

function patch(
  mesh: AvatarMesh, outline: readonly Pixel[], color: string, lift: number,
  move: { eye?: number; closeY?: number; grin?: (x: number, y: number) => Pixel } = {},
) {
  const [cx, cy] = outline.reduce(([sx, sy], [x, y]) => [sx + x / outline.length, sy + y / outline.length], [0, 0]);
  const paint = (x: number, y: number) => {
    const z = faceDepth(x, y, lift);
    const newY = move.closeY === undefined ? y : move.closeY + (y - move.closeY) * 0.065;
    const [mx, my] = move.grin?.(x, y) ?? [x, y];
    return mesh.vertex([x, y, z], color, head, {
      jaw: jaw(x, y), eyeSpacing: (move.eye ?? 0) * 0.9,
      blink: [0, newY - y, faceDepth(x, newY, lift) - z],
      smile: [mx - x, my - y, faceDepth(mx, my, lift) - z],
    });
  };
  const middle = paint(cx, cy);
  const outer = outline.map(([x, y]) => paint(x, y));
  const inner = outline.map(([x, y]) => paint((x + cx) / 2, (y + cy) / 2));
  // Face markings may be mirrored, so choose the outward winding from the polygon.
  const area = outline.reduce((sum, [x, y], i) => {
    const [nx, ny] = outline[(i + 1) % outline.length];
    return sum + x * ny - y * nx;
  }, 0);
  const tri = (a: number, b: number, c: number) => area >= 0 ? mesh.triangle(a, b, c) : mesh.triangle(a, c, b);
  for (let i = 0; i < outline.length; i++) {
    const next = (i + 1) % outline.length;
    tri(middle, inner[i], inner[next]);
    tri(inner[i], outer[i], outer[next]);
    tri(inner[i], outer[next], inner[next]);
  }
}

function oval(cx: number, cy: number, width: number, height: number, count = 10): Pixel[] {
  return Array.from({ length: count }, (_, i) => {
    const angle = i * 2 * Math.PI / count;
    return [cx + width * Math.cos(angle), cy + height * Math.sin(angle)];
  });
}

export function buildFace() {
  const mesh = new AvatarMesh(unit, true, avatarHeadFit);
  mesh.rings(rows.length, 32, (row, theta) => {
    const [y, width, radius, offset, color] = rows[row];
    const x = center + Math.cos(theta) * width;
    return mesh.vertex([x, y, offset + Math.sin(theta) * radius], color, head, { jaw: jaw(x, y) });
  });

  for (const side of [-1, 1]) {
    mesh.ellipsoid([center + side * 11.9, 99.4, -0.5], [1.48, 2.90, 2.05], "#e5a173", head, 10, 6);
    mesh.ellipsoid([center + side * 12.6, 99.2, 0.8], [0.59, 1.50, 0.89], "#bc775a", head, 8, 5);
    const x = center + side * 5;
    const pixels = (points: readonly Pixel[]) => points.map(([dx, y]) => [x + side * dx, y] as const);
    const columns = 9, levels = 6, lid = 102.58;
    for (let row = 0; row < levels; row++) {
      for (let col = 0; col < columns; col++) {
        const u = col / (columns - 1), v = row / (levels - 1);
        const px = x + 7.08 * (u - 0.5), y = 100.38 + 5.31 * v + side * (u - 0.5) * 0.42;
        const closed = lid + (y - lid) * 0.085 + Math.sin(Math.PI * u) * 0.25;
        const z = faceDepth(px, y, 0.32);
        const d = mesh.vertex([px, y, z], "#ffffff", head, {
          eyeSpacing: side * 0.9,
          blink: [0, closed - y, faceDepth(px, closed, 0.34) - z],
          inkUv: [((side < 0 ? 2.5 : 66.5) + u * 59) / 128, (2.5 + v * 43) / 48],
        });
        if (row && col) {
          mesh.triangle(d - columns - 1, d - columns, d - 1);
          mesh.triangle(d - columns, d, d - 1);
        }
      }
    }
    patch(mesh, pixels([[-2.76, 106.7], [-1.45, 108.05], [0.17, 108.48], [2.20, 108.03], [2.80, 107.45], [0.0, 107.68], [-1.45, 107.3]]), "#6c4630", 0.35, { eye: side, grin: (x, y) => [x, y + 0.43] });
    patch(mesh, oval(center + side * 7.35, 98.15, 1.42, 0.43), "#eea985", 0.17);
  }

  const noseDepth = faceDepth(center, 99.35, 0);
  mesh.ellipsoid([center, 99.35, noseDepth - 0.03], [0.69, 0.89, 0.51], "#efb687", head, 12, 6);
  const grin = (x: number, y: number): Pixel => [center + (x - center) * 1.38, 94.9 + (y - 94.9) * 2.4 + Math.abs(x - center) * 0.27];
  patch(mesh, [[-3.48, 95.42], [-2.4, 95.14], [-1.15, 94.96], [0.11, 95.16], [1.43, 95.57], [0.08, 94.8], [-1.18, 94.60], [-2.65, 94.93]], "#91513f", 0.3, { grin });
  patch(mesh, [[-2.41, 94.36], [-1.06, 94.18], [0.10, 94.43], [-1.08, 93.96]], "#de8e73", 0.29, { grin });
  return mesh.finish();
}
