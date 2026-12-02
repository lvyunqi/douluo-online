export function soulGlow(toolkit, { center, radii, count, rotation, pattern, color }) {
  const cores = toolkit.ellipsoid({
    center, radii: radii.map((radius) => radius * 1.025), count, rotation,
    color: (x, y, z, index) => pattern(x, y, z, index) ? color : null,
    alpha: 0.98, softness: 0.78,
  });
  for (const point of cores) point.c = color;
  const halos = cores.map((point) => ({
    ...point, p: [...point.p], s: point.s.map((sigma) => sigma * 2.4),
    c: color, a: 0.14,
  }));
  return [...halos, ...cores];
}
