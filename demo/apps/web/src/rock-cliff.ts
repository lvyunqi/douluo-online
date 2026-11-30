import type { PaintMesh, Point } from "./painted-mesh";

type Anchor = readonly [number, number, number];
const profile = [
  [-1, 0], [-0.94, 0.15], [-0.82, 0.32], [-0.91, 0.37],
  [-0.7, 0.56], [-0.77, 0.62], [-0.63, 0.86],
  [-0.52, 1.04], [-0.25, 1.001], [0.22, 1.001], [0.48, 1.07],
  [0.65, 0.88], [0.69, 0.66], [0.82, 0.60], [0.77, 0.55],
  [0.91, 0.38], [0.88, 0.29], [1, 0.14], [1, 0],
] as const;
const strata = ["#485e60", "#586e6b", "#687d76", "#92a087", "#697e69"];
const stratum = (y: number) =>
  strata[Math.min(strata.length - 1, Math.floor(y * 4.1))];

/** Build one continuous ridge from [x, z, halfWidth] stations ordered along its spine. */
export function rockEscarpment(
  g: PaintMesh,
  anchors: readonly Anchor[],
  height: number,
  lipZ: number,
  random: () => number,
) {
  const [first] = anchors;
  if (!first) return;
  let previous: Point[] | undefined;
  const add = (
    x: number,
    z: number,
    width: number,
    rise: number,
    mouth = false,
  ) => {
    const rock: Point[] = profile.map(([u, v]) => {
      const px = x + u * width * (0.95 + random() * 0.1);
      let y = rise * v * (mouth ? 1 : 0.92 + random() * 0.19);
      if (z > lipZ - 22 && u >= -0.25 && u <= 0.22)
        y = Math.min(y, height - 0.4);
      return [
        px,
        v === 0 ? -0.8 : y,
        z + (random() - 0.5) * (mouth ? 1.4 : 4) + (mouth ? 5 * (1 - v) : 0),
      ];
    });
    if (previous)
      for (let i = 0; i + 1 < rock.length; i++) {
        const [, v] = profile[i];
        g.quad(
          previous[i], previous[i + 1], rock[i + 1], rock[i],
          stratum(v), 0.88 + random() * 0.27,
        );
      }
    else {
      // The near wall is terraced as well. Its top row leaves a notch at the feed.
      const center: Point = [x, 0.44 * rise, z + 3.5];
      for (let i = 0; i + 1 < rock.length; i++)
        g.tri(
          center, rock[i + 1], rock[i],
          stratum(profile[i][1]), 0.82 + random() * 0.25,
        );
      g.tri(center, rock[0], rock[rock.length - 1], strata[0]);
    }
    previous = rock;
  };
  add(first[0], lipZ, first[2], height, true);
  for (let i = 1; i < anchors.length; i++) {
    const [x0, z0, width0] = anchors[i - 1],
      [x1, z1, width1] = anchors[i];
    const startZ = i === 1 ? lipZ : z0;
    const samples = Math.ceil(Math.hypot(x1 - x0, z1 - startZ) / 15);
    for (let j = 1; j <= samples; j++) {
      const t = j / samples,
        p = (i - 1 + t) / (anchors.length - 1);
      const fade = Math.min(1, (1 - p) * 5),
        rise = height * (1 + 1.8 * p + 0.2 * Math.sin(p * 14)) * fade;
      add(
        x0 + (x1 - x0) * t,
        startZ + (z1 - startZ) * t,
        width0 + (width1 - width0) * t,
        rise,
      );
    }
  }
}
