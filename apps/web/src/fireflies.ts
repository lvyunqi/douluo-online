import type { GaussianSplat } from "@game-engine/render-gaussian";
import { random } from "./painted-mesh";

// Anchor swarms to the grass and stream. The fallback uses the same habitats.
const habitats = [
  [
    [291, 219],
    [322, 200],
    [308, 176],
    [344, 224],
    [393, 178],
    [447, 222],
  ],
  [
    [277, 179],
    [315, 225],
    [353, 175],
    [391, 229],
    [424, 155],
    [462, 235],
  ],
];
export function fireflySwarm(map: number): GaussianSplat[] {
  const randomUnit = random(881 + map);
  const colors = ["#fff19a", "#dcff98", "#abf5af"];
  return Array.from({ length: map ? 48 : 36 }, (_, i) => {
    const [x, z] = habitats[map][i % habitats[map].length];
    const radius = 0.43 + 0.28 * randomUnit();
    return {
      p: [
        x + (randomUnit() - 0.5) * 23,
        2 + randomUnit() * 6,
        z + (randomUnit() - 0.5) * 15,
      ],
      s: [radius, radius, radius],
      c: colors[i % colors.length],
      a: 1,
      motion: {
        phase: randomUnit() * 2 * Math.PI,
        frequency: 0.45 + 0.65 * randomUnit(),
        amplitude: 1.1 + 1.6 * randomUnit(),
        pulse: 0.68,
      },
    };
  });
}
