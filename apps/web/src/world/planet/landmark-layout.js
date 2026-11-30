import { destinations } from "./ground-chart.js";
import { harbor, harborRails } from "./harbor-layout.js";

const hall = (x, z, w, d, yaw = Math.PI / 2) => ({ x, z, w, d, yaw, variant: 3 });
const house = (x, z, w, d, yaw, variant = 0) => ({ x, z, w, d, yaw, variant });
const lamp = (x, z) => ({ type: "lamp", x, z, yaw: 0, w: 0.62, d: 0, height: 5.15 });
const wall = (x, z, w, yaw) => ({ type: "wall", x, z, yaw, w, d: 1.6, height: 3.9 });
const planter = (x, z) => ({ type: "planter", x, z, yaw: 0, w: 2.3, d: 0.9, height: 1.14 });

const plans = [
  {
    id: "dragon", roof: 0x52646c, plaster: 0xd3c1a3, hall: 0x933a32, square: -12,
    houses: [
      hall(-30, 0, 17, 11),
      house(-13, -11, 8, 7, 0, 1), house(-13, 11, 8, 7, Math.PI, 1),
      house(12, -14, 7, 6, 0), house(12, 14, 7, 6, Math.PI),
    ],
    props: [lamp(-8, -5), lamp(-8, 5), wall(-7, 12.5, 8, Math.PI / 2), wall(-7, -12.5, 8, Math.PI / 2)],
  },
  {
    id: "haotian", roof: 0x596573, plaster: 0xbab9b3, hall: 0x3d4856, square: -18,
    houses: [
      hall(-35, 0, 16, 13),
      house(-24, -12, 10, 7, 0, 4), house(-24, 12, 10, 7, Math.PI, 4),
      house(-5, -16, 8, 8, 0, 4), house(-5, 16, 8, 8, Math.PI, 4),
    ],
    props: [lamp(-19, -5), lamp(-19, 5), wall(-9, -12, 14, Math.PI / 2), wall(-9, 12, 14, Math.PI / 2)],
  },
  {
    id: "white-tiger", roof: 0x273d56, plaster: 0xf1e0b5, hall: 0x9c5931, square: -15,
    houses: [
      hall(-33, 0, 23, 13),
      hall(-14, -17, 16, 8, 0), hall(-14, 17, 16, 8, Math.PI),
      house(8, -13, 8, 7, 0, 1), house(8, 13, 8, 7, Math.PI, 1),
    ],
    props: [lamp(-7, -5), lamp(-7, 5), planter(-19, -6), planter(-19, 6), planter(2, -6), planter(2, 6)],
  },
  {
    id: "oak", roof: 0x785846, plaster: 0xd1b995, hall: 0x54415a, square: -11,
    houses: [
      hall(-28, 0, 13, 10),
      house(-11, -15, 10, 8, 0, 4), house(-11, 15, 10, 8, Math.PI, 4),
      house(10, -11, 8, 8, 0, 4), house(10, 14, 7, 6, Math.PI),
    ],
    props: [lamp(1, -5), lamp(1, 5), wall(-9, 22, 16, 0), wall(-9, -22, 16, 0)],
  },
  {
    id: "dongyang", roof: 0x3b6870, plaster: 0xffdfb4, hall: 0xa94d3a, square: -15,
    houses: [
      hall(-32, 0, 14, 9),
      house(-17, -15, 12, 8, 0, 4), house(-17, 15, 12, 8, Math.PI, 4),
      house(1, -12, 8, 6, 0, 1), house(7, 12, 8, 7, Math.PI),
    ],
    props: [lamp(-9, -5), lamp(-9, 5), lamp(13, -6), planter(13, 6),
      { type: "stall", x: -14, z: -7.5, w: 3.3, d: 2.1, yaw: 0, height: 2.9 },
      { type: "stall", x: 156, z: harbor.z + 7, w: 3.3, d: 2.1, yaw: Math.PI, height: 2.9, base: harbor.quay.top },
      lamp(152, harbor.z - 4), lamp(162, harbor.z + 4), ...harborRails],
  },
  {
    id: "far-north", roof: 0x70899b, plaster: 0xe1ceb8, hall: 0x684b44, paving: false,
    houses: [house(-12, -19, 7, 6, 0, 1), house(-22, -26, 5, 5, 0, 4)],
    props: [lamp(-8, -10), wall(-14, -30, 15, 0)],
  },
];

export const landmarks = plans.map((plan) => ({ ...destinations.get(plan.id), ...plan }));
