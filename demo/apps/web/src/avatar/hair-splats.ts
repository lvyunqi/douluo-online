import { avatarHeadFit, fitPoint, type AvatarMesh, type Binding, type Point, type Ring } from "./mesh";
import type { Tip } from "./render";

type Paint = (point: Point) => readonly [number, number];

export function hairSplat(at: Point, direction: Point, bone: Binding, color: string,
  width: number, length: number, opacity: number, paint?: Paint): Tip {
  const axis: Point = [direction[0] * avatarHeadFit.scale[0], direction[1] * avatarHeadFit.scale[1], direction[2] * avatarHeadFit.scale[2]];
  return { at: fitPoint(at, avatarHeadFit), axis, bone, color, width, length, opacity, paint: paint?.(at) };
}

/** Use the actual loft frame so the feathered edge follows the skinned surface. */
export function loftHair(mesh: AvatarMesh, out: Tip[], rings: readonly Ring[], columns: number) {
  mesh.loft(rings, columns, ({ at, bone, radius, color }, side, depth, tangent, row) => {
    if (row === 0) return;
    const previous = rings[row - 1].at;
    const length = Math.min(2.6, Math.hypot(at[0] - previous[0], at[1] - previous[1], at[2] - previous[2]) * 0.44);
    const width = Math.min(0.66, 0.18 + radius[0] * 0.16);
    const axis: Point = [tangent.x, tangent.y, tangent.z];
    const s = (radius[0] + 0.16) * 0.71, d = (radius[1] + 0.16) * 0.71;
    for (const sign of [-1, 1]) {
      const point: Point = [
        at[0] + sign * (side.x * s + depth.x * d),
        at[1] + sign * (side.y * s + depth.y * d),
        at[2] + sign * (side.z * s + depth.z * d),
      ];
      out.push(hairSplat(point, axis, bone, color, width, length, 0.23, mesh.paint));
    }
  });
}
