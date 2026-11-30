import { lerp, smoothstep } from "../../reference/majo-world/core/util.js";

export const haotianCascade = {
  x: -7462, z: -14284,
  // [distance to lip, surface elevation, half width], in metres.
  creek: [[-58, 850.3, 0], [-46, 846.2, 1.9], [-34, 843.7, 2.2],
    [-18, 843, 2.4], [-4, 842.1, 2.6], [0.6, 841.8, 2.6]],
  pool: { offset: 7, level: 826.6, radius: 8.3 },
};

export const cascadeArrival = {
  x: haotianCascade.x + 16,
  z: haotianCascade.z + 12,
  yaw: 0.94,
  distance: 14.8,
  pitch: 0.1,
};

const { x: lipX, z: lipZ, creek, pool } = haotianCascade;
const [crest, lip, halfWidth] = creek.at(-1);
export const poolXScale = 1.12;
export const poolZScale = 0.91;

export function poolEdgeScale(x, z) {
  // Third harmonics make a stable, scalloped shoreline.
  return 1 + 0.09 * x * (4 * x * x - 3) + 0.06 * z * (3 - 4 * z * z);
}

function poolDistance(u, v) {
  const x = (u - pool.offset) / poolXScale, z = v / poolZScale;
  const r = Math.hypot(x, z);
  return r ? r / poolEdgeScale(x / r, z / r) : 0;
}

export function cascadeGround(x, z, height) {
  const u = x - lipX, v = Math.abs(z - lipZ);
  if (u < creek[0][0] - 4 || u > 25 || v > 24) return height;
  if (u < 4) {
    let i = 1;
    while (i < creek.length - 1 && u > creek[i][0]) i++;
    const [a, y0, w0] = creek[i - 1];
    const [b, y1, w1] = creek[i];
    const t = Math.min(1, Math.max(0, (u - a) / (b - a)));
    const width = lerp(w0, w1, t);
    const bank = smoothstep(width + 8.5, width + 1.1, v) * smoothstep(-62, -56, u);
    const drop = smoothstep(0.04, crest + 1.4, u);
    const bed = lerp(lerp(y0, y1, t) - 0.56, pool.level - 0.82, drop);
    const belowLip = smoothstep(crest, crest + 0.8, u);
    height = lerp(height, bed, bank * (1 - belowLip));
  }
  // Ridge shoulders rise to the runnel and continue across both banks of the cleft.
  const wall = smoothstep(-16, -4, u) * smoothstep(crest + 2.8, crest, u);
  const shoulder = smoothstep(halfWidth + 0.6, 5.5, v) * smoothstep(22, 11, v);
  height = lerp(height, Math.max(height, lip + 1.8), wall * shoulder);
  if (u > 0.05) {
    const d = poolDistance(u, z - lipZ);
    const bowl = smoothstep(pool.radius + 5, pool.radius + 0.7, d);
    const level = pool.level - 0.98 * smoothstep(pool.radius + 1, 1.8, d) - 0.21;
    height = lerp(height, Math.min(height, level), bowl * smoothstep(0.05, 1.4, u));
  }
  return height;
}

export function cascadeDistance(x, z, cap = Infinity) {
  const u = x - lipX, v = z - lipZ;
  if (u < -100 || u > 56 || Math.abs(v) > 44) return cap;
  const runnel = Math.hypot(v, u - Math.min(crest, Math.max(creek[0][0], u))) - halfWidth;
  const plunge = poolDistance(u, v) - pool.radius;
  return Math.min(cap, Math.max(0, Math.min(runnel, plunge) * 3 + 3));
}
