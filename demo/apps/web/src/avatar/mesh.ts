import { BufferAttribute, BufferGeometry, Color, Vector3 } from "three";

export type Point = readonly [number, number, number];
type UV = readonly [number, number];
type Fit = { anchor: Point; scale: Point };
const identity: Point = [1, 1, 1];
const unpainted: UV = [0, 0];

export const avatarHeadFit: Fit = { anchor: [-1, 49, 1], scale: [0.88, 0.90, 0.91] };
export function fitPoint([x, y, z]: Point, { anchor: [a, b, c], scale: [sx, sy, sz] }: Fit): Point {
  return [a + (x - a) * sx, b + (y - b) * sy, c + (z - c) * sz];
}

export type Binding = number | readonly [number, number, number];
export type SkinFit = (at: Point, bone: Binding) => Point;
export type Deformation = {
  jaw?: number;
  eyeSpacing?: number;
  blink?: Point;
  smile?: Point;
  inkUv?: UV;
  paintUv?: UV;
  cloth?: Point;
};
export type Ring = {
  at: Point;
  radius: readonly [number, number];
  bone: Binding;
  color: string;
};
type LoftFrame = (band: Ring, side: Vector3, depth: Vector3, tangent: Vector3, row: number) => void;

/** Build indexed surfaces in modeling units. Color and binding use byte attributes. */
export class AvatarMesh {
  private readonly positions: number[] = [];
  private readonly colors: number[] = [];
  private readonly bindings: number[] = [];
  private readonly skin: number[] = [];
  private readonly indices: number[] = [];
  private readonly shape: number[] = [];
  private readonly blinks: number[] = [];
  private readonly smiles: number[] = [];
  private readonly inkUvs: number[] = [];
  private readonly paintUvs: number[] = [];
  private readonly clothPins: number[] = [];
  private readonly contour: number[] = [];
  private readonly palette = new Map<string, Color>();
  private readonly scale: Point;
  paint?: (point: Point) => UV;
  skinMask?: (shade: string) => boolean;
  sculpt?: (point: Point) => Point;

  constructor(private readonly units: number, private readonly face = false, private readonly fit?: Fit, private readonly skinFit?: SkinFit) {
    this.scale = fit?.scale ?? identity;
  }

  vertex(at: Point, shade: string, bone: Binding, deformation?: Deformation) {
    const index = this.positions.length / 3;
    const [x, y, z] = this.fit ? fitPoint(at, this.fit) : this.skinFit?.(at, bone) ?? at;
    this.positions.push(x * this.units, y * this.units, z * this.units);
    let color = this.palette.get(shade);
    if (!color) this.palette.set(shade, color = new Color(shade));
    this.colors.push(Math.round(color.r * 255), Math.round(color.g * 255), Math.round(color.b * 255));
    this.skin.push(this.skinMask?.(shade) ? 255 : 0);
    if (typeof bone === "number") this.bindings.push(bone, bone, 0);
    else this.bindings.push(bone[0], bone[1], Math.round(bone[2] * 255));
    if (this.face) {
      this.inkUvs.push(...(deformation?.inkUv ?? [-1, 0]));
      const contour = this.sculpt?.(at) ?? [0, 0, 0];
      this.shape.push((deformation?.jaw ?? 0) * this.units * this.scale[0], (deformation?.eyeSpacing ?? 0) * this.units * this.scale[0]);
      for (let axis = 0; axis < 3; axis++) {
        const scale = this.units * this.scale[axis];
        this.blinks.push((deformation?.blink?.[axis] ?? 0) * scale);
        this.smiles.push((deformation?.smile?.[axis] ?? 0) * scale);
        this.contour.push(contour[axis] * scale);
      }
    } else {
      const [u, v] = deformation?.paintUv ?? this.paint?.(at) ?? unpainted;
      this.paintUvs.push(Math.round(u * 65535), Math.round(v * 65535));
      const [pin, front, radial] = deformation?.cloth ?? [0, 0, 0];
      this.clothPins.push(Math.round(pin * 255), Math.round(front * 255), Math.round(radial * 255));
    }
    return index;
  }

  triangle(a: number, b: number, c: number) {
    this.indices.push(a, b, c);
  }

