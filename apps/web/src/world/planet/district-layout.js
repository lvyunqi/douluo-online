import { destinations } from "./ground-chart.js";
import { harborRoad } from "./harbor-layout.js";
import { landmarks } from "./landmark-layout.js";
import { shrekWalls } from "./shrek-layout.js";

const sizes = [[7, 6], [8, 7.5], [6, 6.5], [13, 10]];
const streets = [
  { id: "tiandou", roof: 0x355164, plaster: 0xe9ddbd, hall: 0x97423c, rows: 6, interval: 11, stalls: 4, square: -23 },
  { id: "lingdou", roof: 0x456754, plaster: 0xe4d5aa, hall: 0x3e6b61, rows: 5, interval: 12, stalls: 2, square: -17 },
  { id: "xingluo", roof: 0x443e54, plaster: 0xeee0c4, hall: 0x963844, rows: 7, interval: 10, stalls: 2, square: -27 },
  { id: "mingdu", roof: 0x475b7b, plaster: 0xe6e0d7, hall: 0x8f662d, rows: 7, interval: 11, stalls: 3, square: -20 },
];

export const districts = streets.map((style) => {
  const place = destinations.get(style.id);
  const houses = [], props = [];
  for (const side of [-1, 1]) for (let i = 0; i < style.rows; i++) {
    const variant = (i * 2 + (side + 1) / 2 + place.route) % 3;
    const [w, d] = sizes[variant];
    const x = (i - (style.rows - 1) / 2) * style.interval;
    const setback = Math.abs(x - style.square) < 12 ? 7 : 0;
    houses.push({ x, z: side * (12 + (i % 3) + setback),
      yaw: side > 0 ? Math.PI : 0, w, d, variant });
  }
  const [w, d] = sizes[3];
  houses.push({ x: -48, z: 0, yaw: Math.PI / 2, w, d, variant: 3 });
  props.push({ type: "fountain", x: style.square, z: 6.5, yaw: 0, w: 7.76, d: 0, height: 3.78 });
  for (let i = 0; i < style.stalls; i++)
    props.push({ type: "stall", x: style.square + (i - (style.stalls - 1) / 2) * 4.4,
      z: -8, yaw: 0, w: 3.3, d: 2.1, height: 2.9 });
  for (const side of [-1, 1]) {
    for (const x of [-40, 8, 32])
      props.push({ type: "lamp", x, z: side * 5.7, yaw: 0, w: 0.62, d: 0, height: 5.15 });
    props.push({ type: "planter", x: 17, z: side * 5.8, yaw: 0, w: 2.3, d: 0.9, height: 1.14 });
  }
  return { ...place, ...style, houses, props };
});
export const settlements = [...districts, ...landmarks];

export function districtRoad(x, z) {
  for (const area of settlements) {
    if (area.paving === false) continue;
    const dx = x - area.x, across = Math.abs(z - area.z);
    const approach = area.id === "dongyang" ? harborRoad(dx, z - area.z) : Infinity;
    if (approach < 30 && dx >= 68) return approach;
    if (Math.abs(dx) >= 68 || across >= 32) continue;
    const street = Math.max(Math.abs(dx) - 51, across) / 2.8;
    const square = Math.max(Math.abs(dx - area.square) - 8.5, across - 8) / 2.6;
    const alley = Math.max(Math.abs(dx - 4), across - 19) / 1.8;
    return Math.max(0, Math.min(street, square, alley, approach));
  }
  return Infinity;
}

export function districtWalls() {
  const walls = settlements.flatMap((area) => [...area.houses, ...area.props].map(({ x, z, w, d, yaw, variant, height, base }) => ({
    x: area.x + x, z: area.z + z, halfX: w / 2 + 0.15, halfZ: d ? d / 2 + 0.15 : 0, yaw,
    height: height ?? (variant === 3 ? 8.7 : 7.5),
    base,
    eaves: height === undefined ? (variant === 3 ? 1.2 : 0.75) : 0,
  })));
  return walls.concat(shrekWalls());
}
