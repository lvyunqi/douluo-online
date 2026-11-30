import { destinations } from "./ground-chart.js";

const sizes = [[7, 6], [8, 7.5], [6, 6.5], [13, 10]];
const streets = [
  { id: "tiandou", roof: 0x355164, plaster: 0xe9ddbd, hall: 0x97423c, rows: 6, interval: 11 },
  { id: "lingdou", roof: 0x456754, plaster: 0xe4d5aa, hall: 0x3e6b61, rows: 5, interval: 12 },
  { id: "xingluo", roof: 0x443e54, plaster: 0xeee0c4, hall: 0x963844, rows: 7, interval: 10 },
  { id: "mingdu", roof: 0x475b7b, plaster: 0xe6e0d7, hall: 0x8f662d, rows: 7, interval: 11 },
];

export const districts = streets.map((style) => {
  const place = destinations.get(style.id);
  const houses = [];
  for (const side of [-1, 1]) for (let i = 0; i < style.rows; i++) {
    const variant = (i * 2 + (side + 1) / 2 + place.route) % 3;
    const [w, d] = sizes[variant];
    houses.push({ x: (i - (style.rows - 1) / 2) * style.interval, z: side * (12 + (i % 3)),
      yaw: side > 0 ? Math.PI : 0, w, d, variant });
  }
  const [w, d] = sizes[3];
  houses.push({ x: -48, z: 0, yaw: Math.PI / 2, w, d, variant: 3 });
  return { ...place, ...style, houses };
});

export function districtRoad(x, z) {
  for (const area of districts) {
    const along = Math.abs(x - area.x), across = Math.abs(z - area.z);
    if (along < 60 && across < 12) return across / 2.8;
  }
  return Infinity;
}

export function districtWalls() {
  return districts.flatMap((area) => area.houses.map(({ x, z, w, d, yaw }) => ({
    x: area.x + x, z: area.z + z, halfX: w / 2 + 0.15, halfZ: d / 2 + 0.15, yaw,
  })));
}
