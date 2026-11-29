import {
  DoubleSide,
  ShaderMaterial,
  CanvasTexture,
  SRGBColorSpace,
  NearestFilter,
} from "three";
import { PaintMesh, random, type Point } from "./painted-mesh";
import { field } from "./state";
import { treeClip, type Brush } from "./leaf-brushes";
import { windShader, type PlantWind } from "./plant-wind";
import { lampLight, type EnvironmentUniforms } from "./environment";
import type { GaussianSplat } from "./gaussian";
import { fireflySwarm } from "./fireflies";
import { TreeCamera } from "./tree-camera";
import { stream } from "./stream";
export { stream } from "./stream";

const WOOD = "#815140",
  EAVE = "#354354",
  TILE = "#526d79",
  WALL = "#edcf9c",
  GOLD = "#d2a36b";
export const trail = (x: number) => 201 + Math.sin(x / 66) * 12;
type Splat = GaussianSplat;
export const brushMaterial = (
  wind: PlantWind | undefined,
  environment: EnvironmentUniforms,
  tree = false,
) =>
  new ShaderMaterial({
    side: DoubleSide,
    vertexColors: true,
    uniforms: {
      ...environment,
      ...(wind && { breeze: wind.uniform }),
    },
    vertexShader:
      lampLight +
      (wind ? windShader : "") +
      `
    varying vec3 pos, norm, tint; varying float depth, lamp;
    void main(){vec4 wp=modelMatrix*vec4(position,1.); pos=wp.xyz; lamp=lamplight(pos);
      ${wind ? "float flex=windAt(wp.xz)*.036*position.y*position.y;wp.xz+=vec2(flex,.4*flex);" : ""}
      norm=normalize(mat3(modelMatrix)*normal); tint=color;vec4 view=viewMatrix*wp;
      depth=-view.z; gl_Position=projectionMatrix*view;}`,
    fragmentShader:
      (tree ? treeClip : "") +
      `
    varying vec3 pos,norm,tint; varying float depth,lamp;
    uniform vec3 uSunDirection,uMoonDirection,uAmbientColor,uKeyColor,uFogColor;
    uniform float uDaylight;
    float hash(vec2 p){vec3 a=fract(vec3(p.xyx)*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
    void main(){
      ${tree ? "clipNearLens(pos-cameraPosition);" : ""}
      vec3 n=normalize(norm);float sun=max(0.,dot(n,mix(uMoonDirection,uSunDirection,uDaylight)));
      vec2 grain=floor(vec2(pos.x*.55+pos.z*.18+pos.y*.32,pos.z*.75+pos.y*.81));
      float brush=(floor(hash(grain)*4.)-1.5)*.055*(1.-smoothstep(140.,390.,depth));
      float bands=sun*5.+.5;
      float band=(floor(bands)+smoothstep(.82,1.,fract(bands)))/5.;
      vec3 col=tint*(uAmbientColor+uKeyColor*band+brush+lamp*vec3(.81,.39,.12));
      col=mix(col,uFogColor,smoothstep(220.,790.,depth)*.76);
      gl_FragColor=vec4(col,1.);
      #include <colorspace_fragment>
    }`,
  });

function roof(
  g: PaintMesh,
  x: number,
  y: number,
  z: number,
  w: number,
  d: number,
  rise: number,
) {
  const section = (u: number, v: number, side: number): Point => {
    const lift = 3 * Math.pow(Math.abs(u), 4) * v * v;
    return [
      x + u * (w * 0.83 + w * 0.17 * v),
      y + rise * (1 - v) ** 1.65 + lift,
      z + side * v * d,
    ];
  };
  for (const side of [-1, 1])
    for (let j = 0; j < 22; j++) {
      const u = j / 11 - 1,
        next = (j + 1) / 11 - 1;
      for (let k = 0; k < 6; k++) {
        const v = k / 6,
          v2 = (k + 1) / 6;
        const a = section(u, v, side),
          b = section(next, v, side),
          c = section(next, v2, side),
          e = section(u, v2, side);
        if (side === 1)
          g.quad(e, c, b, a, TILE, 0.88 + ((j * 9 + k * 5) % 8) * 0.026);
        else g.quad(a, b, c, e, TILE, 0.88 + ((j * 9 + k * 5) % 8) * 0.026);
        g.beam(a, e, 0.43, 0.43, "#78959c", 4);
      }
      const a = section(u, 1, side),
        b = section(next, 1, side);
      g.beam(a, b, 1.05, 1.05, EAVE, 5);
      if (j === 0 || j === 21) {
        const tip = j === 0 ? a : b;
        g.beam(
          tip,
          [tip[0] + Math.sign(tip[0] - x) * 4, tip[1] + 4, tip[2] + side * 2],
          1.5,
          0.25,
          GOLD,
        );
      }
    }
  g.beam(
    [x - w * 0.87, y + rise, z],
    [x + w * 0.87, y + rise, z],
    1.5,
    1.5,
    "#455e68",
  );
}

