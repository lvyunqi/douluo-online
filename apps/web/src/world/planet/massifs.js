import { noise2, smoothstep } from "../../reference/majo-world/core/util.js";

// A compact elliptical ridge. Outside its support it costs only two axis tests.
export function createMassif({ east, north, length, width, bearing, rise, relief, seed }) {
  const c = Math.cos(bearing), s = Math.sin(bearing);
  const rx = Math.hypot(length * c, width * s);
  const ry = Math.hypot(length * s, width * c);
  return (x, y) => {
    const dx = x - east, dy = y - north;
    if (Math.abs(dx) >= rx || Math.abs(dy) >= ry) return 0;
    const along = (dx * c + dy * s) / length;
    const across = (-dx * s + dy * c) / width;
    const r2 = along * along + across * across;
    if (r2 >= 1) return 0;
    const edge = 1 - r2;
    const folds = 1 - Math.abs(noise2(along * 4 + seed, across * 7));
    const strata = 1 - Math.abs(noise2(along * 11, across * 16 + seed));
    const roughness = relief * (folds * 0.7 + strata * 0.3 - 0.75) * smoothstep(0.012, 0.17, r2);
    return (rise + roughness) * edge * edge;
  };
}

const ranges = [
  { east: 4500, north: 16850, length: 1040, width: 530, bearing: 1.46, rise: 94, relief: 20, seed: 4 },
  { east: 4070, north: 17360, length: 910, width: 420, bearing: 0.96, rise: 336, relief: 104, seed: 19 },
  { east: 3700, north: 16990, length: 760, width: 370, bearing: 1.73, rise: 250, relief: 93, seed: 31 },
  { east: 4870, north: 17770, length: 960, width: 470, bearing: 0.41, rise: 434, relief: 120, seed: 48 },
  { east: 3330, north: 18080, length: 1500, width: 590, bearing: 1.08, rise: 482, relief: 141, seed: 53 },
].map(createMassif);

const northernRidges = [
  { east: 6200, north: 34_040, length: 1430, width: 510, bearing: 0.34, rise: 460, relief: 115, seed: 71 },
  { east: 4550, north: 33_880, length: 1200, width: 620, bearing: -0.69, rise: 540, relief: 141, seed: 87 },
  { east: 7500, north: 34_190, length: 960, width: 390, bearing: 0.74, rise: 290, relief: 113, seed: 99 },
].map(createMassif);

export function massifHeight(east, north) {
  const nearby = north >= 32_500 && north < 35_500 && east > 3100 && east < 8500 ? northernRidges :
    east >= 1900 && east <= 5900 && north >= 15_600 && north <= 19_700 ? ranges : null;
  if (!nearby) return 0;
  let height = 0;
  for (const sample of nearby) height += sample(east, north);
  return height;
}
