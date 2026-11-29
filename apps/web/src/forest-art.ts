import {
  DoubleSide,
  ShaderMaterial,
  CanvasTexture,
  SRGBColorSpace,
  NearestFilter,
} from "three";
import { PaintMesh, random, type Point } from "./painted-mesh";
import { field } from "./state";
import { treeClip } from "./leaf-brushes";
import { windShader, type PlantWind } from "./plant-wind";
import { lampLight, type EnvironmentUniforms } from "./environment";
import type { GaussianSplat } from "./gaussian";
import { fireflySwarm } from "./fireflies";
import { groveArt, plantPatch } from "./vegetation";
import { treeSpecies, treeSites } from "./botany";
import { stream, trail, bridgeX, bridgeZ } from "./stream";
import { springRock } from "./creek-art";

const WOOD = "#815140",
  EAVE = "#354354",
  TILE = "#526d79",
  WALL = "#edcf9c",
  GOLD = "#d2a36b";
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
      ...(tree && { uRootPigment: { value: 1 } }),
      ...(wind && { breeze: wind.uniform }),
    },
    vertexShader:
      lampLight +
      (wind ? windShader : "") +
      (tree ? "uniform float uRootPigment;" : "") +
      `
    varying vec3 pos, norm, tint; varying float depth, lamp;
    void main(){vec4 wp=modelMatrix*vec4(position,1.); pos=wp.xyz; lamp=lamplight(pos);
      ${wind ? "float flex=windAt(wp.xz)*.036*position.y*position.y;wp.xz+=vec2(flex,.4*flex);" : ""}
      norm=normalize(mat3(modelMatrix)*normal); tint=color.rgb;
      ${tree ? "tint=mix(tint,vec3(.16,.21,.099),min(.92,color.a*uRootPigment));" : ""}
      vec4 view=viewMatrix*wp;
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
  const grove = groveArt(map, shadows);
  for (const [kind, x, z] of def.props) {
    if (kind === "lodge") {
      house(g, x, z, r, s);
      shadows.push({ x, z, r: 32, h: 31 });
    }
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
  for (let i = 0; i < 132; i++) {
    const x = 140 + r() * 370,
      z = trail(x) + (i % 2 ? 1 : -1) * (14 + r() * 16);
    if (Math.abs(x - stream(z)) < 12) continue;
    plantPatch(
      grasses,
      i % 7 === 0
        ? "bells"
        : i % 4 === 0
          ? "daisy"
          : i % 3 === 0
            ? "fern"
            : "sedge",
      x,
      z,
      r,
      5,
    );
  }
  // Split-rail bridge over the actual stream crossing.
  const bx = bridgeX,
    bz = bridgeZ;
  springRock(g, map, r);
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
  for (let i = 0; i < 680; i++) {
    const x = r() * 650,
      z = r() * 390;
    if (Math.abs(z - trail(x)) < 14 || Math.abs(x - stream(z)) < 12) continue;
    plantPatch(
      grasses,
      i % 9 === 0
        ? "fern"
        : i % 13 === 0
          ? "bells"
          : i % 11 === 0
            ? "daisy"
            : "sedge",
      x,
      z,
      r,
      3,
    );
  }
  for (let i = 0; i < 44; i++) {
    const z = r() * 384,
      x = stream(z) + (i % 2 ? 1 : -1) * (10 + r() * 4);
    if (Math.abs(z - trail(x)) > 12) plantPatch(grasses, "reed", x, z, r, 4);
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
    ...grove,
    grasses,
    fireLights,
    lamps: s,
    mist,
    fireflies: fireflySwarm(map),
    shadows,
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
  ribbon(stream, true, 9.2, "#9ea690");
  ribbon(stream, true, 6, "#718c83");
  // Dark rim and pale facet make refracted pebbles legible through the shallows.
  for (let i = 0; i < 2200; i++) {
    const z = r() * 576 - 96,
      x = stream(z) + (r() - 0.5) * 18,
      span = 0.6 + r() * 2.1;
    g.fillStyle = i % 3 ? "#647a70" : "#b8b99a";
    g.fillRect(Math.round(x), Math.round(z), span, 1.2);
    if (i % 3 === 0) {
      g.fillStyle = "#d1c6a2";
      g.fillRect(Math.round(x), Math.round(z) - 1, span * 0.7, 1);
    }
  }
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
  for (const [x, z, base, species, growth] of treeSites[map]) {
    const radius = ((base * growth) / 100) * treeSpecies[species].crown;
    const contact = g.createRadialGradient(x, z, 1, x, z, radius);
    contact.addColorStop(0, "#394f41a0");
    contact.addColorStop(1, "#394f4100");
    g.fillStyle = contact;
    g.fillRect(x - radius, z - radius, 2 * radius, 2 * radius);
    for (let i = 0; i < 18; i++) {
      const a = r() * 6.28,
        dist = Math.sqrt(r()) * radius;
      g.fillStyle = species === "blossom" ? "#e7b5b787" : "#98835181";
      g.fillRect(
        x + Math.cos(a) * dist,
        z + Math.sin(a) * dist,
        1 + r(),
        0.7 + r() * 0.5,
      );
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
