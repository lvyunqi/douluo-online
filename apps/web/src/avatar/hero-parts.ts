import wardrobe from "../../../../content/avatar-wardrobe.json";
import { heroBindPoint, unit } from "../hero-motion";
import { faceSkin } from "./face";
import { AvatarMesh, avatarHeadFit, fitPoint, type Binding, type Point, type Ring, type SkinFit } from "./mesh";
import { avatarJoints as joints } from "./motion";
import { type AvatarPart, type Tip } from "./render";
import { atlasTile, type AvatarAtlasId } from "./wardrobe-atlas";
import { lowTailRoots } from "./hair-motion";
import { hairSplat, loftHair } from "./hair-splats";
import { buildApricotHair } from "./cel-hair";
import { skirtPoint, skirtSectors } from "./skirt-band";
import { torsoBinding, torsoPanel, torsoSections } from "./torso";

const cx = -1;
const shortsCuff = -9;
const blend = (a: number, b: number, weight: number): Binding => [a, b, weight];
const move = (p: Point, x = 0, y = 0, z = 0): Point => [p[0] + x, p[1] + y, p[2] + z];
const between = (a: Point, b: Point, u: number): Point => [
  a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u,
];
const pigment = {
  skin: faceSkin, warm: "#e6a57a", sole: "#49312c", boots: "#82513b", leather: "#a7704e",
  base: "#626e7f", seam: "#a8a398", shorts: "#505969", hair: "#5a3827", hairLight: "#7c5034",
  hairDark: "#422c26", copper: "#bd6a42", gold: "#eac88b",
};
export const outfitLabels = Object.fromEntries(Object.entries(wardrobe).map(([id, recipe]) => [id, recipe.name]));
export type OutfitId = keyof typeof wardrobe;
export const hairLabels = { pony: "束马尾", short: "短发", ginkgo: "栗色低发髻", braid: "墨棕半束长发",
  twin: "靛蓝双丸子", bob: "云弧短发", ribbon: "缎带双低马尾", apricot: "杏羽翘短发", swallow: "杏羽双翘" };
export type HairId = keyof typeof hairLabels;
export const outfitAtlas: Partial<Record<OutfitId, AvatarAtlasId>> = { ginkgo: "ginkgo", hanfu: "hanfu", academy: "academy" };
export const hairAtlas: Partial<Record<HairId, AvatarAtlasId>> = { ginkgo: "ginkgo", braid: "hanfu", twin: "academy", bob: "academy", ribbon: "ginkgo" };

function ring(at: Point, x: number, z: number, bone: Binding, color: string): Ring {
  return { at, radius: [x, z], bone, color };
}

function neckAndHands(fit?: SkinFit) {
  const mesh = new AvatarMesh(unit, false, undefined, fit);
  mesh.loft([
    ring([cx, 75.5, 0], 5.0, 3.7, joints.chest, pigment.warm),
    ring([cx, 77.5, 0], 4.57, 3.54, blend(joints.chest, joints.neck, 0.5), pigment.warm),
    ring([cx, 79.5, 0], 4.14, 3.38, joints.neck, pigment.warm),
    ring([cx, 82.5, 0.36], 3.97, 3.24, blend(joints.neck, joints.head, 0.32), pigment.skin),
    ring([cx, 86.6, 0.86], 3.75, 3.05, blend(joints.neck, joints.head, 0.75), pigment.skin),
  ]);
  for (const [side, [, elbow, hand]] of joints.arms.entries()) {
    const p = heroBindPoint(hand);
    mesh.loft([
      ring(move(p, 0.35 * (1 - 2 * side), -6, 0.38), 0.65, 1.04, hand, pigment.warm),
      ring(move(p, 0, -4.8, 0.35), 1.09, 1.68, hand, pigment.skin),
      ring(move(p, 0, -1.45, 0.2), 1.49, 2.01, hand, pigment.skin),
      ring(move(p, 0, 1.55), 1.26, 1.67, blend(elbow, hand, 0.7), pigment.skin),
    ], 10);
    mesh.ellipsoid(move(p, 0.68 * (1 - 2 * side), -1.78, 1.39), [0.73, 2.34, 0.85], pigment.skin, hand, 8, 5);
  }
  return { geometry: mesh.finish() };
}

