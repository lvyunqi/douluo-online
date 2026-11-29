import {
  BufferGeometry,
  Float32BufferAttribute,
  Int8BufferAttribute,
  NearestFilter,
  Texture,
} from "three";
import { FOOT_Y, TILE_W } from "./hero-rig";
import { handRig, headSlot, skinFormat } from "./skin-layout";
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
  [headSlot, 0, 104, 0, 56, 0, 0.78, 0, 4],
  // Locks on the back of the head have their own two joints.
  [headSlot, 0, 104, 42, 88, -10, 0.27, 4, 4],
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
      jointY = 107;
      if (y > 117) {
        base = child;
        child = col === 0 ? 23 : 24;
        jointY = 128;
      }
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
      jointY = col === 5 ? handRig.leftElbow[1] : handRig.rightElbow[1];
      if (y > jointY + 6) {
        base = child;
        child = col === 5 ? 22 : 11;
        jointY = col === 5 ? handRig.leftPalm[1] : handRig.rightPalm[1];
      }
      break;
    case headSlot:
      base = drape ? 20 : 2;
      child = drape ? 21 : 2;
      jointY = 64;
      break;
  }
  const t = Math.max(0, Math.min(1, (y - jointY + 6) / 12));
  return [base, child, t * t * (3 - 2 * t)];
}
type Band = {
  y: number;
  left: number;
  right: number;
  pigmentY?: number;
  pigmentX?: number;
};
// Keep scanline spans in character coordinates, UVs in the original replaceable PNG.
function scanSkin(image: HTMLImageElement) {
  const c = document.createElement("canvas");
  const skinWidth = image.naturalWidth,
    tiles = skinFormat(skinWidth).tiles;
  c.width = skinWidth;
  c.height = image.naturalHeight;
  const g = c.getContext("2d")!;
  g.drawImage(image, 0, 0);
  const pixels = g.getImageData(0, 0, c.width, c.height).data;
  return sections.map(
    ([col, minX, maxX, minY, maxY, z, depth, front, rear]) => {
      const {
        rect: [ox, oy, w, h],
        views,
        sides,
      } = tiles[col];
      const scan = (row: number, y: number): Band | undefined => {
        const [u, v] = views[row];
        let left = Infinity,
          right = -Infinity;
        for (let x = Math.max(ox, minX); x < Math.min(ox + w, maxX); x++) {
          const k = ((v + y - oy) * skinWidth + u + x - ox) * 4;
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
      // Older PNGs contain only the boot. Continue its fabric up to the hip
      // under the coat, sampling its upper texels without changing the atlas.
      if (col <= 1 && bands.length && bands[0].y > 83) {
        const top = bands[0],
          centre = col === 0 ? 44 : 58;
        const upper: Band[] = [];
        for (let y = 81.5; y < top.y; y++) {
          const t = (y - 81.5) / (top.y - 81.5);
          const mid = centre * (1 - t) + (top.left + top.right) * 0.5 * t;
          const radius = (1 - t) * 6 + t * (top.right - top.left) * 0.5;
          const dye = bands[1] ?? top;
          const band = {
            y,
            left: mid - radius,
            right: mid + radius,
            pigmentY: dye.y,
            pigmentX: (dye.left + dye.right) * 0.5,
          };
          upper.push(band);
          backs.set(y, band);
        }
        bands.unshift(...upper);
      }
      return { col, views, sides, ox, oy, z, depth, front, rear, bands, backs };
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
    views,
    sides,
    ox,
    oy,
    z,
    depth,
    front,
    rear,
    bands,
    backs,
  } of outlines) {
    const drape = col === headSlot && front === 4;
    const skull = col === headSlot && !drape;
    // Neighbouring sectors share positions and normals, but no triangle crosses UV islands.
    const a = sides ? Math.PI * 0.38 : Math.PI / 2;
    const sectors = [
      { from: -a, to: a, side: -1, row: front },
      { from: Math.PI - a, to: Math.PI + a, side: -1, row: rear },
    ];
    if (sides)
      sectors.push(
        { from: Math.PI + a, to: 2 * Math.PI - a, side: 0, row: front },
        { from: a, to: Math.PI - a, side: 1, row: front },
      );
    for (const { from, to, side, row } of sectors) {
      const segments = Math.max(
        2,
        Math.round(((to - from) / Math.PI) * (skull ? 24 : 14)),
      );
      const [atlasX, atlasY] = views[row];
      let previousRing = -1;
      for (const [i, band] of bands.entries()) {
        // Reject unsampled rings before evaluating skull depth, slope and weights.
        if (cloud === "tips") {
          const tip =
            (col === 2 && band.y > 64) ||
            (drape && band.y > 68) ||
            (col === 3 && band.y > 101);
          const joint =
            col <= 1
              ? Math.abs(band.y - 107) < 4 || Math.abs(band.y - 128) < 3
              : col === 5 || col === 6
                ? Math.abs(band.y - 55) < 4 || Math.abs(band.y - 71) < 4
                : false;
          if ((!tip && !joint) || i % 3 !== 0) continue;
        } else if (cloud === "full") {
          if (col !== headSlot && i % 2 !== 0) continue;
        } else if (i % 3 !== 0 && i !== bands.length - 1) continue;
        // Convolve the limb contour at skin load. The three taps round isolated
        // one-pixel stair steps; the UV still uses the original painted scanline.
        const limb = col <= 1 || col === 5 || col === 6;
        const prev = limb ? bands[Math.max(0, i - 1)] : band;
        const next = limb ? bands[Math.min(bands.length - 1, i + 1)] : band;
        const left = (prev.left + 2 * band.left + next.left) * 0.25;
        const right = (prev.right + 2 * band.right + next.right) * 0.25;
        const mid = (left + right) * 0.5,
          rx = (right - left) * 0.5;
        // The painted outline includes jewellery. Fit skull depth to height so a clasp
        // protruding on one scanline cannot inflate the forehead or the cheek behind it.
        const skullDepth = skull
          ? 17.4 * Math.sqrt(Math.max(0.05, 1 - ((band.y - 31.5) / 21) ** 2))
          : 0;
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
        const source = row === rear ? backs.get(band.y)! : band;
        const emit = (t: number, capCentre = false) => {
          const angle = from + (to - from) * t;
          const horizontal = capCentre ? 0 : Math.sin(angle);
          const span = skull
            ? Math.sign(horizontal) * Math.abs(horizontal) ** 0.72
            : horizontal;
          const bx = mid + rx * span;
          const forward = capCentre ? 0 : Math.cos(angle);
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
            length = Math.hypot(nx, ny, nz) || 1;
          normals.push(
            Math.round((nx * 127) / length),
            capCentre
              ? i === 0
                ? 127
                : -127
              : Math.round((ny * 127) / length),
            Math.round((nz * 127) / length),
          );
          const pigmentX =
            skull && row === front
              ? Math.sign(horizontal) * Math.abs(horizontal) ** 1.18
              : span;
          const tx =
            source.left +
            0.5 +
            (pigmentX + 1) * 0.5 * Math.max(0, source.right - source.left - 1);
          let px = atlasX + (band.pigmentX ?? tx) - ox,
            py = atlasY + (band.pigmentY ?? band.y) - oy;
          if (side >= 0 && sides) {
            const [sx, sy, width] = sides;
            px =
              sx + side * width + 0.5 + (side === 0 ? t : 1 - t) * (width - 1);
            py = sy + (band.pigmentY ?? band.y) - oy;
          }
          const binding = bindWeight(col, bx, band.y, drape);
          positions.push(
            (bx - TILE_W / 2) * unit,
            (FOOT_Y - band.y) * unit,
            bz * unit,
          );
          bones.push(...binding);
          uv.push(px / image.naturalWidth, 1 - py / image.naturalHeight);
          if (cloud) radii.push(col === headSlot ? 1.12 * unit : 1.85 * unit);
        };
        // Generate only every third mesh ring, retaining the thin ends and the UV silhouette.
        if (!cloud) {
          const edge = positions.length / 3;
          for (let k = 0; k <= segments; k++) emit(k / segments);
          if (previousRing >= 0)
            for (let k = 0; k < segments; k++) {
              const a = edge + k,
                b = previousRing + k;
              indices.push(a, b, b + 1, a, b + 1, a + 1);
            }
          if (i === 0 || i === bands.length - 1) {
            // Close horizontal cuts so the crown and hem stay solid from above.
            const centre = positions.length / 3;
            emit(0.5, true);
            for (let k = 0; k < segments; k++)
              indices.push(centre, edge + k, edge + k + 1);
          }
          previousRing = edge;
        } else {
          const spacing =
            cloud === "tips" ? 3.4 : col === headSlot ? 1.35 : 2.25;
          const count = Math.max(
            2,
            Math.ceil(((to - from) * (rx + rz) * 0.5) / spacing),
          );
          for (let k = 0; k < count; k++) emit((k + 0.5) / count);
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
  const { width, height, tiles, fullHeads } = skinFormat(image.naturalWidth);
  const head = tiles[headSlot],
    patches = tiles.slice(headSlot + 1);
  const [x, y, w, h] = patches[0].rect;
  const u = head.views[0][0] + x - head.rect[0];
  const v = head.views[0][1] + y - head.rect[1];
  const face = {
    fullHeads,
    bounds: [u / width, 1 - (v + h) / height, (u + w) / width, 1 - v / height],
    shifts: [
      [0, 0],
      ...patches.map(({ views }) => [
        (views[0][0] - u) / width,
        (v - views[0][1]) / height,
      ]),
    ],
  };
  return { geometry, atlas, face };
}
export type HeroSurface = ReturnType<typeof heroSurface>;
