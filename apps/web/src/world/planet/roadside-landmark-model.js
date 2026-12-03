import { Group } from "three";
import { bakeStatic, box, cyl, ico } from "../../reference/majo-world/core/geo.js";
import { flat, glow, toon } from "../../reference/majo-world/core/mats.js";

export const roadsideKinds = {
  shelter: "林道歇脚亭", marker: "商道界碑", lookout: "山道望楼", cairn: "雪原引路石",
};

function trussRoof(group, y, width, depth, rise, roof, wood) {
  const angle = Math.atan2(rise, depth);
  const length = Math.hypot(rise, depth);
  for (const sign of [-1, 1]) {
    const panel = box(width * 2, 0.16, length + 0.13, roof, 0, y + rise / 2, sign * depth / 2);
    panel.rotation.x = sign * angle;
    group.add(panel);
    for (const x of [-width + 0.19, 0, width - 0.19]) {
      const beam = box(0.11, 0.16, length, wood, x, y + rise / 2 - 0.12, sign * depth / 2);
      beam.rotation.x = sign * angle;
      group.add(beam);
    }
  }
  group.add(box(2 * width + 0.16, 0.18, 0.22, wood, 0, y + rise + 0.06, 0));
}

function lantern(group, x, y, z, metal, paper) {
  group.add(cyl(0.16, 0.24, 0.08, metal, x, y + 0.2, z, 6));
  group.add(cyl(0.16, 0.16, 0.32, paper, x, y, z, 6));
  group.add(cyl(0.17, 0.13, 0.065, metal, x, y - 0.19, z, 6));
}

/** Local +Z faces the road. The kit has no textures or per-frame lights. */
export function buildRoadsideLandmark(kind) {
  const group = new Group();
  group.name = `roadside-${kind}`;
  const wood = toon(0x76553b, { surface: "wood" });
  const dark = toon(0x4d3830, { surface: "wood" });
  const stone = flat(0x8a8878, { surface: "stone" });
  const trim = flat(0xb4ab90, { surface: "stone" });
  const snow = flat(0xeaf4ff, { surface: "rock" });
  const gold = toon(0xc7ab68, { surface: "metal" });
  const roof = flat(kind === "shelter" ? 0x3c655d : 0x495e75, { surface: "tile" });
  const paper = glow(0xffb75f, 1.15);

  if (kind === "shelter") {
    group.add(box(6.4, 0.87, 4.1, stone, 0, -0.34, 0));
    for (const x of [-2.7, 2.7]) for (const z of [-1.55, 1.55]) {
      group.add(box(0.44, 0.43, 0.44, trim, x, 0.18, z));
      group.add(box(0.23, 3.25, 0.23, wood, x, 1.86, z));
    }
    for (const z of [-1.55, 1.55]) group.add(box(6.0, 0.23, 0.23, dark, 0, 3.34, z));
    for (const x of [-2.7, 2.7]) group.add(box(0.23, 0.23, 3.45, dark, x, 3.34, 0));
    const sign = box(1.35, 0.36, 0.10, dark, 0, 2.98, 1.59);
    const tablet = box(1.23, 0.24, 0.04, gold, 0, 2.98, 1.66);
    group.add(sign, tablet);
    trussRoof(group, 3.55, 3.36, 2.25, 1.0, roof, dark);
    lantern(group, -2.13, 2.92, 1.55, dark, paper);
    lantern(group, 2.13, 2.92, 1.55, dark, paper);
    for (const x of [-1.73, 1.73]) group.add(box(0.17, 0.45, 0.48, stone, x, 0.3, -1.18));
    group.add(box(4.2, 0.13, 0.52, wood, 0, 0.59, -1.18));
    group.add(box(4.1, 0.12, 0.14, wood, 0, 0.88, -1.43));
  } else if (kind === "marker") {
    group.add(box(1.68, 0.52, 1.23, stone, 0, -0.14, 0));
    group.add(box(1.3, 0.20, 0.93, trim, 0, 0.17, 0));
    group.add(box(0.76, 2.22, 0.52, stone, 0, 1.17, 0));
    group.add(box(0.91, 0.14, 0.62, trim, 0, 2.34, 0));
    group.add(box(0.40, 1.42, 0.04, dark, 0, 1.24, 0.278));
    for (const y of [0.82, 1.07, 1.3, 1.57]) {
      const emblem = box(0.13, 0.13, 0.035, gold, 0, y, 0.30);
      emblem.rotation.z = Math.PI / 4;
      group.add(emblem);
    }
    trussRoof(group, 2.42, 0.68, 0.44, 0.27, roof, dark);
    for (const x of [-1.9, 1.9]) {
      group.add(cyl(0.13, 0.22, 0.85, stone, x, 0.35, 0, 7));
      group.add(cyl(0.25, 0.22, 0.13, trim, x, 0.81, 0, 7));
    }
  } else if (kind === "lookout") {
    for (const x of [-1.68, 1.68]) for (const z of [-1.35, 1.35]) {
      group.add(box(0.64, 0.9, 0.64, stone, x, -0.17, z));
      group.add(box(0.29, 8.15, 0.29, wood, x, 4.33, z));
    }
    for (const z of [-1.35, 1.35]) {
      group.add(box(3.7, 0.25, 0.22, dark, 0, 2.2, z));
      group.add(box(3.7, 0.24, 0.18, wood, 0, 6.62, z));
      for (const sign of [-1, 1]) {
        const brace = box(0.17, 5.34, 0.18, wood, 0, 4.38, z);
        brace.rotation.z = sign * 0.68;
        group.add(brace);
      }
    }
    group.add(box(4.11, 0.30, 3.55, dark, 0, 6.15, 0));
    group.add(box(0.24, 0.78, 3.35, wood, -1.92, 6.61, 0));
    group.add(box(0.24, 0.78, 3.35, wood, 1.92, 6.61, 0));
    for (const x of [-0.54, 0.54]) group.add(box(0.12, 6.1, 0.15, dark, x, 3.11, -1.71));
    for (let i = 1; i <= 14; i++) group.add(box(1.16, 0.10, 0.17, wood, 0, i * 0.42, -1.71));
    trussRoof(group, 8.38, 2.4, 2.02, 1.3, roof, dark);
    lantern(group, 0, 7.79, 1.38, dark, paper);
  } else if (kind === "cairn") {
    for (const [x, z, scale] of [[0, 0, 1], [-1.8, -0.25, 0.58], [1.65, -0.45, 0.73]]) {
      for (const [r, y] of [[0.99, 0.17], [0.72, 0.54], [0.49, 0.87], [0.31, 1.15]]) {
        const rock = ico(r, stone, x + y * 0.10, y * scale, z);
        rock.scale.set(scale, scale * 0.43, scale * 0.82);
        rock.rotation.y = y * Math.PI;
        group.add(rock);
        const crown = ico(r * 0.93, snow, rock.position.x, (y + r * 0.21) * scale, z);
        crown.scale.set(scale, scale * 0.21, scale * 0.82);
        crown.rotation.y = rock.rotation.y;
        group.add(crown);
      }
    }
    group.add(box(0.18, 2.84, 0.18, dark, 0, 1.43, -0.7));
    group.add(box(1.15, 0.21, 0.10, wood, 0.33, 2.32, -0.69));
    lantern(group, 0.83, 2.02, -0.69, dark, paper);
  }
  return bakeStatic(group, { castShadow: false });
}