function lantern(
  g: PaintMesh,
  x: number,
  y: number,
  z: number,
  size: number,
  r: () => number,
  lights: Splat[],
) {
  g.beam([x, y + size * 1.8, z], [x, y + size, z], 0.3, 0.25, WOOD, 4);
  g.lump(x, y, z, size, size * 1.18, size, "#ec8655", r, 10);
  for (let i = 0; i < 8; i++) {
    const t = (i * Math.PI) / 4;
    g.beam(
      [
        x + Math.cos(t) * size * 0.9,
        y - size * 0.47,
        z + Math.sin(t) * size * 0.9,
      ],
      [
        x + Math.cos(t) * size * 0.9,
        y + size * 0.46,
        z + Math.sin(t) * size * 0.9,
      ],
      0.17,
      0.17,
      "#f5bd72",
      4,
    );
  }
  g.box(x, y - size * 1.14, z, size * 1.24, 0.66, size * 1.24, GOLD);
  g.beam([x, y - size, z], [x, y - size * 2.05, z], 0.32, 0.2, "#bc6848");
  lights.push({
    motion: { phase: z, frequency: 0.53, amplitude: 0, pulse: 0.09 },
    p: [x, y, z],
    s: [size * 1.8, size * 1.65, size * 1.8],
    c: "#ffd397",
    a: 0.21,
  });
}
function house(
  g: PaintMesh,
  x: number,
  z: number,
  r: () => number,
  s: Splat[],
) {
  for (let i = 0; i < 3; i++)
    g.box(
      x,
      i * 1.6,
      z,
      72 - i * 2,
      1.7,
      40 - i * 2,
      ["#777e76", "#94a198", "#b3ab92"][i],
    );
  g.box(x, 4.8, z - 1, 59, 20, 29, WALL);
  for (const side of [-1, 1]) {
    const front = z + side * 14;
    for (const dx of [-29, -16, 0, 16, 29])
      g.box(x + dx, 5, front, 2.1, 21, 2.8, WOOD);
    g.box(x, 8, front, 59, 1.8, 2.5, "#966d52");
    for (const dx of [-17, 17]) {
      g.box(x + dx, 13, front + side * 1.5, 14, 7, 1.2, "#a97043");
      for (let j = -2; j <= 2; j++)
        g.box(x + dx + j * 2.5, 13, front + side * 2.2, 0.55, 7, 0.6, WOOD);
      g.box(x + dx, 16, front + side * 2.2, 14, 0.7, 0.6, WOOD);
    }
  }
  g.box(x, 5, z + 14.5, 10, 15, 2, "#503f36");
  for (const end of [-1, 1]) {
    const wall = x + end * 30;
    for (let i = -2; i <= 2; i++)
      g.box(wall, 5, z + i * 5.6, 1.8, 21, 1.2, WOOD);
    g.box(wall, 15.4, z, 1.9, 1.1, 29, WOOD);
    g.box(wall, 12, z - 4, 2.1, 7, 9, "#997e62");
    for (let i = -1; i <= 1; i++)
      g.box(wall, 12, z - 4 + i * 2, 2.4, 7, 0.47, "#684e3c");
  }
  // Individual rafters and skirting read at an oblique angle.
  for (let dx = -30; dx <= 30; dx += 4)
    g.box(x + dx, 23.7, z + 16, 1.05, 1.3, 6.2, "#6d4636");
  for (let i = -2; i <= 2; i++)
    g.box(x + i * 10, 5.5, z + 17.4, 8.9, 0.7, 1, "#b28a60");
  for (const dx of [-32, -12, 12, 32])
    g.box(x + dx, 5, z + 16, 2.3, 19, 2.3, "#854f3d");
  g.box(x, 23, z + 16, 68, 2.3, 3.3, WOOD);
  // Paired brackets carry the eaves; the porch rails leave the stair axis open.
  for (const dx of [-32, -12, 12, 32]) {
    g.box(x + dx, 4.9, z + 16, 3.3, 1.45, 3.3, "#aba48e");
    g.box(x + dx, 20.8, z + 16, 4.4, 1.2, 3.4, "#a37251");
    for (const sign of [-1, 1])
      g.beam(
        [x + dx, 20.5, z + 16],
        [x + dx + sign * 3.9, 23.4, z + 16],
        0.85,
        0.66,
        "#a77853",
        4,
      );
  }
  for (const sign of [-1, 1]) {
    const cx = x + sign * 22;
    g.box(cx, 8.6, z + 16.9, 18, 1.15, 1.25, "#855f48");
    for (const dx of [-6, -2, 2, 6])
      g.box(cx + dx, 5.2, z + 16.9, 0.75, 3.5, 0.85, "#a9835d");
    // Dark timber surrounds the warm paper lattice even when viewed from behind.
    for (const side of [-1, 1]) {
      const wx = x + sign * 17,
        wz = z + side * 16.8;
      for (const yy of [13.7, 17.3])
        g.box(wx, yy, wz, 12.8, 0.48, 0.5, "#79563f");
      g.box(wx, 11.8, wz, 15, 1.1, 1.45, "#78533e");
    }
  }
  roof(g, x, 25, z - 1, 38, 21, 13);
  for (const dx of [-25, 25]) lantern(g, x + dx, 18.8, z + 17, 2.8, r, s);
  for (let i = 0; i < 3; i++)
    g.box(x, i * 1.3, z + 22 - i * 1.9, 18, 1.4, 3.8, "#a09c8a");
  // Indigo shop curtain with a painted mon at the front door.
  g.box(x, 20.5, z + 17.6, 13.8, 1.35, 0.8, "#543e36");
  for (const dx of [-4.2, 0, 4.2]) {
    const hem = dx === 0 ? 15.8 : 16.4;
    g.box(x + dx, hem, z + 17.6, 3.95, 20.6 - hem, 0.42, "#487678");
    g.box(x + dx, hem + 0.45, z + 17.85, 3.8, 0.52, 0.18, GOLD);
  }
  g.box(x, 17.6, z + 17.87, 1.6, 1.6, 0.18, "#eed7a0");
  for (let i = 0; i < 3; i++) {
    const bx = x + 22 + i * 4.6,
      bz = z + 20 - (i % 2) * 4;
    g.beam([bx, 0, bz], [bx, 4 + (i % 2), bz], 2.4, 2.65, "#946c4d", 10);
    for (const y of [0.7, 3.15])
      g.beam([bx, y, bz], [bx, y + 0.45, bz], 2.63, 2.65, "#533f37", 10);
  }
  for (const dx of [-39, 39]) {
    g.beam([x + dx, 0, z + 12], [x + dx, 23, z + 12], 0.56, 0.46, "#735d43");
    g.box(x + dx, 22.5, z + 12, 6, 0.65, 0.65, GOLD);
    g.quad(
      [x + dx - 2.5, 22.4, z + 12],
      [x + dx + 2.5, 22.4, z + 12],
      [x + dx + 2.2, 12, z + 13],
      [x + dx - 2.3, 10.4, z + 13.2],
      "#903d40",
    );
    g.box(x + dx, 16.4, z + 12.75, 1, 2.8, 0.22, "#e9b981");
  }
}
function torii(
  g: PaintMesh,
  x: number,
  z: number,
  r: () => number,
  s: Splat[],
) {
  for (const dx of [-13, 13]) {
    g.box(x + dx, 0, z, 4.4, 3.2, 4.4, "#949486");
    g.beam([x + dx, 3, z], [x + dx, 25, z], 1.35, 1.05, "#934f3e");
    g.box(x + dx, 5, z, 2.7, 1.2, 2.7, GOLD);
  }
  g.box(x, 20, z, 29, 1.45, 2.5, WOOD);
  roof(g, x, 26, z, 18, 4.2, 3);
  g.box(x, 21, z, 8.7, 3.3, 1.4, "#4e686a");
  lantern(g, x + 10, 17, z, 1.7, r, s);
}
function broadleaf(
  g: PaintMesh,
  x: number,
  z: number,
  h: number,
  r: () => number,
  pink: boolean,
  detailed: boolean,
  leaves: Brush[],
  cameraTrees: TreeCamera,
) {
  g.beam(
    [x, 0, z],
    [x - 1, h * 0.6, z + 1],
    h * 0.058,
    h * 0.033,
    "#655647",
    8,
  );
  if (detailed) {
    // Buttress roots taper into the turf. The narrow lighter face reads as bark.
    for (let i = 0; i < 5; i++) {
      const a = i * 2.4,
        dx = Math.cos(a),
        dz = Math.sin(a);
      g.beam(
        [x + dx, h * 0.18, z + dz],
        [x + dx * h * 0.13, 0.12, z + dz * h * 0.13],
        h * 0.033,
        0.12,
        i % 2 ? "#695746" : "#826a50",
        4,
      );
    }
  }
  const shade = pink
    ? ["#bd7881", "#dd959c", "#ecb2b2", "#f4c8b7", "#ffe0c3"]
    : ["#547b69", "#66916b", "#87aa74", "#a4b777", "#c4cb90"];
  for (let i = 0; i < 8; i++) {
    const angle = i * 2.4 + r() * 0.3,
      rad = i === 7 ? 0 : h * (0.13 + r() * 0.21),
      cx = x + Math.cos(angle) * rad,
      cz = z + Math.sin(angle) * rad,
      cy = h * (0.62 + r() * 0.22) + (i === 7 ? h * 0.16 : 0);
    const bend: Point = [(x + cx) * 0.5, cy - h * 0.12, (z + cz) * 0.5];
    g.beam([x - 1, h * 0.45, z + 1], bend, h * 0.029, h * 0.018, "#705846");
    g.beam(bend, [cx, cy, cz], h * 0.021, h * 0.008, "#92775e");
    const w = h * (0.17 + r() * 0.085) * (detailed ? 1.12 : 1.05);
    cameraTrees.add(cx, cy, cz, w * 1.43, w * 1.06);
    g.lump(cx, cy, cz, w, w * 0.71, w, shade[i % 3], r, 9);
    for (let k = 0; k < (detailed ? 26 : 9); k++) {
      const az = r() * 6.28,
        v = r() * 1.5 - 0.5,
        rad = Math.sqrt(1 - v * v);
      leaves.push({
        p: [
          cx + Math.cos(az) * w * rad,
          cy + v * w * 0.68,
          cz + Math.sin(az) * w * rad,
        ],
        size: w * (0.27 + r() * 0.21),
        style: pink ? 1 : k % 4 === 0 ? 2 : 0,
        normal: [Math.cos(az) * rad, v, Math.sin(az) * rad],
      });
    }
    for (let k = 0; k < (detailed ? 9 : 2); k++) {
      const a = r() * 6.28,
        dist = r() * w * 0.87;
      const sx = cx + Math.cos(a) * dist,
        sz = cz + Math.sin(a) * dist,
        sy = cy + w * (0.42 + r() * 0.29) * (1 - (dist / w) * 0.4);
      g.lump(
        sx,
        sy,
        sz,
        w * 0.24,
        w * 0.14,
        w * 0.25,
        shade[2 + (k % 3)],
        r,
        5,
      );
    }
    if (detailed)
      for (let k = 0; k < 40; k++) {
        const a = r() * 6.28,
          v = r() * 0.98;
        const sx = cx + Math.cos(a) * w * v,
          sz = cz + Math.sin(a) * w * v,
          sy = cy + w * 0.71 * Math.sqrt(1 - v * v) + 0.23;
        g.quad(
          [sx - 0.55, sy, sz],
          [sx, sy + 0.43, sz + 0.16],
          [sx + 0.7, sy + 0.47, sz + 0.18],
          [sx + 0.4, sy + 0.03, sz + 0.45],
          shade[2 + (k % 3)],
        );
      }
  }
}
function fir(
  g: PaintMesh,
  x: number,
  z: number,
  h: number,
  r: () => number,
  cameraTrees: TreeCamera,
) {
  g.beam([x, 0, z], [x, h, z], h * 0.041, 0.28, "#6b5b4a");
  for (let i = 0; i < 5; i++) {
    const cy = h * (0.29 + i * 0.145),
      radius = h * (0.22 - i * 0.037),
      n = 12;
    cameraTrees.add(x, cy + 0.1 * h, z, radius * 1.18, h * 0.23);
    for (let j = 0; j < n; j++) {
      const a = (j / n) * 6.28 + i,
        b = ((j + 1) / n) * 6.28 + i,
        extent = radius * (0.82 + r() * 0.35);
      const p: Point = [
          x + Math.cos(a) * extent,
          cy + r() * 2,
          z + Math.sin(a) * extent,
        ],
        q: Point = [
          x + Math.cos(b) * extent,
          cy + r() * 1.5,
          z + Math.sin(b) * extent,
        ];
      g.tri(
        [x, cy + h * 0.33, z],
        q,
        p,
        j % 3 === 0 ? "#739177" : i > 2 ? "#56816c" : "#41665c",
      );
      const mid = (a + b) / 2,
        mx = x + Math.cos(mid) * (extent * 0.9),
        mz = z + Math.sin(mid) * (extent * 0.9);
      g.tri(
        [
          x + Math.cos(a) * extent * 0.64,
          cy + h * 0.068,
          z + Math.sin(a) * extent * 0.64,
        ],
        [mx, cy - h * 0.035, mz],
        [
          x + Math.cos(b) * extent * 0.86,
          cy + h * 0.013,
          z + Math.sin(b) * extent * 0.86,
        ],
        j % 3 ? "#577d66" : "#89a17c",
      );
    }
  }
}

