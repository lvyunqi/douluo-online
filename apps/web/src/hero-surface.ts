import {
  BufferGeometry,
  Float32BufferAttribute,
  Int8BufferAttribute,
  NearestFilter,
  Texture,
} from "three";
import layout from "../../../content/hero-skin.json";
import { FOOT_Y, TILE_W, skinHeight, skinSlots } from "./hero-rig";
import { unit } from "./hero-motion";

const sections = [
  // atlas column, clip left/right, clip top/bottom, depth offset, thickness, front/rear rows
  [0, 0, 104, 0, 140, 0, 0.84, 0, 4],
  [1, 0, 104, 0, 140, 0, 0.84, 0, 4],
  [2, 0, 52, 0, 140, -9, 0.44, 0, 4],
  [2, 52, 104, 0, 140, -9, 0.44, 0, 4],
  [3, 0, 104, 0, 140, 0, 0.75, 0, 4],
  [4, 0, 104, 0, 140, 0, 0.85, 0, 4],
  [5, 0, 104, 0, 140, 1, 0.9, 0, 4],
  [6, 0, 104, 0, 140, 1, 0.9, 0, 4],
  [7, 0, 104, 0, 140, 2, 0.34, 0, 0],
  [8, 0, 104, 0, 56, 0, 0.78, 0, 4],
  // Locks on the back of the head have their own two joints.
  [8, 0, 104, 42, 88, -10, 0.27, 4, 4],
];
function bindWeight(col: number, x: number, y: number, drape: boolean) {
  let base = 0,
    child = 0,
    jointY = 0;
  switch (col) {
    case 0:
    case 1:
      base = col === 0 ? 3 : 5;
      child = base + 1;
      jointY = 117;
      break;
    case 2:
      base = x < 52 ? 12 : 14;
      child = base + 1;
      jointY = 62;
      break;
    case 3:
      base = x < 51 ? 16 : 18;
      child = base + 1;
      jointY = 94;
      break;
    case 4:
      base = 0;
      child = 1;
      jointY = 0;
      break;
    case 5:
    case 6:
      base = col === 5 ? 7 : 9;
      child = base + 1;
      jointY = 66;
      break;
    case 7:
      base = child = 11;
      break;
    case 8:
      base = drape ? 20 : 2;
      child = drape ? 21 : 2;
      jointY = 64;
      break;
  }
  return [base, child, Math.max(0, Math.min(1, (y - jointY + 5) / 10))];
}
type Band = { y: number; left: number; right: number };
// Keep scanline spans in character coordinates, UVs in the original replaceable PNG.
function scanSkin(image: HTMLImageElement) {
  const c = document.createElement("canvas");
  const skinWidth = image.naturalWidth,
    tiles = skinSlots(skinWidth);
  c.width = skinWidth;
  c.height = skinHeight;
  const g = c.getContext("2d")!;
  g.drawImage(image, 0, 0);
  const pixels = g.getImageData(0, 0, c.width, c.height).data;
  return sections.map(
    ([col, minX, maxX, minY, maxY, z, depth, front, rear]) => {
      const {
        rect: [ox, oy, w, h],
        origin: [u],
      } = tiles[col];
      const scan = (row: number, y: number): Band | undefined => {
        let left = Infinity,
          right = -Infinity;
        for (let x = Math.max(ox, minX); x < Math.min(ox + w, maxX); x++) {
          const k = ((row * layout.cell + y - oy) * skinWidth + u + x - ox) * 4;
          if (pixels[k + 3] >= 128) {
            left = Math.min(left, x);
            right = x + 1;
          }
        }
        if (right > left) return { y: y + 0.5, left, right };
      };
      const bands: Band[] = [];
      const backs = new Map<number, Band>();
      for (let y = Math.max(oy, minY); y < Math.min(oy + h, maxY); y++) {
        const band = scan(front, y);
        if (!band) continue;
        bands.push(band);
        backs.set(band.y, scan(rear, y) ?? band);
      }
      return { col, u, ox, oy, z, depth, front, rear, bands, backs };
    },
  );
}
const silhouettes = new WeakMap<
  HTMLImageElement,
  ReturnType<typeof scanSkin>
