const CELL = 96;
const cell = (coordinate) => Math.floor(coordinate / CELL);
const key = (i, j) => i * 8192 + j;

// A segment is present in every cell where it could affect a capped query.
export function createPolylineField(lines, reach) {
  const bins = new Map();
  for (const { pts } of lines) for (let index = 1; index < pts.length; index++) {
    const [x, z] = pts[index - 1], [bx, bz] = pts[index];
    const dx = bx - x, dz = bz - z;
    const segment = { x, z, dx, dz, length2: dx * dx + dz * dz };
    for (let i = cell(Math.min(x, bx) - reach); i <= cell(Math.max(x, bx) + reach); i++) {
      for (let j = cell(Math.min(z, bz) - reach); j <= cell(Math.max(z, bz) + reach); j++) {
        const id = key(i, j);
        const list = bins.get(id);
        if (list) list.push(segment);
        else bins.set(id, [segment]);
      }
    }
  }
  return (x, z, cap) => {
    const list = bins.get(key(cell(x), cell(z)));
    if (!list) return cap;
    let best = cap * cap;
    for (const segment of list) {
      const { x: ax, z: az, dx, dz, length2 } = segment;
      const t = length2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / length2)) : 0;
      const px = ax + dx * t - x, pz = az + dz * t - z;
      best = Math.min(best, px * px + pz * pz);
    }
    return Math.sqrt(best);
  };
}