function peak(
  g: PaintMesh,
  x: number,
  z: number,
  radius: number,
  height: number,
  r: () => number,
  far: boolean,
) {
  const rows: Point[][] = [];
  const n = 11;
  for (let j = 0; j < 5; j++) {
    const ring: Point[] = [];
    const span = [1, 0.76, 0.52, 0.26, 0.055][j];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.28,
        rad = radius * span * (0.84 + r() * 0.3);
      ring.push([
        x + Math.cos(a) * rad + j * radius * 0.04,
        -10 + (height * j) / 4 + r() * height * 0.04,
        z + Math.sin(a) * rad * 0.72,
      ]);
    }
    rows.push(ring);
  }
  const colors = far
    ? ["#829997", "#9aa8a2", "#afafa3"]
    : ["#658374", "#849583", "#aab09a"];
  for (let j = 0; j < 4; j++)
    for (let i = 0; i < n; i++) {
      const k = (i + 1) % n;
      g.quad(
        rows[j][i],
        rows[j + 1][i],
        rows[j + 1][k],
        rows[j][k],
        colors[(i + j) % 3],
      );
    }
}

export function scenery(map: number) {
  const g = new PaintMesh(),
    grasses = new PaintMesh(),
    s: Splat[] = [],
    r = random(field.seed + map * 821);
  const grove = new Map<string, PaintMesh>();
  const cameraTrees = new TreeCamera();
  const leaves: Brush[] = [];
  const shadows: {
    x: number;
    z: number;
    r: number;
    h: number;
    canopy?: boolean;
  }[] = [];
  const mist: Splat[] = [];
  const fireLights: Splat[] = [];
  const def = field.maps[map];
  const tree = (
    x: number,
    z: number,
    h: number,
    type: number,
    detailed = false,
  ) => {
    const key = Math.floor(x / 112) + "," + Math.floor(z / 112);
    let foliage = grove.get(key);
    if (!foliage) {
      foliage = new PaintMesh();
      grove.set(key, foliage);
    }
    cameraTrees.add(x, h * 0.26, z, h * 0.06, h * 0.28);
    if (type === 0) fir(foliage, x, z, h, r, cameraTrees);
    else
      broadleaf(foliage, x, z, h, r, type === 2, detailed, leaves, cameraTrees);
    shadows.push({ x, z, r: h * 0.25, h, canopy: true });
  };
  for (const [kind, x, z] of def.props) {
    if (kind === "lodge") {
      house(g, x, z, r, s);
      shadows.push({ x, z, r: 32, h: 31 });
    }
    if (kind === "oak")
      tree(x, z, 35 + r() * 12, map ? 1 : x === 172 || x === 366 ? 2 : 1, true);
    if (kind === "stone") g.lump(x, 2, z, 9, 4.8, 6, "#99a296", r);
    if (kind === "ruin") {
      for (let i = 0; i < 3; i++)
        g.box(x, 2 * i, z, 23 - 3 * i, 2.2, 14 - 2 * i, "#9fa594");
      g.lump(x, 15, z, 7, 13, 4.7, "#7d9594", r);
      g.box(x, 11, z + 4, 1, 8, 0.55, "#d9c695");
    }
    if (kind === "lamp") {
      g.beam([x, 0, z], [x, 17, z], 0.88, 0.7, WOOD);
      g.box(x + 1.8, 16.5, z, 5.4, 1, 1, WOOD);
      lantern(g, x + 3.5, 12, z, 1.8, r, s);
    }
    if (kind === "fire") {
      for (let i = 0; i < 8; i++)
        g.lump(
          x + Math.cos(i * 0.785) * 4,
          1,
          z + Math.sin(i * 0.785) * 3.5,
          1.5,
          1.1,
          1.3,
          "#8a8977",
          r,
        );
      for (const side of [-1, 1])
        g.beam(
          [x - 3, 1.4, z - side * 2],
          [x + 3, 1.8, z + side * 2],
          0.85,
          0.65,
          "#694739",
          5,
        );
      fireLights.push({
        p: [x, 4, z],
        s: [4, 4, 4],
        c: "#ffb46a",
        a: 0.3,
      });
    }
  }
  torii(g, def.gate[0], def.gate[1], r, s);
  if (!map) tree(376, 246, 39, r() < 0.5 ? 1 : 2, true);
  // Natural clusters frame the trail. Tall blades catch the key light, small blossoms
  // mark the sunny edges, and the path through the middle stays unobstructed.
  for (let i = 0; i < 125; i++) {
    const x = 140 + r() * 370,
      z = trail(x) + (i % 2 ? 1 : -1) * (13 + r() * 18),
      pale = i % 4 === 0;
    if (Math.abs(x - stream(z)) < 12) continue;
    for (let j = 0; j < 9; j++) {
      const bx = x + (r() - 0.5) * 5,
        bz = z + (r() - 0.5) * 4,
        h = 1.3 + r() * 3.3,
        bend = 0.3 + r();
      grasses.tri(
        [bx - 0.25, 0, bz],
        [bx + 0.35, 0, bz],
        [bx + bend, h, bz + 0.3],
        j % 3 ? "#799660" : "#adc27c",
      );
      if (pale && j % 2 === 0)
        grasses.quad(
          [bx + bend - 0.6, h, bz],
          [bx + bend, h + 0.45, bz - 0.4],
          [bx + bend + 0.65, h + 0.15, bz],
          [bx + bend, h - 0.18, bz + 0.5],
          i % 8 ? "#d99e99" : "#f0cc89",
        );
    }
  }
  // Split-rail bridge over the actual stream crossing.
  const bx = stream(trail(468)),
    bz = trail(bx);
  for (let i = -9; i <= 9; i++) {
    const xx = bx + i * 2.2;
    g.box(xx, 0.4, bz, 2.15, 1.2 + (1 - Math.abs(i) / 10) * 1.1, 12, "#ab8965");
  }
  for (const side of [-1, 1]) {
    for (const dx of [-19, 0, 19])
      g.box(bx + dx, 1, bz + side * 6, 1.2, 5.6, 1.2, WOOD);
    g.beam(
      [bx - 19, 6, bz + side * 6],
      [bx + 19, 6, bz + side * 6],
      0.55,
      0.55,
      GOLD,
      4,
    );
  }
  // Keep the playable clearing legible from all headings.
  for (let i = 0; i < 124; i++) {
    const x = r() * 770 - 60,
      z = r() * 534 - 70;
    if (
      (x > 130 && x < 525 && z > 90 && z < 303) ||
      (Math.abs(x - def.spawn[0]) < 38 &&
        z > def.spawn[1] &&
        z < def.spawn[1] + 164) ||
      Math.abs(x - stream(z)) < 17 ||
      Math.abs(z - trail(x)) < 20
    )
      continue;
    tree(x, z, 29 + r() * 26, r() < 0.72 ? 0 : r() < 0.12 ? 2 : 1);
  }
  for (let i = 0; i < 850; i++) {
    const x = r() * 650,
      z = r() * 390;
    if (Math.abs(z - trail(x)) < 13 || Math.abs(x - stream(z)) < 12) continue;
    const flower = r() < 0.3;
    for (let k = 0; k < 3; k++) {
      const xx = x + r() * 3,
        zz = z + r() * 2,
        h = 1.3 + r() * 2.4;
      grasses.tri(
        [xx, 0, zz],
        [xx + 0.7, 0, zz + 0.2],
        [xx + 0.6, h, zz + 0.4],
        k === 0 ? "#6b9468" : "#9bb47e",
      );
      if (flower) {
        grasses.quad(
          [xx + 0.2, h, zz],
          [xx + 1, h + 0.3, zz - 0.35],
          [xx + 1.35, h, zz + 0.3],
          [xx + 0.7, h - 0.15, zz + 0.7],
          i % 2 ? "#ebc5a6" : "#e2a9ab",
        );
      }
    }
  }
  for (let i = 0; i < 64; i++) {
    const z = i * 7 - 24,
      x = stream(z) + (i % 2 ? 1 : -1) * (8 + r() * 4);
    g.lump(
      x,
      0.25,
      z,
      1.5 + r() * 2.5,
      0.6 + r() * 1.1,
      1.5 + r() * 2,
      "#95a79b",
      r,
      6,
    );
  }
  for (let i = 0; i < 42; i++) {
    const a = i * 2.4,
      far = i < 23,
      dist = far ? 620 + r() * 100 : 405 + r() * 80;
    peak(
      g,
      320 + Math.cos(a) * dist,
      192 + Math.sin(a) * dist,
      66 + r() * 100,
      (far ? 58 : 30) + r() * (far ? 85 : 58),
      r,
      far,
    );
  }
  for (let i = 0; i < 32; i++) {
    const a = i * 2.4,
      dist = 185 + r() * 210;
    mist.push({
      rotation: [0, Math.sin(a * 0.5), 0, Math.cos(a * 0.5)],
      p: [320 + Math.cos(a) * dist, 10 + r() * 19, 192 + Math.sin(a) * dist],
      s: [28 + r() * 26, 3 + r() * 4, 12 + r() * 19],
      c: map ? "#b9d8de" : "#ffedcc",
      a: 0.12 + r() * 0.1,
    });
  }
  return {
    props: g,
    trees: grove.values(),
    cameraTrees,
    grasses,
    fireLights,
    lamps: s,
    mist,
    fireflies: fireflySwarm(map),
    shadows,
    leaves,
  };
}

