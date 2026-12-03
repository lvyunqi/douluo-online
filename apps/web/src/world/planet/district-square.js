import { Group } from "three";
import { box, cyl, ico, torus } from "../../reference/majo-world/core/geo.js";
import { flat, glow, toon } from "../../reference/majo-world/core/mats.js";

export const districtSquareNames = {
  tiandou: "天斗城 · 双层石泉",
  lingdou: "灵斗城 · 荷池",
  xingluo: "星罗城 · 纹章台",
  mingdu: "明都 · 魂导仪",
};

export function buildDistrictSquare(id, mobile = false) {
  const group = new Group();
  const stone = flat(0x9e9b93, { surface: "stone" });
  const ivory = toon(0xe1d6bd, { surface: "stone" });
  const blueStone = flat(0x657886, { surface: "stone" });
  const brass = toon(0xb48640, { surface: "metal" });
  const red = toon(0x9a4336, { surface: "paint" });
  const water = toon(0x70b3b0, { surface: "none", look: { spec: 0.38, specPower: 45 } });
  const segments = mobile ? 8 : 12;

  if (id === "tiandou") {
    const paleWater = toon(0xa9d9df, { surface: "none" });
    group.add(cyl(3.66, 3.81, 0.51, stone, 0, 0.24, 0, segments));
    group.add(cyl(3.78, 3.60, 0.18, ivory, 0, 0.55, 0, segments));
    group.add(cyl(3.51, 3.51, 0.035, water, 0, 0.65, 0, segments));
    group.add(cyl(0.36, 0.73, 1.51, ivory, 0, 1.33, 0, 8));
    group.add(cyl(1.58, 0.62, 0.38, stone, 0, 2.05, 0, segments));
    group.add(cyl(1.60, 1.56, 0.11, ivory, 0, 2.29, 0, segments));
    group.add(cyl(1.45, 1.45, 0.023, water, 0, 2.354, 0, segments));
    group.add(cyl(0.14, 0.40, 0.89, ivory, 0, 2.75, 0, 8));
    group.add(cyl(0.08, 0.27, 0.21, brass, 0, 3.29, 0, 8));
    for (let i = 0; i < 6; i++) {
      const a = Math.PI * i / 3, x = Math.cos(a), z = Math.sin(a);
      group.add(cyl(0.14, 0.23, 0.38, red, 3 * x, 0.78, 3 * z, 6));
      group.add(cyl(0.21, 0.10, 0.14, brass, 3 * x, 1.02, 3 * z, 6));
      group.add(cyl(0.037, 0.053, 1.52, paleWater, 1.51 * x, 1.46, 1.51 * z, 5));
    }
  } else if (id === "lingdou") {
    const leaf = toon(0x538754, { surface: "none" });
    const petal = toon(0xe6a4bb, { surface: "none" });
    group.add(cyl(3.60, 3.81, 0.46, stone, 0, 0.22, 0, segments));
    group.add(cyl(3.63, 3.64, 0.16, ivory, 0, 0.48, 0, segments));
    group.add(cyl(3.36, 3.36, 0.025, water, 0, 0.565, 0, segments));
    for (let i = 0; i < (mobile ? 9 : 16); i++) {
      const angle = i * 2.39996;
      const radius = 0.65 + 2.47 * Math.sqrt(i / 16);
      const x = Math.cos(angle) * radius, z = Math.sin(angle) * radius;
      group.add(cyl(0.29, 0.24, 0.035, leaf, x, 0.594, z, 6));
      if (i % 3 !== 1) continue;
      const stem = cyl(0.032, 0.04, 0.36, leaf, x, 0.75, z, 5);
      group.add(stem);
      for (let j = 0; j < 5; j++) {
        const a = j * Math.PI * 0.4;
        const lobe = ico(0.145, petal, x + Math.cos(a) * 0.114, 0.989, z + Math.sin(a) * 0.114);
        lobe.scale.set(1.15, 0.72, 1.15);
        group.add(lobe);
      }
    }
    for (const x of [-1.16, 1.16]) {
      group.add(cyl(0.30, 0.42, 0.32, blueStone, x, 0.71, 0.26, 8), cyl(0.19, 0.26, 0.85, ivory, x, 1.26, 0.26, 8));
      group.add(cyl(0.48, 0.30, 0.21, blueStone, x, 1.78, 0.26, 8), cyl(0.03, 0.49, 0.34, blueStone, x, 2.04, 0.26, 8));
    }
  } else if (id === "xingluo") {
    const bronze = toon(0x69543c, { surface: "metal" });
    group.add(cyl(3.16, 3.57, 0.25, blueStone, 0, 0.11, 0, 8));
    group.add(cyl(2.74, 3.20, 0.27, ivory, 0, 0.36, 0, 8));
    group.add(box(2.72, 0.22, 1.73, stone, 0, 0.60, 0));
    group.add(box(2.42, 2.21, 0.60, blueStone, 0, 1.76, 0));
    group.add(box(2.82, 0.21, 0.84, ivory, 0, 2.94, 0));
    group.add(box(1.90, 0.16, 0.70, ivory, 0, 3.12, 0));
    for (const side of [-1, 1]) {
      group.add(box(1.61, 1.38, 0.08, bronze, 0, 1.78, side * 0.325));
      for (const x of [-0.44, 0, 0.44]) {
        const stripe = box(0.17, x === 0 ? 0.95 : 0.78, 0.06, brass, x, 1.78, side * 0.38);
        stripe.rotation.z = x * 0.71;
        group.add(stripe);
      }
      group.add(cyl(0.13, 0.22, 1.39, stone, side * 2.30, 1.15, 0, 8));
      group.add(cyl(0.32, 0.17, 0.23, brass, side * 2.30, 1.92, 0, 8));
    }
  } else if (id === "mingdu") {
    const crystal = glow(0x86dad7, 1.05);
    group.add(cyl(3.49, 3.66, 0.25, blueStone, 0, 0.12, 0, 8));
    group.add(cyl(2.76, 2.98, 0.37, ivory, 0, 0.42, 0, 8));
    group.add(cyl(0.54, 1.12, 0.84, blueStone, 0, 0.95, 0, 8));
    group.add(torus(1.13, 0.091, brass, 0, 2.20, 0, mobile ? 4 : 6, mobile ? 16 : 28));
    const inner = torus(0.94, 0.07, blueStone, 0, 2.20, 0, mobile ? 4 : 6, mobile ? 16 : 28);
    inner.rotation.y = Math.PI / 3;
    group.add(inner);
    const gem = ico(0.42, crystal, 0, 2.20, 0);
    gem.scale.y = 1.66;
    group.add(gem);
    for (let i = 0; i < 8; i++) {
      const a = Math.PI * i / 4, x = Math.cos(a) * 2.1, z = Math.sin(a) * 2.1;
      group.add(cyl(0.17, 0.22, 0.29, brass, x, 0.73, z, 6), cyl(0.11, 0.14, 0.15, crystal, x, 0.95, z, 6));
    }
  }
  return group;
}
