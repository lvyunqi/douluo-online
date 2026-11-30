import { heroJoints, unit } from "../hero-motion";
import { AvatarMesh, avatarHeadFit } from "./mesh";

export const faceSkin = "#efb180";
const center = -1;
const rows = [
  [87.65, 2.80, 2.7, 2.10, "#e7a479"],
  [88.65, 4.55, 4.15, 1.95, "#e9a87c"],
  [90.4, 7.25, 6.55, 1.28, "#edac7f"],
  [93.4, 9.28, 8.7, 0.72, faceSkin],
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
  mesh.sculpt = ([x, y, z]) => {
    const lateral = x - center;
    const front = Math.max(0, Math.min(1, z / 5));
    return [
      lateral * 0.13 * Math.exp(-((y - 98.4) ** 2) / 40),
      1.55 * front * Math.exp(-((y - 91.8) ** 2) / 11),
      0.88 * front * Math.exp(-(lateral ** 2) / 6 - ((y - 100) ** 2) / 8),
    ];
  };
  mesh.rings(rows.length, 32, (row, theta) => {
    const [y, width, radius, offset, color] = rows[row];
    const x = center + Math.cos(theta) * width;
    return mesh.vertex([x, y, offset + Math.sin(theta) * radius], color, head, { jaw: jaw(x, y) });
  });

  for (const side of [-1, 1]) {
    mesh.ellipsoid([center + side * 11.9, 99.4, -0.5], [1.48, 2.90, 2.05], "#e5a173", head, 10, 6);
    mesh.ellipsoid([center + side * 12.6, 99.2, 0.8], [0.59, 1.50, 0.89], "#bc775a", head, 8, 5);
    const x = center + side * 4.98;
    const pixels = (points: readonly Pixel[]) => points.map(([dx, y]) => [x + side * dx, y] as const);
    const columns = 9, levels = 6, lid = 102.32;
    for (let row = 0; row < levels; row++) {
      for (let col = 0; col < columns; col++) {
        const u = col / (columns - 1), v = row / (levels - 1);
        const px = x + 7.28 * (u - 0.5), y = 100.25 + 4.87 * v + side * (u - 0.5) * 0.23;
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
    patch(mesh, pixels([[-2.79, 106.30], [-1.46, 107.32], [0.17, 107.70], [2.27, 107.32], [2.88, 106.94], [0, 107.12], [-1.46, 106.87]]), "#684733", 0.3, { eye: side, grin: (x, y) => [x, y + 0.34] });
    patch(mesh, oval(center + side * 7.1, 98.03, 1.66, 0.50), "#eda783", 0.17);
  }

  const noseDepth = faceDepth(center, 99.35, 0);
  mesh.ellipsoid([center, 99.19, noseDepth - 0.17], [0.63, 0.92, 0.49], "#f3b98c", head, 12, 6);
  const grin = (x: number, y: number): Pixel => [center + (x - center) * 1.29, 95.10 + (y - 95.10) * 1.9 + Math.abs(x - center) * 0.29];
  patch(mesh, [[-3.18, 95.38], [-2.20, 95.22], [-1, 95.15], [0.20, 95.22], [1.18, 95.38], [0.19, 95.02], [-1, 94.83], [-2.19, 95.02]], "#9c5c4a", 0.27, { grin });
  patch(mesh, [[-2.06, 94.51], [-1, 94.39], [0.06, 94.51], [-1, 94.22]], "#e09b81", 0.23, { grin });
  return mesh.finish();
}