function arms(fit?: SkinFit) {
  const mesh = new AvatarMesh(unit, false, undefined, fit);
  for (const [side, [shoulder, elbow, hand]] of joints.arms.entries()) {
    const s = heroBindPoint(shoulder), e = heroBindPoint(elbow), h = heroBindPoint(hand);
    mesh.loft([
      ring(move(h, 0, -0.48), 1.23, 1.53, blend(elbow, hand, 0.68), pigment.skin),
      ring(between(h, e, 0.18), 1.39, 1.75, blend(elbow, hand, 0.4), pigment.skin),
      ring(between(h, e, 0.62), 1.64, 1.87, joints.extra.forearms[side], pigment.skin),
      ring(between(e, h, 0.14), 1.90, 2.08, blend(elbow, shoulder, 0.10), pigment.skin),
      ring(e, 2.00, 2.18, blend(elbow, shoulder, 0.44), pigment.warm),
      ring(between(e, s, 0.14), 2.06, 2.21, blend(elbow, shoulder, 0.85), pigment.skin),
      ring(between(e, s, 0.58), 2.22, 2.28, shoulder, pigment.skin),
      ring(move(s, Math.sign(cx - s[0]) * 1.5, 1.0), 1.61, 1.81, blend(shoulder, joints.chest, 0.28), pigment.skin),
    ]);
  }
  return { geometry: mesh.finish() };
}

function leg(mesh: AvatarMesh, clothed: boolean, fabric: string, cuff: string) {
  for (const [thigh, shin, ankle] of joints.legs) {
    const t = heroBindPoint(thigh), k = heroBindPoint(shin), a = heroBindPoint(ankle);
    mesh.loft([
      ring(move(a, 0, 2.2), 1.94, 2.16, blend(ankle, shin, 0.54), cuff),
      ring(move(a, 0, 4.3), 2.20, 2.36, blend(ankle, shin, 0.85), fabric),
      ring(between(a, k, 0.46), clothed ? 3.18 : 2.66, clothed ? 3.36 : 2.69, shin, fabric),
      ring(between(k, a, 0.14), clothed ? 3.25 : 2.66, clothed ? 3.39 : 2.63, blend(shin, thigh, 0.12), fabric),
      ring(k, clothed ? 3.27 : 2.66, clothed ? 3.41 : 2.6, blend(shin, thigh, 0.52), fabric),
      ring(between(k, t, 0.14), clothed ? 3.39 : 2.76, clothed ? 3.47 : 2.78, blend(shin, thigh, 0.88), fabric),
      ring(between(k, t, 0.54), clothed ? 3.73 : 3.03, clothed ? 3.65 : 3.31, thigh, fabric),
      clothed
        ? ring(move(t, Math.sign(cx - t[0]) * 2.6, 5), 3.46, 3.6, blend(thigh, joints.pelvis, 0.64), fabric)
        : ring(move(t, 0, shortsCuff + 1.25), 2.87, 3.05, thigh, fabric),
    ]);
  }
}

function legs(fit?: SkinFit) {
  const mesh = new AvatarMesh(unit, false, undefined, fit);
  leg(mesh, false, pigment.skin, pigment.warm);
  return { geometry: mesh.finish() };
}

function academyLegs(mesh: AvatarMesh, socks: string) {
  for (const [thigh, shin, ankle] of joints.legs) {
    const t = heroBindPoint(thigh), k = heroBindPoint(shin), a = heroBindPoint(ankle);
    const cuff = between(k, t, 0.21);
    const knee = blend(shin, thigh, 0.46);
    mesh.loft([
      ring(move(a, 0, 1.75), 1.92, 2.12, blend(ankle, shin, 0.54), socks),
      ring(move(a, 0, 4.1), 2.22, 2.36, blend(ankle, shin, 0.85), socks),
      ring(between(a, k, 0.57), 2.80, 2.94, shin, socks),
      ring(between(k, a, 0.14), 2.81, 2.88, blend(shin, thigh, 0.12), socks),
      ring(k, 2.82, 2.80, knee, socks),
      ring(between(k, t, 0.12), 2.91, 2.91, blend(shin, thigh, 0.85), socks),
      ring(cuff, 2.98, 3.02, knee, socks),
      ring(move(cuff, 0, 0.24), 2.91, 2.95, knee, pigment.skin),
      ring(between(k, t, 0.65), 3.00, 3.11, thigh, pigment.skin),
      ring(move(t, 0, -2), 2.86, 3.05, thigh, pigment.skin),
    ]);
  }
}