export function meadow(map: number) {
  // The painted ground is generated once per map. Canopy shadows follow the sky separately.
  const canvas = document.createElement("canvas");
  canvas.width = 896;
  canvas.height = 576;
  const g = canvas.getContext("2d")!,
    r = random(742 + map);
  g.translate(128, 96);
  g.fillStyle = map ? "#678273" : "#91a374";
  g.fillRect(-128, -96, 896, 576);
  // Moss islands give the ground a large-scale value pattern even when individual blades shrink away.
  for (let i = 0; i < 440; i++) {
    const x = r() * 896 - 128,
      z = r() * 576 - 96,
      size = 5 + r() * 22;
    g.fillStyle = i % 3 ? "#456c532e" : "#c6c6853a";
    for (let j = 0; j < 5; j++) {
      g.beginPath();
      g.ellipse(
        x + (r() - 0.5) * size,
        z + (r() - 0.5) * size,
        size * (0.28 + r() * 0.5),
        size * (0.22 + r() * 0.45),
        r() * 3,
        0,
        Math.PI * 2,
      );
      g.fill();
    }
  }
  for (let i = 0; i < 5300; i++) {
    const x = r() * 896 - 128,
      z = r() * 576 - 96,
      rad = 1 + r() * 7;
    g.fillStyle = map
      ? i % 2
        ? "#637f6d2c"
        : "#acc1a332"
      : i % 2
        ? "#79936635"
        : "#d4cb992f";
    const px = Math.round(x),
      py = Math.round(z),
      span = Math.ceil(rad * 1.4);
    g.fillRect(px - span / 2, py, span, Math.ceil(rad * 0.34));
    g.fillRect(px, py - 1, 2 + span / 3, 1);
  }
  function ribbon(
    fn: (n: number) => number,
    vertical: boolean,
    width: number,
    color: string,
  ) {
    g.beginPath();
    for (let i = -140; i < 775; i += 3) {
      const k = fn(i) - width - 1.3 * Math.sin(i * 0.21);
      const x = vertical ? k : i,
        z = vertical ? i : k;
      if (i === -140) g.moveTo(x, z);
      else g.lineTo(x, z);
    }
    for (let i = 775; i >= -140; i -= 3) {
      const k = fn(i) + width + Math.cos(i * 0.16) * 1.5;
      g.lineTo(vertical ? k : i, vertical ? i : k);
    }
    g.closePath();
    g.fillStyle = color;
    g.fill();
  }
  ribbon(trail, false, 13, map ? "#b4a791" : "#ceb795");
  ribbon(trail, false, 9, map ? "#c3b399" : "#ddc7a3");
  ribbon(stream, true, 11, "#bbc8a8");
  ribbon(stream, true, 9.2, "#78a9a0");
  ribbon(stream, true, 6, "#63988d");
  // Broken pale sandstone laid into the dirt in front of the inn.
  for (let i = 0; i < 250; i++) {
    const x = 125 + r() * 405,
      z = trail(x) + (r() - 0.5) * 16;
    if (Math.abs(x - stream(z)) < 10 || r() < 0.35) continue;
    const w = 1.8 + r() * 4,
      h = 0.9 + r() * 2.3;
    g.fillStyle = i % 3 ? "#a9987e" : "#b2a28b";
    g.beginPath();
    g.moveTo(x - w, z);
    g.lineTo(x - w * 0.4, z - h);
    g.lineTo(x + w, z - h * 0.6);
    g.lineTo(x + w * 0.72, z + h * 0.65);
    g.lineTo(x - w * 0.66, z + h);
    g.fill();
    g.fillStyle = "#dac7a6";
    g.fillRect(x - w * 0.5, z - h, w * 1.25, 0.6);
  }
  for (let i = 0; i < 4300; i++) {
    const x = r() * 896 - 128,
      z = r() * 576 - 96;
    const water = Math.abs(x - stream(z)) < 8,
      path = Math.abs(z - trail(x)) < 12;
    g.fillStyle = water
      ? "#e1e7c280"
      : path
        ? "#aa99774a"
        : i % 6
          ? "#758b6359"
          : "#e8ceae8f";
    g.fillRect(
      x,
      z,
      water ? 2 + r() * 5 : path ? 1 + r() * 2 : 1,
      0.6 + r() * 0.6,
    );
  }
  for (const [kind, x, z] of field.maps[map].props) {
    if (kind === "oak") {
      const contact = g.createRadialGradient(x, z, 1, x, z, 16);
      contact.addColorStop(0, "#394f41a0");
      contact.addColorStop(1, "#394f4100");
      g.fillStyle = contact;
      g.fillRect(x - 16, z - 16, 32, 32);
      for (let i = 0; i < 130; i++) {
        const a = r() * 6.28,
          dist = Math.sqrt(r()) * 25;
        g.fillStyle =
          !map && (x === 172 || x === 366) ? "#e7b5b787" : "#98835181";
        g.fillRect(
          x + Math.cos(a) * dist,
          z + Math.sin(a) * dist,
          1 + r(),
          0.7 + r() * 0.5,
        );
      }
    }
  }
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.magFilter = NearestFilter;
  return tex;
}

