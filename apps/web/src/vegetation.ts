import { PaintMesh, random, type Point } from "./painted-mesh";
import {
  herbs,
  treeIds,
  treeSites,
  treeSpecies,
  treeSize,
  type HerbId,
} from "./botany";
import type { Brush } from "./leaf-brushes";
import { TreeCamera } from "./tree-camera";
import type { CanopyShadow } from "./environment-shadows";

export function groveArt(map: number, shadows: CanopyShadow[]) {
  const blocks = new Map<string, PaintMesh>(),
    cameraTrees = new TreeCamera(),
    leaves: Brush[] = [];
  for (const [x, z, floor, id, growth] of treeSites[map]) {
    const key = Math.floor(x / 112) + "," + Math.floor(z / 112);
    let g = blocks.get(key);
    if (!g) {
      g = new PaintMesh();
      blocks.set(key, g);
    }
    const r = random(x * 512 + z + map * 3517),
      s = treeSpecies[id],
      { height: h, radius: t, crown: w } = treeSize(floor, growth, s);
    const az = r() * Math.PI * 2,
      dx = Math.cos(az) * h * s.lean,
      dz = Math.sin(az) * h * s.lean;
    const fork: Point = [x + dx, h * 0.43, z + dz];
    g.beam([x, 0, z], fork, t, t * 0.72, s.bark, 8);
    const top: Point = [x + dx * 1.35, h, z + dz * 1.35];
    g.beam(fork, top, t * 0.72, 0.13, s.wood, 7);
    if (id === "birch") {
      for (let k = 1; k < 6; k++) {
        const u = k / 7,
          cx = x + dx * u,
          cz = z + dz * u,
          y = fork[1] * u,
          rad = t * (1 - 0.28 * u);
        const b = k * 2.4;
        g.tri(
          [cx + Math.cos(b) * rad, y, cz + Math.sin(b) * rad],
          [
            cx + Math.cos(b + 0.9) * rad,
            y + 0.26 * t,
            cz + Math.sin(b + 0.9) * rad,
          ],
          [
            cx + Math.cos(b + 0.35) * rad * 1.06,
            y + 0.42 * t,
            cz + Math.sin(b + 0.35) * rad * 1.06,
          ],
          "#685e51",
        );
      }
    }
    cameraTrees.add(
      x + dx * 0.5,
      h * 0.23,
      z + dz * 0.5,
      t + Math.hypot(dx, dz) * 0.5,
      h * 0.26,
    );
    cameraTrees.add(top[0], h * 0.7, top[2], t * 0.8, h * 0.3);
    for (let j = 0; j < (growth >= 145 ? 7 : 4); j++) {
      const a = az + j * 2.4,
        c = Math.cos(a),
        b = Math.sin(a);
      g.beam(
        [x + t * 0.42 * c, t * 2.9, z + t * 0.42 * b],
        [x + t * (2.7 + r()) * c, 0.12, z + t * (2.7 + r()) * b],
        t * 0.61,
        0.12,
        j % 3 ? s.bark : s.wood,
        5,
      );
    }
    const style = treeIds.indexOf(id);
    if (s.form === "spire" || s.form === "tier") {
      for (let tier = 0; tier < 5; tier++) {
        const u = tier / 4,
          y = h * (0.27 + 0.59 * u),
          radius = w * (1 - 0.81 * u);
        const cx = x + dx * (0.6 + u),
          cz = z + dz * (0.6 + u);
        const tip: Point = [
          top[0],
          tier === 4 ? h : y + h * (s.form === "tier" ? 0.17 : 0.3),
          top[2],
        ];
        const n = 11,
          ring: Point[] = [];
        for (let k = 0; k < n; k++) {
          const a = (k * 2 * Math.PI) / n + az + tier * 0.44,
            rad = radius * (0.86 + 0.18 * r());
          ring.push([
            cx + rad * Math.cos(a),
            y + h * (r() - 0.5) * 0.03,
            cz + rad * Math.sin(a),
          ]);
        }
        for (let k = 0; k < n; k++) {
          const p = ring[k],
            q = ring[(k + 1) % n];
          g.tri(tip, q, p, s.leaf[1 + ((k + tier) % 3)]);
          g.tri([cx, y - 0.04 * h, cz], p, q, s.leaf[k % 2]);
          const mid: Point = [
            (p[0] + q[0]) * 0.5,
            (p[1] + q[1]) * 0.5,
            (p[2] + q[2]) * 0.5,
          ];
          g.tri(
            p,
            [
              cx + (mid[0] - cx) * 1.05,
              mid[1] - h * 0.032,
              cz + (mid[2] - cz) * 1.05,
            ],
            [mid[0], mid[1] + h * 0.045, mid[2]],
            s.leaf[(k + 1) % 4],
          );
          if (s.form === "tier" && k % 3 === 0)
            g.beam([cx, y - 0.06 * h, cz], p, t * 0.3, t * 0.05, s.bark, 4);
        }
        cameraTrees.add(
          cx,
          (y + tip[1]) / 2,
          cz,
          radius * 1.18,
          (tip[1] - y) * 0.68,
        );
      }
    } else {
      const clusters = id === "birch" ? 6 : 8;
      for (let k = 0; k < clusters; k++) {
        const cap = k === clusters - 1,
          a = az + 2.4 * k,
          reach = cap ? 0 : w * (0.56 + 0.24 * r());
        const size = w * (cap ? 0.59 : 0.38 + 0.23 * r()),
          ry = size * (id === "birch" ? 0.99 : 0.69);
        const cx = top[0] + reach * Math.cos(a),
          cz = top[2] + reach * Math.sin(a),
          cy = cap ? h - ry : h * (0.61 + 0.21 * r());
        const elbow: Point = [
          fork[0] + (cx - fork[0]) * 0.56,
          cy - h * 0.17,
          fork[2] + (cz - fork[2]) * 0.56,
        ];
        g.beam(fork, elbow, t * 0.52, t * 0.27, s.bark, 5);
        g.beam(elbow, [cx, cy, cz], t * 0.29, t * 0.07, s.wood, 5);
        g.lump(cx, cy, cz, size, ry, size, s.leaf[k % 3], r, 8);
        cameraTrees.add(cx, cy, cz, size * 1.49, ry + size * 0.44);
        for (
          let j = 0;
          j < (x > 145 && x < 504 && z > 97 && z < 300 ? 26 : 12);
          j++
        ) {
          const a = r() * Math.PI * 2,
            v = r() * 1.65 - 0.65,
            side = Math.sqrt(1 - v * v),
            nx = Math.cos(a) * side,
            nz = Math.sin(a) * side;
          leaves.push({
            p: [cx + size * nx, cy + ry * v, cz + size * nz],
            size: size * (0.3 + r() * 0.19),
            style,
            normal: [nx, v, nz],
          });
        }
      }
    }
    shadows.push({ x, z, r: w * 0.92, h, canopy: true });
  }
  return { trees: blocks.values(), cameraTrees, leaves };
}

