import { PaintMesh, type Point } from "./painted-mesh";
import { rootShoulder, type TreeSpecies } from "./botany";
import { gaussianWeight } from "@game-engine/render-gaussian";

// All rings use the same angular samples. The first is below the terrain and
// the last converges to one tip. No intersecting cylinders or coplanar decals.
export function rootedTrunk(
  mesh: PaintMesh,
  x: number,
  z: number,
  radius: number,
  fork: Point,
  top: Point,
  angle: number,
  ridges: number,
  species: TreeSpecies,
  random: () => number,
) {
  const lobes = Array.from({ length: ridges }, (_, i) => {
    const a = angle + ((i + (random() - 0.5) * 0.24) * 2 * Math.PI) / ridges;
    return { a, c: Math.cos(a), s: Math.sin(a), reach: 0.8 + random() * 0.7 };
  });
  type Sample = { p: Point; moss: number };
  const rings: Sample[][] = Array.from({ length: 5 }, () => []);
  for (const lobe of lobes) {
    for (const offset of [-0.32, 0, 0.32]) {
      const a = lobe.a + (offset * 2 * Math.PI) / ridges;
      const c = Math.cos(a),
        s = Math.sin(a);
      const crest = offset === 0 ? lobe.reach : offset < 0 ? 0.18 : 0.09;
      // Each section goes from the buried tip to the flare, shoulder and fork.
      const section = [
        [1.16 + crest, -0.32],
        [1.08 + crest * 0.6, radius * (0.15 + 0.14 * crest)],
        [
          1 + ((rootShoulder - 1) * crest) / 1.5,
          radius * (0.53 + 0.38 * crest),
        ],
        [0.91, radius * 2.05],
        [0.72, fork[1]],
      ];
      for (let i = 0; i < section.length; i++) {
        const [span, y] = section[i];
        const u = Math.max(y, 0) / fork[1];
        const px = c * span,
          pz = s * span;
        let density = 0;
        if (i < 3) {
          for (const mark of lobes) {
            const along = px * mark.c + pz * mark.s;
            const across = pz * mark.c - px * mark.s;
            density +=
              (0.5 + 0.28 * mark.c) *
              gaussianWeight(
                (along - 1.48) / 0.6,
                (across + 0.19) / 0.38,
                (y / radius - 0.3) / 0.54,
              );
          }
        }
        rings[i].push({
          p: [
            x + (fork[0] - x) * u + radius * px,
            y,
            z + (fork[2] - z) * u + radius * pz,
          ],
          moss: Math.min(1, density),
        });
      }
    }
  }
  const count = rings[0].length;
  for (let i = 0; i < count; i++) {
    const j = (i + 1) % count;
    for (let k = 1; k < rings.length; k++) {
      const [lower, upper] = [rings[k - 1], rings[k]];
      const lo = lower[i],
        hi = upper[i],
        next = upper[j],
        foot = lower[j];
      mesh.tri(lo.p, hi.p, next.p, species.bark, 1, [
        lo.moss,
        hi.moss,
        next.moss,
      ]);
      mesh.tri(lo.p, next.p, foot.p, species.bark, 1, [
        lo.moss,
        next.moss,
        foot.moss,
      ]);
    }
    mesh.tri(rings[4][i].p, top, rings[4][j].p, species.wood);
  }
}
