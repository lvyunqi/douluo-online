import { PaintMesh, random, type Point } from "./painted-mesh";
import { herbs, treeSites, treeSpecies, treeSize, type HerbId } from "./botany";
import type { Crown } from "./leaf-brushes";
import { TreeCamera } from "./tree-camera";
import { rootedTrunk } from "./tree-roots";

export function groveArt(map: number, sites = treeSites[map]) {
  const blocks = new Map<string, PaintMesh>(),
    cameraTrees = new TreeCamera(),
    crowns: Crown[] = [];
  for (const [x, z, floor, id, growth] of sites) {
    const key = Math.floor(x / 112) + "," + Math.floor(z / 112);
    let g = blocks.get(key);
    if (!g) {
      g = new PaintMesh(true);
      blocks.set(key, g);
    }
    const r = random(x * 512 + z + map * 3517),
      s = treeSpecies[id],
      { height: h, radius: t, crown: w } = treeSize(floor, growth, s);
    const az = r() * Math.PI * 2,
      dx = Math.cos(az) * h * s.lean,
      dz = Math.sin(az) * h * s.lean;
    const fork: Point = [x + dx, h * 0.43, z + dz];
    const top: Point = [x + dx * 1.35, h, z + dz * 1.35];
    rootedTrunk(g, x, z, t, fork, top, az, growth >= 145 ? 7 : 4, s, r);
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
    cameraTrees.add(x, 0, z, t * 2.66, t * 0.7);
    const broad = s.form === "round";
    const bottom = broad ? 0.43 : 0.235;
    const halfHeight = h * (1 - bottom) * 0.5;
    crowns.push({
      x: top[0],
      y: h - halfHeight,
      z: top[2],
      width: w * (broad ? 1.18 : 1),
      halfHeight,
      yaw: az,
      id,
    });
    if (broad) {
      const branches = id === "birch" ? 5 : 7;
      for (let k = 0; k < branches; k++) {
        const a = az + 2.4 * k,
          length = w * (0.46 + 0.23 * r());
        const end: Point = [
          top[0] + Math.cos(a) * length,
          h * (0.63 + 0.17 * r()),
          top[2] + Math.sin(a) * length,
        ];
        const elbow: Point = [
          fork[0] + (end[0] - fork[0]) * 0.52,
          end[1] - 0.14 * h,
          fork[2] + (end[2] - fork[2]) * 0.52,
        ];
        g.beam(fork, elbow, t * 0.49, t * 0.24, s.bark, 5);
        g.beam(elbow, end, t * 0.25, t * 0.06, s.wood, 5);
      }
    }
  }
  return { trees: blocks.values(), cameraTrees, crowns };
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