// Each stamp goes into the same wind-deformed grass buffer. Roots stay on y=0.
export function plantPatch(
  g: PaintMesh,
  id: HerbId,
  x: number,
  z: number,
  r: () => number,
  shoots: number,
) {
  const s = herbs[id];
  for (let j = 0; j < shoots; j++) {
    const a = j * 2.4 + r(),
      dx = Math.cos(a),
      dz = Math.sin(a);
    const xx = x + (r() - 0.5) * 5,
      zz = z + (r() - 0.5) * 4,
      h = s.height * (0.7 + 0.45 * r());
    const root: Point = [xx, 0, zz],
      tip: Point = [xx + dx, h, zz + dz];
    g.tri(
      [xx - 0.34 * dz, 0, zz + 0.34 * dx],
      [xx + 0.34 * dz, 0, zz - 0.34 * dx],
      tip,
      s.leaf,
    );
    if (id === "sedge") continue;
    if (id === "fern") {
      for (let k = 1; k < 5; k++) {
        const u = k / 5,
          w = 1.7 * (1 - u) + 0.24,
          cx = xx + dx * u,
          cz = zz + dz * u;
        for (const side of [-1, 1])
          g.tri(
            [cx, h * u, cz],
            [
              cx + side * dz * w + dx * 0.35,
              h * u + 0.5,
              cz - side * dx * w + dz * 0.35,
            ],
            [cx + dx * 0.2, h * u + 0.65, cz + dz * 0.2],
            k % 2 ? s.tip : s.leaf,
          );
      }
    } else if (id === "reed") {
      g.beam(
        [tip[0], h * 0.78, tip[2]],
        [tip[0] + dx * 0.18, h + 0.36, tip[2] + dz * 0.18],
        0.3,
        0.23,
        s.tip,
        4,
      );
    } else if (id === "bells") {
      for (let k = 0; k < 3; k++) {
        const y = h - k * 0.7,
          b = k % 2 ? -0.44 : 0.44;
        g.tri(
          [tip[0], y + 0.14, tip[2]],
          [tip[0] + b - 0.33, y - 0.6, tip[2] + 0.29],
          [tip[0] + b + 0.33, y - 0.63, tip[2] - 0.22],
          s.tip,
        );
      }
    } else {
      for (let k = 0; k < 5; k++) {
        const b = k * Math.PI * 0.4,
          nx = Math.cos(b),
          nz = Math.sin(b);
        g.tri(
          tip,
          [
            tip[0] + nx * 0.88 - nz * 0.38,
            h + 0.27,
            tip[2] + nz * 0.88 + nx * 0.38,
          ],
          [
            tip[0] + nx * 0.88 + nz * 0.38,
            h + 0.27,
            tip[2] + nz * 0.88 - nx * 0.38,
          ],
          s.tip,
        );
      }
      g.tri(
        [tip[0] - 0.29, h + 0.22, tip[2]],
        [tip[0] + 0.29, h + 0.22, tip[2]],
        [tip[0], h + 0.33, tip[2] + 0.37],
        "#eeb74d",
      );
    }
  }
}