function boot(mesh: AvatarMesh, tall: boolean, tint: string) {
  for (const [side, [, shin, ankle]] of joints.legs.entries()) {
    const a = heroBindPoint(ankle);
    const toe = joints.extra.toes[side];
    mesh.loft([
      ring(move(a, 0, -5.97, 1.75), 2.51, 4.13, ankle, pigment.sole),
      ring(move(a, 0, -5.08, 1.80), 2.73, 4.34, ankle, pigment.sole),
      ring(move(a, 0, -3.46, 1.96), 2.60, 4.21, blend(ankle, toe, 0.28), tint),
      ring(move(a, 0, -0.4, 0.66), 2.25, 3.03, ankle, tint),
      ...(tall ? [
        ring(move(a, 0, 2.1, 0.48), 2.63, 3.17, blend(ankle, shin, 0.3), tint),
        ring(move(a, 0, 4.9, 0.26), 3.05, 3.32, blend(ankle, shin, 0.72), tint),
      ] : []),
      ring(move(a, 0, tall ? 7.6 : 2.6, 0.05), tall ? 3.36 : 2.32, tall ? 3.44 : 2.36, tall ? shin : ankle, tint),
      ring(move(a, 0, tall ? 8.33 : 3.1, 0.05), tall ? 3.34 : 2.29, tall ? 3.42 : 2.33, tall ? shin : ankle, tall ? pigment.leather : pigment.seam),
    ], 14);
  }
}

function top(mesh: AvatarMesh, shade: string, trim: string, jacket: boolean, atlas?: AvatarAtlasId) {
  if (atlas) mesh.paint = ([x, y, z]) => {
    const v = (y - 54) / 27;
    const front = atlas === "academy" ? 0 : Math.min(1, Math.max(0, z / (atlas === "hanfu" ? 1.8 : 3.2)));
    const plain = atlas === "hanfu" ? 0.985 : 0.81;
    return atlasTile(atlas, 0, 1, 0.5 + (x - cx) / 21, v + (plain - plain * v) * front);
  };
  mesh.rings(torsoSections.length, 24, (row, theta) => {
    const [y, width, depth, forward] = torsoSections[row];
    const color = row === 0 || row === torsoSections.length - 1 ? trim : shade;
    return mesh.vertex([cx + width * Math.cos(theta), y, forward + depth * Math.sin(theta)], color, torsoBinding(y));
  });
  mesh.paint = undefined;
  if (!jacket) return;
  const lapel = (edge: readonly (readonly [number, number])[], side: number) => {
    const outer = edge.map(([x, y], i) => [x + side * (i === edge.length - 1 ? 0.55 : 1.72), y] as const);
    for (let i = 1; i < edge.length; i++) {
      if (side > 0) {
        torsoPanel(mesh, edge[i - 1], edge[i], outer[i - 1], trim);
        torsoPanel(mesh, outer[i - 1], edge[i], outer[i], "#d2b280");
      } else {
        torsoPanel(mesh, edge[i - 1], outer[i - 1], edge[i], trim);
        torsoPanel(mesh, outer[i - 1], outer[i], edge[i], "#d2b280");
      }
    }
  };
  lapel([[cx + 2.05, 81.12], [cx + 1.1, 77.2], [cx - 1.25, 72], [cx - 4.0, 66.9]], -1);
  lapel([[cx - 3.37, 80.85], [cx - 2.5, 77.2], [cx - 0.2, 73.4], [cx + 4.23, 66.9], [cx + 2.25, 59.2]], 1);
}

