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
type FaceRow = readonly [height: number, width: number, radius: number, offset: number, color: string];
export type FaceStyle = "classic" | "cel";
const celRows: readonly FaceRow[] = [
  [90.3, 2.7, 3.2, 4.1, "#f1bd99"], [91.0, 4.7, 5.6, 3.4, "#f6c9a6"],
  [92.5, 7.95, 8.15, 2.15, "#f9cfad"], [94.6, 10.65, 9.8, 1.34, "#fbd3b3"],
  [97.3, 12.38, 11.3, .50, "#fbd4b5"], [101.0, 12.90, 12.3, -.37, "#fbd5b7"],
  [105.0, 12.85, 12.9, -.94, "#fbd5b7"], [110, 12.5, 12.85, -1.55, "#fad0ae"],
  [114.5, 10.9, 11.4, -1.75, "#f8caa6"], [118, 6.8, 7.15, -1.7, "#f5c29f"],
  [120, 0.35, 0.35, -1.1, "#f5c29f"],
];

function faceDepth(rows: readonly FaceRow[], x: number, y: number, lift: number) {
  const i = rows.findIndex(([height]) => height >= y);
  const lo = rows[Math.max(0, i - 1)], hi = rows[Math.max(0, i)];
  const f = lo === hi ? 0 : (y - lo[0]) / (hi[0] - lo[0]);
  const width = lo[1] + (hi[1] - lo[1]) * f;
  const radius = lo[2] + (hi[2] - lo[2]) * f;
  return lo[3] + (hi[3] - lo[3]) * f + radius * Math.sqrt(Math.max(0, 1 - ((x - center) / width) ** 2)) + lift;
}

const jaw = (x: number, y: number) => (x - center) * Math.max(0, Math.min(1, (99.5 - y) / 10)) * 0.16;

