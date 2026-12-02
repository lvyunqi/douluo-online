import { lerp, smoothstep } from "../../reference/majo-world/core/util.js";

export const seaGodPavilion = [
  { key: "council", name: "海神阁 · 议事大殿", x: 47, z: 0, w: 41, d: 28, yaw: Math.PI / 2, floor: 10.7, wall: 9.6, roof: 9.0, door: 6.8 },
  { key: "north", name: "海神阁 · 北侧居所", x: -19, z: -42, w: 32, d: 15, yaw: 0, floor: 10.7, wall: 4.8, roof: 4.1, door: 2.15 },
  { key: "south", name: "海神阁 · 南侧居所", x: -19, z: 42, w: 32, d: 15, yaw: Math.PI, floor: 10.7, wall: 4.8, roof: 4.1, door: 2.15 },
];

export function pavilionPoint(building, x, z) {
  const c = Math.cos(building.yaw), s = Math.sin(building.yaw);
  return [building.x + c * x + s * z, building.z - s * x + c * z];
}

export function pavilionContains(x, z, padding = 0) {
  if (Math.abs(x) > 62 + padding || Math.abs(z) > 50 + padding) return false;
  return seaGodPavilion.some(({ x: cx, z: cz, yaw, w, d }) => {
    const dx = x - cx, dz = z - cz, c = Math.cos(yaw), s = Math.sin(yaw);
    return Math.abs(dx * c - dz * s) <= w / 2 + padding &&
      Math.abs(dx * s + dz * c) <= d / 2 + padding;
  });
}

// Terraces carry the same height as the floors and leave a gradual walk-up around each building.
export function pavilionTerrace(x, z, height) {
  if (Math.abs(x) > 78 || Math.abs(z) > 64) return height;
  let weight = 0;
  for (const room of seaGodPavilion) {
    const dx = x - room.x, dz = z - room.z, c = Math.cos(room.yaw), s = Math.sin(room.yaw);
    const u = Math.abs(dx * c - dz * s), v = Math.abs(dx * s + dz * c);
    const edge = Math.max(u - room.w / 2 - 2, v - room.d / 2 - 5);
    weight = Math.max(weight, 1 - smoothstep(0, 11, edge));
  }
  return lerp(height, seaGodPavilion[0].floor - 0.12, weight);
}

export function pavilionWallSpans(building) {
  const { key, w, d, door, wall } = building;
  const thickness = 0.46, halfW = w / 2, halfD = d / 2;
  const spans = [];
  function front(z, openings) {
    let left = -halfW;
    for (const x of openings) {
      spans.push([(left + x - door / 2) / 2, z, x - door / 2 - left, thickness]);
      left = x + door / 2;
    }
    spans.push([(left + halfW) / 2, z, halfW - left, thickness]);
  }
  spans.push([-halfW, 0, thickness, d], [halfW, 0, thickness, d]);
  if (key === "council") {
    front(halfD, [0]);
    front(-halfD, [0]);
  } else {
    front(halfD, [-w / 3, 0, w / 3]);
    front(-halfD, []);
    for (const x of [-w / 6, w / 6]) spans.push([x, 0, thickness, d]);
  }
  return spans.map(([x, z, w, d]) => ({ x, z, w, d, height: wall }));
}

export function pavilionWalls(island) {
  return seaGodPavilion.flatMap(building => pavilionWallSpans(building).map(span => {
    const [x, z] = pavilionPoint(building, span.x, span.z);
    return { x: x + island.x, z: z + island.z, halfX: span.w / 2, halfZ: span.d / 2,
      yaw: building.yaw, height: span.height + 0.58, base: building.floor - 0.42 };
  }));
}