export function figure(kind: "guide" | "beast") {
  const g = new PaintMesh(),
    r = random(825);
  if (kind === "beast") {
    const coat = "#b7997a";
    g.lump(0, 8, 0, 3.1, 3.6, 6, coat, r);
    g.beam([0, 9, 3], [0, 14, 6], 2.1, 1.45, coat);
    g.lump(0, 14, 6.5, 2, 2.2, 2.6, "#c7a989", r);
    for (const side of [-1, 1]) {
      g.beam(
        [side * 1.1, 15.2, 5.6],
        [side * 3.1, 20, 3.8],
        0.5,
        0.25,
        "#dbbc83",
      );
      g.beam([side * 2, 17, 5], [side * 4.5, 18.4, 5.3], 0.35, 0.1, "#e7d29d");
      for (const z of [-3.4, 3.2])
        g.beam(
          [side * 1.5, 7, z],
          [side * 1.8, 0.5, z + 0.7],
          0.85,
          0.4,
          "#785d51",
        );
    }
  } else {
    const cloak = "#ac714d";
    g.box(-1.22, 0, 0, 1.6, 4.3, 2.1, "#4b4546");
    g.box(1.22, 0, 0.2, 1.6, 4.3, 2.1, "#4b4546");
    g.beam([0, 2.2, 0], [0, 8.9, 0], 3.4, 2.3, cloak, 12);
    // Crossover collar and split skirt with a contrasting lining.
    g.quad(
      [-2.15, 9.6, 1.1],
      [-1.08, 9.7, 1.8],
      [1.5, 7.1, 2.15],
      [0.55, 7, 2.45],
      "#e4cc9e",
    );
    g.quad(
      [1.65, 8.85, 1.6],
      [2.15, 8.85, 1.35],
      [-0.45, 6.95, 2.56],
      [-0.88, 7.15, 2.45],
      "#ceb48e",
    );
    g.quad(
      [-0.8, 6.9, 2.46],
      [0.24, 6.9, 2.52],
      [-0.2, 2.5, 3.15],
      [-1.3, 2.5, 2.99],
      "#c9b797",
    );
    g.beam([0, 7.1, 0], [0, 8, 0], 2.75, 2.65, GOLD, 8);
    g.lump(0, 11.5, 0.15, 2.15, 2.55, 1.9, "#e2b995", r);
    g.lump(0, 13.2, -0.45, 2.2, 1.35, 2, "#494449", r);
    g.lump(0, 14.55, -0.95, 1.15, 1.05, 1.15, "#393d41", r);
    g.box(0, 13.63, -1.1, 3.5, 0.4, 0.45, GOLD);
    g.quad(
      [-2.03, 13.6, 0.85],
      [1.7, 13.55, 1.18],
      [0.52, 12.28, 1.96],
      [-1.71, 12.73, 1.65],
      "#484248",
    );
    g.beam([-1.65, 12.8, 0.8], [-1.74, 10.5, 0.77], 0.52, 0.22, "#493f42");
    g.beam([0, 13, -1.7], [0.83, 8.4, -2.25], 0.74, 0.27, "#4c4445");
    for (const side of [-1, 1])
      g.beam([side * 1.95, 8.9, 0], [side * 2.8, 5.8, 0.65], 1.25, 0.85, cloak);
    g.box(-0.83, 11.53, 1.87, 0.55, 0.29, 0.2, "#52463b");
    g.box(0.83, 11.53, 1.87, 0.55, 0.29, 0.2, "#52463b");
    g.beam([3.6, 0, 0.5], [3.8, 12.2, 0.4], 0.36, 0.28, "#644e39");
  }
  return g;
}