  rings(rows: number, columns: number, vertexAt: (row: number, theta: number) => number, reverseWinding = false) {
    const start = this.positions.length / 3;
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) vertexAt(row, Math.PI * 2 * column / columns);
    }
    for (let row = 1; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const a = start + (row - 1) * columns + column;
        const b = start + (row - 1) * columns + (column + 1) % columns;
        if (reverseWinding) {
          this.triangle(a, b, a + columns);
          this.triangle(b, b + columns, a + columns);
        } else {
          this.triangle(a, a + columns, b);
          this.triangle(b, a + columns, b + columns);
        }
      }
    }
    const last = start + (rows - 1) * columns;
    for (let column = 1; column + 1 < columns; column++) {
      this.triangle(start, start + column + (reverseWinding ? 1 : 0), start + column + (reverseWinding ? 0 : 1));
      this.triangle(last, last + column + (reverseWinding ? 0 : 1), last + column + (reverseWinding ? 1 : 0));
    }
  }

  loft(rings: readonly Ring[], columns = 12, sample?: LoftFrame) {
    const tangent = new Vector3(), side = new Vector3(), depth = new Vector3();
    const forward = new Vector3(0, 0, 1), up = new Vector3(0, 1, 0);
    for (let row = 0; row < rings.length; row++) {
      const low = rings[Math.max(row - 1, 0)].at, high = rings[Math.min(row + 1, rings.length - 1)].at;
      tangent.set(high[0] - low[0], high[1] - low[1], high[2] - low[2]).normalize();
      side.crossVectors(tangent, Math.abs(tangent.z) > 0.92 ? up : forward).normalize();
      depth.crossVectors(side, tangent);
      const { at, radius, color, bone } = rings[row];
      sample?.(rings[row], side, depth, tangent, row);
      const start = this.positions.length / 3;
      for (let column = 0; column < columns; column++) {
        const theta = Math.PI * 2 * column / columns;
        const sx = radius[0] * Math.cos(theta), sz = radius[1] * Math.sin(theta);
        this.vertex([
          at[0] + side.x * sx + depth.x * sz,
          at[1] + side.y * sx + depth.y * sz,
          at[2] + side.z * sx + depth.z * sz,
        ], color, bone);
        if (row) {
          const next = start + (column + 1) % columns, current = start + column;
          this.triangle(current - columns, current, next - columns);
          this.triangle(next - columns, current, next);
        }
      }
      for (let column = 1; column + 1 < columns; column++) {
        if (row === 0) this.triangle(start, start + column, start + column + 1);
        if (row === rings.length - 1) this.triangle(start, start + column + 1, start + column);
      }
    }
  }

  ellipsoid(at: Point, radius: Point, shade: string, bone: Binding, columns = 12, rows = 9) {
    this.rings(rows, columns, (row, theta) => {
      const phi = (row / (rows - 1) - 0.5) * Math.PI;
      const band = Math.max(0.005, Math.cos(phi));
      return this.vertex([
        at[0] + radius[0] * band * Math.cos(theta),
        at[1] + radius[1] * Math.sin(phi),
        at[2] + radius[2] * band * Math.sin(theta),
      ], shade, bone);
    });
  }

  finish() {
    const normal = new BufferGeometry().setIndex(this.indices);
    normal.setAttribute("position", new BufferAttribute(Float32Array.from(this.positions), 3));
    normal.setAttribute("pigment", new BufferAttribute(Uint8Array.from(this.colors), 3, true));
    normal.setAttribute("skinMask", new BufferAttribute(Uint8Array.from(this.skin), 1, true));
    normal.setAttribute("binding", new BufferAttribute(Uint8Array.from(this.bindings), 3));
    if (this.face) {
      normal.setAttribute("shapeX", new BufferAttribute(Float32Array.from(this.shape), 2));
      normal.setAttribute("blinkDelta", new BufferAttribute(Float32Array.from(this.blinks), 3));
      normal.setAttribute("smileDelta", new BufferAttribute(Float32Array.from(this.smiles), 3));
      normal.setAttribute("inkUv", new BufferAttribute(Float32Array.from(this.inkUvs), 2));
      normal.setAttribute("contour", new BufferAttribute(Float32Array.from(this.contour), 3));
    } else {
      normal.setAttribute("paintUv", new BufferAttribute(Uint16Array.from(this.paintUvs), 2, true));
      normal.setAttribute("clothPin", new BufferAttribute(Uint8Array.from(this.clothPins), 3, true));
    }
    normal.computeVertexNormals();
    return normal;
  }
}