function academyCollar(mesh: AvatarMesh, collar: string, bow: string) {
  const left = [cx - 4.55, 79.4] as const, right = [cx + 4.55, 79.4] as const;
  const neck = [cx, 81.1] as const, point = [cx, 72.7] as const;
  torsoPanel(mesh, left, point, neck, collar);
  torsoPanel(mesh, neck, point, right, collar);
  const knot = [cx, 74.4] as const;
  torsoPanel(mesh, [cx - 3, 75.4], [cx - 2.9, 72.8], knot, bow, 0.28);
  torsoPanel(mesh, knot, [cx + 2.9, 72.8], [cx + 3, 75.4], bow, 0.28);
}

function sleeves(mesh: AvatarMesh, shade: string, trim: string, long: boolean, atlas?: AvatarAtlasId) {
  const flare = atlas === "hanfu" ? 1.45 : atlas === "ginkgo" ? 1 : 0;
  for (const [side, [shoulder, elbow, hand]] of joints.arms.entries()) {
    const s = heroBindPoint(shoulder), e = heroBindPoint(elbow), h = heroBindPoint(hand);
    const cuff = h[1] + 2.1;
    if (atlas && flare) mesh.paint = ([, y, z]) => atlasTile(atlas, 1, 1, 0.5 + z * 0.105, 0.08 + (y - cuff) / (s[1] - cuff));
    const rings = long ? [
      ring(move(h, 0, 2.1), 1.53 + 1.93 * flare, 1.77 + 1.50 * flare, blend(elbow, hand, 0.48), trim),
      ring(between(h, e, 0.47), 2.33 + 0.79 * flare, 2.61 + 0.41 * flare, joints.extra.forearms[side], shade),
      ring(between(e, h, 0.15), 2.49, 2.66, blend(elbow, shoulder, 0.12), shade),
      ring(e, 2.54, 2.66, blend(elbow, shoulder, 0.48), shade),
      ring(between(e, s, 0.15), 2.65, 2.75, blend(elbow, shoulder, 0.86), shade),
    ] : [
      ring(between(s, e, 0.51), 2.52, 2.69, shoulder, trim),
      ring(between(s, e, 0.40), 2.74, 2.82, shoulder, shade),
    ];
    const inward = Math.sign(cx - s[0]);
    rings.push(
      ring(between(s, e, 0.23), 2.68, 2.83, shoulder, shade),
      ring(move(s, inward * 1.45, 0.25), 2.55, 2.64, blend(shoulder, joints.chest, 0.38), shade),
      ring(move(s, inward * 3.4, 1.15), 1.80, 2.18, blend(shoulder, joints.chest, 0.82), shade),
    );
    mesh.loft(rings);
  }
  mesh.paint = undefined;
}

function belt(mesh: AvatarMesh, shade: string, light: string) {
  const bone = joints.pelvis;
  mesh.loft([
    ring([cx, 53.75, 0], 7.60, 4.64, bone, shade),
    ring([cx, 55.0, 0], 7.65, 4.67, bone, shade),
    ring([cx, 56.65, 0], 7.61, 4.63, bone, light),
  ], 24);
  mesh.ellipsoid([cx + 2.25, 54.57, 4.76], [2.06, 1.52, 0.87], light, bone, 12, 6);
  const [root, tip] = joints.hem[1];
  mesh.loft([
    ring([cx + 2.5, 54.7, 5.5], 1.34, 0.26, bone, light),
    ring([cx + 3.42, 51.1, 5.59], 1.52, 0.26, blend(bone, root, 0.5), light),
    ring([cx + 4.1, 45.75, 5.78], 1.24, 0.27, root, shade),
    ring([cx + 4.02, 40.92, 5.96], 0.99, 0.23, blend(root, tip, 0.67), light),
  ], 8);
}

function closedSkirt(mesh: AvatarMesh, front: string, lining: string) {
  const columns = skirtSectors*3, rows = 9;
  for (const inside of [false,true]) {
    for (let row=0;row<rows;row++) {
      const v=row/(rows-1);
      for (let col=0;col<columns;col++) {
        const phase=col/columns, theta=2*Math.PI*phase;
        // Mirror each repeat of the weave so the circumference can be welded.
        const u=1-Math.abs(2*((phase*2)%1)-1);
        const i=mesh.vertex(skirtPoint(theta,v,inside ? .17 : 0),inside ? lining : front,joints.pelvis,{
          paintUv:inside ? undefined : atlasTile("academy",1,1,u,1-v), cloth:[v,phase,1],
        });
        if (row===0) continue;
        const j=col===columns-1 ? i-col : i+1;
        if (inside) {
          mesh.triangle(i-columns,i,j-columns);
          mesh.triangle(j-columns,i,j);
        } else {
          mesh.triangle(i-columns,j-columns,i);
          mesh.triangle(j-columns,j,i);
        }
      }
    }
  }
}