function facePatch(
  mesh: AvatarMesh, rows: readonly FaceRow[], outline: readonly Pixel[], color: string, lift: number,
  move: { eye?: number; closeY?: number; grin?: (x: number, y: number) => Pixel } = {},
) {
  const [cx, cy] = outline.reduce(([sx, sy], [x, y]) => [sx + x / outline.length, sy + y / outline.length], [0, 0]);
  const paint = (x: number, y: number) => {
    const z = faceDepth(rows, x, y, lift);
    const newY = move.closeY === undefined ? y : move.closeY + (y - move.closeY) * 0.065;
    const [mx, my] = move.grin?.(x, y) ?? [x, y];
    return mesh.vertex([x, y, z], color, head, {
      jaw: jaw(x, y), eyeSpacing: (move.eye ?? 0) * 0.9,
      blink: [0, newY - y, faceDepth(rows, x, newY, lift) - z],
      smile: [mx - x, my - y, faceDepth(rows, mx, my, lift) - z],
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

export function buildFace(style: FaceStyle = "classic") {
  const mesh = new AvatarMesh(unit, true, avatarHeadFit);
  const profile = style === "cel" ? celRows : rows;
  const depth = (x: number, y: number, lift: number) => faceDepth(profile, x, y, lift);
  const patch = (outline: readonly Pixel[], color: string, lift: number, move?: Parameters<typeof facePatch>[5]) =>
    facePatch(mesh, profile, outline, color, lift, move);
  mesh.sculpt = ([x, y, z]) => {
    const lateral = x - center;
    const front = Math.max(0, Math.min(1, z / 5));
    return [
      lateral * 0.13 * Math.exp(-((y - 98.4) ** 2) / 40),
      1.55 * front * Math.exp(-((y - 91.8) ** 2) / 11),
      0.88 * front * Math.exp(-(lateral ** 2) / 6 - ((y - 100) ** 2) / 8),
    ];
  };
  const skin = () => true;
  mesh.skinMask = skin;
  mesh.rings(profile.length, 32, (row, theta) => {
    const [y, width, radius, offset, color] = profile[row];
    const x = center + Math.cos(theta) * width;
    return mesh.vertex([x, y, offset + Math.sin(theta) * radius], color, head, { jaw: jaw(x, y) });
  });

  for (const side of [-1, 1]) {
    mesh.skinMask = skin;
    mesh.ellipsoid([center + side * 11.9, 99.4, -0.5], [1.48, 2.90, 2.05], "#e5a173", head, 10, 6);
    mesh.ellipsoid([center + side * 12.6, 99.2, 0.8], [0.59, 1.50, 0.89], "#bc775a", head, 8, 5);
    mesh.skinMask = undefined;
    const x = center + side * 4.98;
    const pixels = (points: readonly Pixel[]) => points.map(([dx, y]) =>
      [x + side * dx, style === "cel" ? y - .13 * dx : y] as const);
    if (style === "cel") {
      const eye = { eye: side, closeY: 102.45 };
      patch(pixels([[-3.74,102.98],[-2.7,103.12],[1.6,103.32],[3.55,103.46],[3.39,102.65],[2.65,101.53],[1.12,100.88],[-.97,100.83],[-2.64,101.28],[-3.47,102.2]]), "#fff1db", .38, eye);
      patch(pixels([[-1.94,103.52],[1.75,103.74],[1.74,102.54],[1.28,101.48],[.48,101.02],[-.49,101.0],[-1.35,101.4],[-1.88,102.37]]), "#a74f50", .55, eye);
      patch(oval(x,102.5,0.85,1.03), "#efac64", .65, eye);
      patch(oval(x-side*.27,102.99,.32,.34), "#fff1bb", .76, eye);
      patch(pixels([[-3.9,103.27],[-2.12,103.55],[1.24,103.76],[3.57,104.14],[4.19,104.54],[3.65,103.39],[3.34,102.58],[2.95,103.18],[-1.93,102.94],[-3.59,102.72]]), "#61343a", .83, eye);
      patch(pixels([[-2.9,106.08],[-.82,106.59],[2.58,106.93],[2.92,106.82],[-.8,106.22]]), "#92605a", .38, { eye: side });
      mesh.skinMask = skin;
      for (const offset of [0, 0.62]) {
        patch(pixels([[2.13+offset,99.20],[2.28+offset,99.28],[2.59+offset,98.52],[2.43+offset,98.57]]), "#df9e89", .24);
      }
      continue;
    }
    const columns = 9, levels = 6, lid = 102.32;
    for (let row = 0; row < levels; row++) {
      for (let col = 0; col < columns; col++) {
        const u = col / (columns - 1), v = row / (levels - 1);
        const px = x + 7.28 * (u - 0.5), y = 100.25 + 4.87 * v + side * (u - 0.5) * 0.23;
        const closed = lid + (y - lid) * 0.085 + Math.sin(Math.PI * u) * 0.25;
        const z = depth(px, y, 0.32);
        const d = mesh.vertex([px, y, z], "#ffffff", head, {
          eyeSpacing: side * 0.9,
          blink: [0, closed - y, depth(px, closed, 0.34) - z],
          inkUv: [((side < 0 ? 2.5 : 66.5) + u * 59) / 128, (2.5 + v * 43) / 48],
        });
        if (row && col) {
          mesh.triangle(d - columns - 1, d - columns, d - 1);
          mesh.triangle(d - columns, d, d - 1);
        }
      }
    }
    patch(pixels([[-2.79, 106.30], [-1.46, 107.32], [0.17, 107.70], [2.27, 107.32], [2.88, 106.94], [0, 107.12], [-1.46, 106.87]]), "#684733", 0.3, { eye: side, grin: (x, y) => [x, y + 0.34] });
    mesh.skinMask = skin;
    patch(oval(center + side * 7.1, 98.03, 1.66, 0.50), "#eda783", 0.17);
  }

  const grin = (x: number, y: number): Pixel => [center + (x - center) * 1.29, 95.10 + (y - 95.10) * 1.9 + Math.abs(x - center) * 0.29];
  if (style === "cel") {
    mesh.loft([
      {at:[center,100.9,depth(center,100.9,-.27)],radius:[.40,.39],bone:head,color:"#fbd4b5"},
      {at:[center,99.2,depth(center,99.2,.27)],radius:[.50,.65],bone:head,color:"#fbd1af"},
      {at:[center,98.62,depth(center,98.62,.55)],radius:[.60,.76],bone:head,color:"#f8caab"},
      {at:[center,98.25,depth(center,98.25,.20)],radius:[.31,.40],bone:head,color:"#efb997"},
    ], 12);
    patch(oval(center+.13,98.51,.16,.15), "#be917c", 1.30);
    mesh.skinMask = undefined;
    patch([[center-1.12,94.99],[center-.27,94.85],[center+.42,94.87],[center+1.0,94.96],[center+.36,94.69],[center-.33,94.68]], "#a57168", .30, { grin });
    return mesh.finish();
  }
  const noseDepth = depth(center, 99.35, 0);
  mesh.ellipsoid([center, 99.19, noseDepth - 0.17], [0.63, 0.92, 0.49], "#f3b98c", head, 12, 6);
  mesh.skinMask = undefined;
  patch([[-3.18, 95.38], [-2.20, 95.22], [-1, 95.15], [0.20, 95.22], [1.18, 95.38], [0.19, 95.02], [-1, 94.83], [-2.19, 95.02]], "#9c5c4a", 0.27, { grin });
  patch([[-2.06, 94.51], [-1, 94.39], [0.06, 94.51], [-1, 94.22]], "#e09b81", 0.23, { grin });
  return mesh.finish();
}
