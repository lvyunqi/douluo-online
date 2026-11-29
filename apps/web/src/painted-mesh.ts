import {
  BufferGeometry,
  Float32BufferAttribute,
  Uint8BufferAttribute,
  Mesh,
  ShaderMaterial,
  Vector3,
  Color,
} from "three";

export type Point = [number, number, number];
export type Palette = string;
const a = new Vector3(),
  b = new Vector3(),
  normal = new Vector3();
const ink = new Color();
export function random(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Append triangles into one static draw buffer. Colors are authored in sRGB. */
export class PaintMesh {
  private xyz: number[] = [];
  private normals: number[] = [];
  private rgb: number[] = [];
  constructor(private readonly barkPigment = false) {}
  tri(
    p: Point,
    q: Point,
    r: Point,
    color: Palette,
    tone = 1,
    marks?: readonly number[],
  ) {
    a.set(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
    b.set(r[0] - p[0], r[1] - p[1], r[2] - p[2]);
    normal.crossVectors(a, b).normalize();
    ink.set(color);
    let i = 0;
    for (const v of [p, q, r]) {
      this.xyz.push(...v);
      this.normals.push(normal.x, normal.y, normal.z);
      if (this.barkPigment) {
        this.rgb.push(
          Math.round(255 * Math.min(1, ink.r * tone)),
          Math.round(255 * Math.min(1, ink.g * tone)),
          Math.round(255 * Math.min(1, ink.b * tone)),
          Math.round(255 * (marks?.[i] ?? 0)),
        );
        i++;
      } else this.rgb.push(ink.r * tone, ink.g * tone, ink.b * tone);
    }
  }
  quad(p: Point, q: Point, r: Point, s: Point, color: Palette, tone = 1) {
    this.tri(p, q, r, color, tone);
    this.tri(p, r, s, color, tone);
  }
  box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    c: string,
  ) {
    const l = x - w / 2,
      r = x + w / 2,
      n = z - d / 2,
      s = z + d / 2,
      t = y + h;
    this.quad([l, t, n], [l, t, s], [r, t, s], [r, t, n], c);
    this.quad([l, y, s], [r, y, s], [r, t, s], [l, t, s], c);
    this.quad([r, y, n], [l, y, n], [l, t, n], [r, t, n], c);
    this.quad([r, y, s], [r, y, n], [r, t, n], [r, t, s], c);
    this.quad([l, y, n], [l, y, s], [l, t, s], [l, t, n], c);
    this.quad([l, y, n], [r, y, n], [r, y, s], [l, y, s], c);
  }
  // Tapered branch or post between arbitrary endpoints.
  beam(p: Point, q: Point, width: number, tip: number, c: string, sides = 6) {
    const axis = new Vector3(q[0] - p[0], q[1] - p[1], q[2] - p[2]).normalize();
    const u = new Vector3()
        .crossVectors(
          axis,
          Math.abs(axis.y) > 0.92 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0),
        )
        .normalize(),
      v = new Vector3().crossVectors(axis, u);
    const ring = (o: Point, r: number, i: number): Point => {
      const angle = (i * 2 * Math.PI) / sides,
        dx = r * Math.cos(angle),
        dy = r * Math.sin(angle);
      return [
        o[0] + dx * u.x + dy * v.x,
        o[1] + dx * u.y + dy * v.y,
        o[2] + dx * u.z + dy * v.z,
      ];
    };
    for (let i = 0; i < sides; i++) {
      const lo = ring(p, width, i),
        hi = ring(q, tip, i),
        next = ring(q, tip, i + 1);
      this.quad(lo, ring(p, width, i + 1), next, hi, c);
      this.tri(q, hi, next, c);
    }
  }
  lump(
    x: number,
    y: number,
    z: number,
    rx: number,
    ry: number,
    rz: number,
    color: string,
    rng: () => number,
    sides = 8,
  ) {
    const rows: Point[][] = [];
    const phase = rng() * 2;
    for (let k = 0; k <= 4; k++) {
      const phi = (k * Math.PI) / 4;
      const row: Point[] = [];
      for (let j = 0; j < sides; j++) {
        const angle = phase + (j * 2 * Math.PI) / sides + (k % 2) * 0.23,
          rad = Math.sin(phi) * (0.88 + rng() * 0.23);
        row.push([
          x + rx * rad * Math.cos(angle),
          y + ry * Math.cos(phi),
          z + rz * rad * Math.sin(angle),
        ]);
      }
      rows.push(row);
    }
    for (let k = 0; k < 4; k++)
      for (let j = 0; j < sides; j++) {
        const n = (j + 1) % sides;
        this.quad(
          rows[k][j],
          rows[k][n],
          rows[k + 1][n],
          rows[k + 1][j],
          color,
          0.9 + rng() * 0.19,
        );
      }
  }
  mesh(material: ShaderMaterial) {
    const geo = new BufferGeometry();
    for (const [key, array] of [
      ["position", this.xyz],
      ["normal", this.normals],
    ] as const)
      geo.setAttribute(key, new Float32BufferAttribute(array, 3));
    geo.setAttribute(
      "color",
      this.barkPigment
        ? new Uint8BufferAttribute(this.rgb, 4, true)
        : new Float32BufferAttribute(this.rgb, 3),
    );
    geo.computeBoundingSphere();
    return new Mesh(geo, material);
  }
}