function skirt(mesh: AvatarMesh, front: string, back: string, trim: string, length: number, atlas?: AvatarAtlasId, fit?: SkinFit) {
  const tips: Tip[] = [];
  if (atlas === "academy") {
    closedSkirt(mesh,front,back);
    return tips;
  }
  for (let side = 0; side < 2; side++) {
    const sign = 1 - 2 * side;
    const chain = 1 - side;
    const [root, tip] = joints.hem[chain];
    const edge = joints.extra.hems[chain];
    const bind = (v: number) => v < 0.5 ? blend(joints.pelvis, root, v * 2) :
      v < 0.8 ? blend(root, tip, (v - 0.5) / 0.3) : blend(tip, edge, (v - 0.8) * 5);
    for (const face of [-1, 1]) {
      const point = (u: number, v: number, offset: number): Point => {
        return [cx + sign * ((0.38 + u * (atlas === "hanfu" ? 7.12 : 6.5)) * (1 + 0.47 * v) + v * 0.58),
          54.4 - v * (length + u * 1.3 - 6 * Math.max(0, u - 0.70)),
          face * (4.96 + v * (atlas === "hanfu" ? 1.64 : .52) + Math.sin(u * Math.PI) * 0.44 - 1.58 * u * u + offset)];
      };
      for (const reverse of [false, true]) {
        const vertices: number[] = [];
        const rows = atlas === "hanfu" ? 13 : 9, cols = 12;
        for (let row = 0; row < rows; row++) {
          const v = row / (rows - 1);
          const bone = bind(v);
          for (let col = 0; col < cols; col++) {
            const u = col / (cols - 1);
            const shade = reverse ? back : col === cols - 1 ? trim : face > 0 ? front : back;
            const paintUv = atlas && !reverse ? atlasTile(atlas, 1, 1, sign * face > 0 ? u : 1 - u, 1 - v) : undefined;
            const cloth = [v, face > 0 ? 1 : 0, 0] as const;
            vertices.push(mesh.vertex(point(u, v, reverse ? -0.12 : 0), shade, bone, { paintUv, cloth }));
            if (row === 0 || col === 0) continue;
            const d = vertices.length - 1, a = d - cols - 1;
            const b = a + 1, c = d - 1;
            if ((sign * face > 0) !== reverse) {
              mesh.triangle(vertices[a], vertices[c], vertices[b]);
              mesh.triangle(vertices[b], vertices[c], vertices[d]);
            } else {
              mesh.triangle(vertices[a], vertices[b], vertices[c]);
              mesh.triangle(vertices[b], vertices[d], vertices[c]);
            }
          }
        }
      }
      const at = point(0.81, 1, 0.05), bone = bind(1);
      tips.push({ at: fit?.(at, bone) ?? at, bone, width: 0.65, length: 1.5, color: face > 0 ? front : back,
        cloth: [1, face > 0 ? 1 : 0, 0] });
    }
  }
  return tips;
}