>();
export function sampleSurface(
  image: HTMLImageElement,
  cloud?: "tips" | "full",
) {
  let outlines = silhouettes.get(image);
  if (!outlines) {
    outlines = scanSkin(image);
    silhouettes.set(image, outlines);
  }
  const positions: number[] = [],
    uv: number[] = [],
    bones: number[] = [],
    indices: number[] = [];
  const radii: number[] = [],
    normals: number[] = [];
  for (const {
    col,
    u: atlasX,
    ox,
    oy,
    z,
    depth,
    front,
    rear,
    bands,
    backs,
  } of outlines) {
    const drape = col === 8 && front === 4;
    // Use separate vertices on the two UV seams. Both halves share exactly the same rim.
    for (const half of [0, 1]) {
      const start = positions.length / 3;
      const row = half ? rear : front;
      const segments = col === 8 && !drape ? 24 : 14;
      for (const [i, band] of bands.entries()) {
        const mid = (band.left + band.right) / 2,
          rx = (band.right - band.left) / 2;
        const skull = col === 8 && !drape;
        // The painted outline includes jewellery. Fit skull depth to height so a clasp
        // protruding on one scanline cannot inflate the forehead or the cheek behind it.
        const skullDepth =
          17.4 * Math.sqrt(Math.max(0.05, 1 - ((band.y - 31.5) / 21) ** 2));
        const rz = skull
          ? Math.min(rx * 1.09, skullDepth)
          : Math.min(rx * depth, col === 3 ? 18 : 13);
        const above = bands[Math.max(0, i - 2)],
          below = bands[Math.min(bands.length - 1, i + 2)];
        const slope = Math.max(
          -1,
          Math.min(
            1,
            (below.right - below.left - (above.right - above.left)) /
              (2 * Math.max(1, below.y - above.y)),
          ),
        );
        const source = half ? backs.get(band.y)! : band;
        const emit = (angle: number) => {
          const horizontal = Math.sin(angle) * (half ? -1 : 1);
          const span = skull
            ? Math.sign(horizontal) * Math.abs(horizontal) ** 0.72
            : horizontal;
          const bx = mid + rx * span;
          const forward = Math.cos(angle) * (half ? -1 : 1);
          const nose =
            skull && forward > 0
              ? 3.4 * Math.exp(-((bx - 51) ** 2) / 8 - (band.y - 36) ** 2 / 10)
              : 0;
          // A gently rounded facial plane keeps the two eyes at similar depth.
          const cheek =
            skull && forward > 0
              ? 1.35 *
                Math.exp(
                  -((Math.abs(bx - 51) - 7) ** 2) / 16 -
                    (band.y - 38) ** 2 / 18,
                )
              : 0;
          const bz = z + forward * (rz + cheek) + nose;
          const nx = horizontal / Math.max(1, rx),
            ny = slope / Math.max(1, rx),
            nz = forward / Math.max(1, rz),
            length = Math.hypot(nx, ny, nz);
          normals.push(
            Math.round((nx * 127) / length),
            Math.round((ny * 127) / length),
            Math.round((nz * 127) / length),
          );
          const pigmentX =
            skull && !half
              ? Math.sign(horizontal) * Math.abs(horizontal) ** 1.18
              : span;
          const tx =
            source.left +
            0.5 +
            (pigmentX + 1) * 0.5 * Math.max(0, source.right - source.left - 1);
          const u = (atlasX + tx - ox) / image.naturalWidth;
          const v = 1 - (row * layout.cell + band.y - oy) / skinHeight;
          const binding = bindWeight(col, bx, band.y, drape);
          positions.push(
            (bx - TILE_W / 2) * unit,
            (FOOT_Y - band.y) * unit,
            bz * unit,
          );
          bones.push(...binding);
          uv.push(u, v);
          if (cloud) radii.push(col === 8 ? 1.12 * unit : 1.85 * unit);
        };
        // Generate only every third mesh ring, retaining the thin ends and the UV silhouette.
        if (!cloud && (i % 3 === 0 || i === bands.length - 1)) {
          const edge = positions.length / 3;
          for (let k = 0; k <= segments; k++)
            emit(Math.PI * (k / segments - 0.5));
          if (edge !== start)
            for (let k = 0; k < segments; k++) {
              const a = edge + k,
                b = a - segments - 1;
              indices.push(a, b, b + 1, a, b + 1, a + 1);
            }
          if (i === 0 || i === bands.length - 1) {
            // Close horizontal cuts so the crown and hem stay solid from above.
            for (let k = 1; k < segments; k++)
              indices.push(edge, edge + k, edge + k + 1);
          }
        }
        const tip =
          (col === 2 && band.y > 64) ||
          (drape && band.y > 68) ||
          (col === 3 && band.y > 101);
        const spacing = cloud === "tips" ? 3.4 : col === 8 ? 1.35 : 2.25;
        if (
          cloud &&
          (cloud === "full" || tip) &&
          i % (cloud === "tips" ? 3 : col === 8 ? 1 : 2) === 0
        ) {
          const count = Math.max(
            2,
            Math.ceil((Math.PI * (rx + rz) * 0.5) / spacing),
          );
          for (let k = 0; k < count; k++)
            emit(Math.PI * ((k + 0.5) / count - 0.5));
        }
      }
    }
  }
  return { positions, uv, bones, indices, radii, normals };
}
export function heroSurface(image: HTMLImageElement) {
  const { positions, uv, bones, indices, normals } = sampleSurface(image);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  geometry.setAttribute("binding", new Float32BufferAttribute(bones, 3));
  geometry.setAttribute("normal", new Int8BufferAttribute(normals, 3, true));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  const atlas = new Texture(image);
  atlas.magFilter = atlas.minFilter = NearestFilter;
  atlas.generateMipmaps = false;
  atlas.needsUpdate = true;
  return { geometry, atlas };
}
export type HeroSurface = ReturnType<typeof heroSurface>;
