import { BufferGeometry, Float32BufferAttribute, NearestFilter, Texture } from "three";
import layout from "../../../content/hero-skin.json";
import { FOOT_Y, TILE_W, skinHeight, skinWidth } from "./hero-rig";
import { unit } from "./hero-motion";

const sections = [
  // atlas column, clip left/right, clip top/bottom, depth offset, thickness, front/rear rows
  [0, 0, 104, 0, 140, 0, .84, 0, 4], [1, 0, 104, 0, 140, 0, .84, 0, 4],
  [2, 0, 52, 0, 140, -9, .44, 0, 4], [2, 52, 104, 0, 140, -9, .44, 0, 4],
  [3, 0, 104, 0, 140, 0, .67, 0, 4], [4, 0, 104, 0, 140, 0, .72, 0, 4],
  [5, 0, 104, 0, 140, 1, .9, 0, 4], [6, 0, 104, 0, 140, 1, .9, 0, 4],
  [7, 0, 104, 0, 140, 2, .34, 0, 0], [8, 0, 104, 0, 56, 0, .78, 0, 4],
  // Locks on the back of the head have their own two joints.
  [8, 0, 104, 42, 88, -10, .27, 4, 4],
];
function bindWeight(col: number, x: number, y: number, drape: boolean) {
  let base = 0, child = 0, jointY = 0;
  switch (col) {
    case 0: case 1: base = col === 0 ? 3 : 5; child = base + 1; jointY = 117; break;
    case 2: base = x < 52 ? 12 : 14; child = base + 1; jointY = 62; break;
    case 3: base = x < 51 ? 16 : 18; child = base + 1; jointY = 94; break;
    case 4: base = 0; child = 1; jointY = 0; break;
    case 5: case 6: base = col === 5 ? 7 : 9; child = base + 1; jointY = 66; break;
    case 7: base = child = 11; break;
    case 8: base = drape ? 20 : 2; child = drape ? 21 : 2; jointY = 64; break;
  }
  return [base, child, Math.max(0, Math.min(1, (y - jointY + 5) / 10))];
}
type Band = { y: number; left: number; right: number };
// Keep scanline spans in character coordinates, UVs in the original replaceable PNG.
export function heroSurface(image: HTMLImageElement, cloud = false) {
  const c = document.createElement("canvas");
  c.width = skinWidth; c.height = skinHeight;
  const g = c.getContext("2d")!;
  g.drawImage(image, 0, 0);
  const pixels = g.getImageData(0, 0, c.width, c.height).data;
  const positions: number[] = [], uv: number[] = [], bones: number[] = [], indices: number[] = [];
  const centres: number[] = [], weights: number[] = [], texels: number[] = [], radii: number[] = [];
  for (const [col, minX, maxX, minY, maxY, z, depth, front, rear] of sections) {
    const [ox, oy, w, h] = layout.slots[col].rect;
    const scan = (row: number, y: number): Band | undefined => {
      let left = Infinity, right = -Infinity;
      for (let x = Math.max(ox, minX); x < Math.min(ox + w, maxX); x++) {
        const k = ((row * layout.cell + y - oy) * skinWidth + col * layout.cell + x - ox) * 4;
        if (pixels[k + 3] >= 128) { left = Math.min(left, x); right = x + 1; }
      }
      if (right > left) return { y: y + .5, left, right };
    };
    const bands: Band[] = [];
    const backs = new Map<number, Band>();
    for (let y = Math.max(oy, minY); y < Math.min(oy + h, maxY); y++) {
      const band = scan(front, y);
      if (!band) continue;
      bands.push(band);
      backs.set(band.y, scan(rear, y) ?? band);
    }
    if (!bands.length) continue;
    const drape = col === 8 && front === 4;
    // Use separate vertices on the two UV seams. Both halves share exactly the same rim.
    for (const half of [0, 1]) {
      const start = positions.length / 3;
      const row = half ? rear : front;
      const segments = 14;
      for (const [i, band] of bands.entries()) {
        const mid = (band.left + band.right) / 2, rx = (band.right - band.left) / 2;
        const rz = Math.min(rx * depth, col === 8 ? 17 : col === 3 ? 16 : 12);
        const source = half ? backs.get(band.y)! : band;
        const emit = (angle: number, cloud: boolean) => {
          const horizontal = Math.sin(angle) * (half ? -1 : 1);
          const bx = mid + rx * horizontal;
          const bz = z + Math.cos(angle) * rz * (half ? -1 : 1);
          const tx = source.left + .5 + (horizontal + 1) * .5 * Math.max(0, source.right - source.left - 1);
          const u = (col * layout.cell + tx - ox) / skinWidth;
          const v = 1 - (row * layout.cell + band.y - oy) / skinHeight;
          const binding = bindWeight(col, bx, band.y, drape);
          const pos = [(bx - TILE_W / 2) * unit, (FOOT_Y - band.y) * unit, bz * unit];
          if (cloud) {
            centres.push(...pos); weights.push(...binding); texels.push(u, v);
            radii.push(col === 8 ? 1.12 * unit : 1.85 * unit);
          } else {
            positions.push(...pos); bones.push(...binding); uv.push(u, v);
          }
        };
        // Generate only every third mesh ring, retaining the thin ends and the UV silhouette.
        if (i % 3 === 0 || i === bands.length - 1) {
          const edge = positions.length / 3;
          for (let k = 0; k <= segments; k++)
            emit(Math.PI * (k / segments - .5), false);
          if (edge !== start) for (let k = 0; k < segments; k++) {
            const a = edge + k, b = a - segments - 1;
            indices.push(a, b, b + 1, a, b + 1, a + 1);
          }
          if (i === 0 || i === bands.length - 1) {
            // Close horizontal cuts so the crown and hem stay solid from above.
            for (let k = 1; k < segments; k++) indices.push(edge, edge + k, edge + k + 1);
          }
        }
        const spacing = col === 8 ? 1.35 : 2.25;
        if (cloud && i % (col === 8 ? 1 : 2) === 0) {
          const count = Math.max(2, Math.ceil(Math.PI * (rx + rz) * .5 / spacing));
          for (let k = 0; k < count; k++) emit(Math.PI * ((k + .5) / count - .5), true);
        }
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  geometry.setAttribute("binding", new Float32BufferAttribute(bones, 3));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  const atlas = new Texture(image);
  atlas.magFilter = atlas.minFilter = NearestFilter;
  atlas.generateMipmaps = false;
  atlas.needsUpdate = true;
  return { geometry, atlas, centres, weights, texels, radii };
}
export type HeroSurface = ReturnType<typeof heroSurface>;