export function buildOutfit(id: OutfitId, fit?: SkinFit): AvatarPart {
  const mesh = new AvatarMesh(unit, false, undefined, fit);
  const { cut, pants, coat, trim, sash, sashLight, panel } = wardrobe[id];
  const uniform = cut === "uniform";
  mesh.loft([
    ring([cx, 46.15, 0], 4, 2.61, joints.pelvis, uniform ? sash : pants),
    ring([cx, 48.25, -0.12], uniform ? 6.5 : 6.95, uniform ? 3.12 : 3.68, joints.pelvis, uniform ? sash : pants),
    ring([cx, 50.12, -0.16], uniform ? 7.28 : 7.75, uniform ? 3.37 : 4.16, joints.pelvis, uniform ? sash : pants),
    ring([cx, 52.6, -0.06], uniform ? 7.33 : 7.72, uniform ? 3.8 : 4.36, joints.pelvis, uniform ? sash : pants),
    ring([cx, 55.5, 0.12], 7.26, 4.25, joints.pelvis, uniform ? sash : pants),
  ], 18);
  if (cut === "training") {
    sleeves(mesh, coat, trim, false);
    for (const [thigh] of joints.legs) {
      const t = heroBindPoint(thigh);
      mesh.loft([
        ring(move(t, 0, shortsCuff), 3.12, 3.49, thigh, trim),
        ring(move(t, 0, shortsCuff + 0.9), 3.18, 3.48, thigh, pants),
        ring(move(t, 0, -2.5), 3.32, 3.66, thigh, pants),
        ring(move(t, Math.sign(cx - t[0]) * 0.9, 0.8), 3.48, 3.77, blend(thigh, joints.pelvis, 0.22), pants),
        ring(move(t, Math.sign(cx - t[0]) * 2.6, 4.6), 3.62, 3.70, blend(thigh, joints.pelvis, 0.60), pants),
      ]);
    }
    boot(mesh, false, coat);
    return { geometry: mesh.finish() };
  }

  const atlas = outfitAtlas[id];
  top(mesh, coat, trim, !uniform, atlas);
  if (uniform) academyCollar(mesh, trim, sashLight);
  sleeves(mesh, coat, trim, true, atlas);
  if (uniform) academyLegs(mesh, "#303642");
  else leg(mesh, true, pants, pants);
  const length = cut === "hanfu" ? 35.5 : uniform ? 15.5 : cut === "long-coat" ? 20.8 : 16.8;
  const tips = skirt(mesh, panel, coat, trim, length, atlas, fit);
  if (!uniform) belt(mesh, sash, sashLight);
  boot(mesh, !uniform, uniform ? "#303642" : pigment.boots);
  return { geometry: mesh.finish(), covers: ["torso", "arms", "legs"], tips, drapes: true };
}

function hairBow(mesh: AvatarMesh, knot: Point, shade: string, shadow: string, bright: string, depth: number) {
  const head = joints.head;
  mesh.ellipsoid(knot, [0.96, 0.79, 0.61], bright, head, 10, 6);
  for (const side of [-1, 1]) {
    mesh.loft([
      ring(knot, 0.37, 0.3, head, shadow),
      ring(move(knot, side * 1.45, 0.44, depth * 0.3), 1.27, 0.52, head, bright),
      ring(move(knot, side * 2.85, 0.68, depth * 0.12), 1.01, 0.36, head, shade),
      ring(move(knot, side * 3.38, 0.37), 0.34, 0.16, head, shadow),
    ], 10);
    mesh.loft([
      ring(knot, 0.48, 0.18, head, shade),
      ring(move(knot, side * 1.15, -2.22, depth * 0.65), 0.89, 0.23, head, bright),
      ring(move(knot, side * 1.68, side > 0 ? -4.65 : -3.75, depth), 0.70, 0.14, head, shade),
    ], 8);
  }
}

export function buildHair(style: HairId): AvatarPart {
  if (style === "apricot" || style === "swallow") return buildApricotHair(style === "swallow");
  const mesh = new AvatarMesh(unit, false, avatarHeadFit);
  const { head, hair } = joints;
  const short = style === "short";
  const ginkgo = style === "ginkgo";
  const braid = style === "braid", twin = style === "twin";
  const bob = style === "bob", ribbon = style === "ribbon";
  const atlas = hairAtlas[style];
  const tone = atlas === "academy" ? "#374159" : ribbon ? "#503a32" : pigment.hair;
  const light = atlas === "academy" ? "#505d78" : ribbon ? "#725245" : pigment.hairLight;
  const dark = atlas === "academy" ? "#252c3e" : pigment.hairDark;
  if (atlas) mesh.paint = ([x, y, z]) => atlasTile(atlas, 0, 0, 0.5 + (x - cx) / 38 + z * 0.004, (y - (braid || ribbon ? 78 : 95)) / (braid || ribbon ? 46 : 32));
  const tips: Tip[] = [];
  const lock = (bands: readonly Ring[], sides = 12) => loftHair(mesh, tips, bands, sides);
  const capAt = (row: number, theta: number): Point => {
    const front = Math.max(0, Math.sin(theta));
    const edge = (short || twin ? 2.06 : bob ? 2.38 : ginkgo ? 2.15 : 2.26) - (bob ? 1.32 : 1.11) * front + 0.055 * Math.sin(theta * 7 + 0.4);
    const phi = 0.02 + (edge - 0.02) * (1 - row / 8);
    const width = 14.75 * Math.sin(phi);
    const y = 104.3 + 18.35 * Math.cos(phi);
    const z = -1.68 + 14.12 * Math.sin(phi) * Math.sin(theta);
    return [cx + width * Math.cos(theta), y, z];
  };
  mesh.rings(9, 28, (row, theta) => {
    return mesh.vertex(capAt(row, theta), row < 3 && atlas !== "academy" ? pigment.hairDark : tone, head);
  });
  for (let sector = 0; sector < 12; sector++) {
    const theta = Math.PI * (sector + 0.35) / 6;
    for (const row of [1.5, 3.25, 5.0]) {
      const [x, y, z] = capAt(row, theta);
      const at: Point = [x + 0.18 * Math.cos(theta), y + 0.22, z + 0.18 * Math.sin(theta)];
      const axis = capAt(row + 0.45, theta);
      const from = capAt(row - 0.45, theta);
      tips.push(hairSplat(at, [axis[0] - from[0], axis[1] - from[1], axis[2] - from[2]],
        head, tone, 0.50, 1.60, 0.17, mesh.paint));
    }
  }
  for (const side of [-1, 1]) {
    const index = side < 0 ? 0 : 1;
    const [root] = hair[index];
    const tip = joints.extra.fringe[index];
    for (let strand = 0; strand < 2; strand++) {
      const x = cx + side * (8.9 + strand * 3.0);
      const hem = short || twin ? 101 : ginkgo ? 98.6 + side * 1.5 : braid || bob ? 92.5 : 97;
      const curl = bob ? -0.7 : strand ? 1.95 : 0.65;
      const end: Point = [x + side * curl, hem - strand * 2.10, 6.1 - strand * 2.85];
      lock([
        ring([cx + side * (2.8 + strand * 5.5), 117.9 - strand * 1.2, 6.8 - strand], 2.05, 1.25, head, tone),
        ring([x - side * 2.15, 114.9 - strand * 0.9, 9.45 - strand], 3.35 - strand * 0.8, 2.07, head, tone),
        ring([x, 111.0 - strand * 1.2, 10.85 - strand * 3.05], 2.39, 1.35, head, tone),
        ring([end[0] - side * 0.68, end[1] + 3.75, end[2] + 0.75], bob ? 1.94 : 1.27, 0.91, blend(head, root, 0.4), tone),
        ring(end, 0.10, 0.12, blend(head, tip, 0.57), dark),
      ]);
    }
  }
  lock([
    ring([cx + 1.35, 118.35, 5.95], 2.82, 1.72, head, tone),
    ring([cx - 2.67, 116.2, 9.1], 2.38, 1.86, head, light),
    ring([cx - 5.18, 113.4, 11.15], 1.72, 1.15, head, tone),
    ring([cx - 8.13, 109.4, 10.8], 0.48, 0.41, head, dark),
    ring([cx - 8.89, 108.25, 10], 0.05, 0.09, head, dark),
  ], 14);

  const [tail, tip] = hair[2];
  if (ribbon) {
    for (const [index, side] of [-1, 1].entries()) {
      const [anchor, tip] = hair[index];
      lock([
        ring(lowTailRoots[index], 1.82, 1.85, head, tone),
        ring([cx + side * 10.5, 97.3, -11.7], 2.65, 2.45, blend(head, anchor, 0.32), tone),
        ring([cx + side * 13.3, 92.3, -13.4], 3.55, 2.90, blend(head, anchor, 0.75), light),
        ring([cx + side * 15.5, 87.3, -12.6], 3.02, 2.64, anchor, tone),
        ring([cx + side * 13.7, 81.6, -10.4], 2.16, 1.86, blend(anchor, tip, 0.52), tone),
        ring([cx + side * 12.9, 78.9, -8.3], 1.40, 1.08, tip, light),
        ring([cx + side * 15.0, 78.0, -7.6], 0.64, 0.58, tip, tone),
        ring([cx + side * 16.5, 79.0, -8.2], 0.12, 0.15, tip, dark),
      ], 16);
    }
    mesh.paint = undefined;
    for (const root of lowTailRoots) hairBow(mesh, move(root, 0, -0.8, -2.2), "#af6476", "#8a465c", "#cd8998", -1);
  } else if (bob) {
    for (const side of [-1, 1]) lock([
      ring([cx + side * 9, 111, -7.2], 2.3, 1.9, head, tone),
      ring([cx + side * 13.2, 103.2, -6.25], 2.9, 2.35, head, tone),
      ring([cx + side * 13.6, 97.4, -4.4], 2.61, 2.05, head, light),
      ring([cx + side * 12.3, 93.9, -2.9], 1.54, 1.42, head, tone),
      ring([cx + side * 10.5, 94.3, -1.2], 0.28, 0.42, head, dark),
    ], 14);
    mesh.paint = undefined;
    hairBow(mesh, [cx + 11.4, 109.4, 7.6], "#5f929a", "#486d79", "#91b8bc", 0.85);
  } else if (short) {
    lock([
      ring([cx + 3.4, 116, -3.0], 3.1, 1.8, head, pigment.hair),
      ring([cx + 3.8, 122, -3.6], 2.8, 1.67, head, pigment.hairLight),
      ring([cx + 0.55, 125, -2.8], 1.52, 0.93, head, pigment.hair),
      ring([cx - 2.75, 124.55, -1.7], 0.11, 0.15, head, pigment.hair),
    ], 12);
  } else if (twin) {
    for (const side of [-1, 1]) mesh.ellipsoid([cx + side * 12, 116.4, -8.0], [5.55, 5.42, 4.8], "#424968", head, 16, 10);
    mesh.paint = undefined;
    for (const side of [-1, 1]) mesh.ellipsoid([cx + side * 12.25, 115.2, -4.2], [1.3, 1.05, 1.0], "#c88c95", head, 10, 6);
  } else if (ginkgo) {
    mesh.ellipsoid([cx + 0.7, 107.7, -14.3], [5.3, 4.8, 4.45], pigment.hair, head, 16, 10);
    mesh.paint = undefined;
    mesh.ellipsoid([cx + 0.7, 109.4, -13.55], [5.12, 1.23, 3.48], "#71896a", head, 14, 8);
    mesh.ellipsoid([cx + 10.7, 109.7, 5.15], [0.63, 1.58, 0.47], pigment.gold, head, 8, 5);
  } else {
    const hairRoots = braid ? joints.extra.tail : tip;
    const end: Point = [cx + 10.5, braid ? 72 : 81, braid ? -17.2 : -12.8];
    lock([
      ring([cx + 4.25, 119.3, -11.75], 2.16, 1.46, head, pigment.hair),
      ring([cx + 6.85, 118.9, -15.18], 3.8, 3.03, head, pigment.hairLight),
      ring([cx + 8.02, 112, -16.8], 4.15, 3.05, head, pigment.hair),
      ring([cx + 7.27, 102, -16.4], 3.55, 2.8, blend(head, tail, 0.55), pigment.hair),
      ring([cx + 8.61, braid ? 83.8 : 91, braid ? -17.5 : -15.28], 2.37, 1.90, blend(tail, hairRoots, 0.56), pigment.hair),
      ring(end, 0.12, 0.08, joints.extra.tail, pigment.hairDark),
    ], 16);
    mesh.paint = undefined;
    mesh.ellipsoid([cx + 4.8, 118.0, -11.0], [3.1, 3.6, 2.65], braid ? "#bf9b64" : pigment.copper, head, 12, 8);
    tips.push({ at: fitPoint(end, avatarHeadFit), bone: joints.extra.tail, width: 0.91, length: 2.16, color: pigment.hairDark });
  }
  return { geometry: mesh.finish(), tips };
}

export function buildBody(fit?: SkinFit) {
  const torso = new AvatarMesh(unit, false, undefined, fit);
  top(torso, pigment.base, pigment.seam, false);
  return { torso: { geometry: torso.finish() }, visible: neckAndHands(fit), arms: arms(fit), legs: legs(fit) };
}
