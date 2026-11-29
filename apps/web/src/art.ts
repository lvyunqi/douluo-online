// Rasterize each original motif once. The world renderer only blits cached pixels.
import { stream, bankWidth, onBridge } from "./stream";
import {
  treeIds,
  treeSpecies,
  herbs,
  type HerbId,
  type TreeSpecies,
} from "./botany";
export type Surface = HTMLCanvasElement;
export function surface(w: number, h: number): Surface {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}
type Ctx = CanvasRenderingContext2D;
function ink(c: Surface) {
  const g = c.getContext("2d")!;
  g.imageSmoothingEnabled = false;
  return g;
}
function rect(
  g: Ctx,
  color: string,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  g.fillStyle = color;
  g.fillRect(x | 0, y | 0, w, h);
}
function poly(g: Ctx, color: string, points: number[][]) {
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) g.lineTo(points[i][0], points[i][1]);
  g.closePath();
  g.fill();
}
function oval(
  g: Ctx,
  color: string,
  x: number,
  y: number,
  rx: number,
  ry: number,
) {
  g.fillStyle = color;
  for (let j = -ry; j <= ry; j++) {
    const w = Math.round(rx * Math.sqrt(Math.max(0, 1 - (j * j) / (ry * ry))));
    g.fillRect(Math.round(x - w), Math.round(y + j), w * 2 + 1, 1);
  }
}
function rng(seed: number) {
  let s = seed | 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) | 0;
    return (s >>> 0) / 4294967296;
  };
}
export interface Sprite {
  img: Surface;
  ox: number;
  oy: number;
}
function tree(seed: number, s: TreeSpecies): Sprite {
  const img = surface(84, 84),
    g = ink(img),
    r = rng(seed);
  const colors = s.leaf;
  oval(g, "#263e34", 39, 77, 13, 4);
  poly(g, s.bark, [
    [32, 78],
    [38, 69],
    [39, 39],
    [46, 37],
    [45, 65],
    [52, 76],
    [45, 75],
    [40, 72],
  ]);
  rect(g, s.wood, 41, 52, 3, 19);
  poly(g, s.bark, [
    [41, 60],
    [24, 43],
    [27, 40],
    [42, 51],
    [55, 37],
    [58, 38],
  ]);
  const crowns = [
    [20, 42, 16, 12],
    [61, 42, 18, 13],
    [40, 45, 26, 15],
    [23, 29, 19, 15],
    [57, 29, 21, 16],
    [41, 16, 19, 14],
  ];
  for (const [cx, cy, cw, h] of crowns) {
    const spread = Math.min(1.05, s.crown / 0.35);
    const x = 41 + (cx - 41) * spread + Math.floor(r() * 9) - 4,
      y = cy + Math.floor(r() * 7) - 3,
      w = cw * spread + Math.floor(r() * 4) - 2;
    oval(g, colors[0], x, y + 3, w, h);
    oval(g, colors[1], x, y, w, h);
    oval(g, colors[2], x - 2, y - 3, w - 2, h - 3);
    for (let i = 0; i < 85; i++) {
      const dx = (r() * 2 - 1) * w,
        dy = (r() * 2 - 1) * h;
      if ((dx * dx) / (w * w) + (dy * dy) / (h * h) > 0.86) continue;
      const shade = Math.max(
        1,
        Math.min(4, Math.floor(3.4 - dy / h - (dx / w) * 0.65 + r() * 1.5)),
      );
      const sx = (x + dx) | 0,
        sy = (y + dy) | 0;
      rect(g, colors[shade], sx, sy, 2 + Math.floor(r() * 5), 2);
      rect(g, colors[shade], sx + 1, sy - 1, 2, 1);
    }
  }
  return { img, ox: 42, oy: 78 };
}
function pine(seed: number, s: TreeSpecies): Sprite {
  const img = surface(70, 90),
    g = ink(img),
    r = rng(seed);
  const ramp = s.leaf;
  oval(g, "#354c3e", 31, 84, 12, 3);
  rect(g, s.bark, 32, 55, 6, 29);
  rect(g, s.wood, 35, 71, 2, 12);
  for (let l = 0; l < 5; l++) {
    const y = 75 - l * 13,
      w = (28 - l * 5) * (s.form === "spire" ? 0.81 : 1.08),
      rise = s.form === "tier" ? 24 : 36,
      cx = 34 + (s.form === "tier" ? Math.sin(l * 1.4) * 3 : l % 2);
    poly(g, ramp[0], [
      [cx, y - rise],
      [cx + w - 5, y - 9],
      [cx + w + 3, y - 3],
      [cx + w - 3, y - 2],
      [cx + w, y],
      [cx + 4, y + 3],
      [cx - 6, y],
      [cx - w + 3, y + 3],
      [cx - w, y - 3],
    ]);
    poly(g, ramp[1], [
      [cx, y - rise + 5],
      [cx + 9, y - 6],
      [cx - 2, y - 4],
      [cx - w + 2, y - 1],
    ]);
    for (let j = 0; j < 15; j++) {
      const dy = r() * 20,
        dx = r() * (w * 0.68) * (dy / 20);
      rect(
        g,
        j % 4 ? ramp[2] : ramp[3],
        cx - dx - 4,
        y - 23 + dy,
        (2 + r() * 4) | 0,
        1,
      );
    }
  }
  return { img, ox: 35, oy: 84 };
}
function lodge(): Sprite {
  const img = surface(112, 86),
    g = ink(img);
  oval(g, "#3c4939", 54, 78, 48, 5);
  for (let i = 0; i < 3; i++)
    rect(
      g,
      ["#615747", "#938067", "#b39c79"][i],
      12 + i * 3,
      77 - i * 3,
      87 - i * 6,
      3,
    );
  rect(g, "#514538", 21, 37, 66, 34);
  rect(g, "#bb9665", 25, 43, 57, 25);
  for (const x of [23, 36, 61, 80]) {
    rect(g, "#594433", x, 40, 5, 32);
    rect(g, "#aa7850", x + 1, 42, 1, 29);
  }
  rect(g, "#283e38", 41, 49, 19, 22);
  rect(g, "#e2bd79", 66, 49, 11, 13);
  for (let x = 67; x < 78; x += 4) rect(g, "#624633", x, 49, 1, 13);
  rect(g, "#664939", 66, 54, 12, 2);
  rect(g, "#745842", 21, 66, 65, 3);
  const roof = [
    [3, 42],
    [12, 40],
    [23, 33],
    [36, 18],
    [53, 12],
    [74, 18],
    [86, 33],
    [98, 39],
    [108, 36],
    [105, 43],
    [91, 47],
    [20, 47],
    [8, 46],
  ];
  poly(g, "#283a35", roof);
  poly(g, "#596253", [
    [7, 41],
    [18, 37],
    [35, 20],
    [53, 14],
    [75, 21],
    [88, 36],
    [102, 41],
    [88, 43],
    [22, 43],
  ]);
  for (let i = 0; i < 17; i++) {
    const x = 16 + i * 5;
    poly(g, i % 3 === 0 ? "#929078" : "#737665", [
      [45 + (x - 45) * 0.43, 21],
      [48 + (x - 45) * 0.43, 21],
      [x + 3, 42],
      [x, 42],
    ]);
  }
  poly(g, "#c0aa76", [
    [4, 39],
    [18, 39],
    [48, 14],
    [55, 11],
    [72, 14],
    [80, 21],
    [68, 17],
    [52, 16],
    [22, 42],
    [9, 43],
  ]);
  rect(g, "#423e33", 17, 44, 76, 3);
  rect(g, "#6f5239", 89, 46, 1, 6);
  oval(g, "#a44d36", 90, 55, 4, 5);
  rect(g, "#ecba71", 89, 51, 2, 7);
  rect(g, "#c68d55", 90, 61, 1, 3);
  rect(g, "#73563e", 26, 45, 10, 14);
  rect(g, "#d2af73", 30, 48, 2, 8);
  return { img, ox: 55, oy: 75 };
}
function motif(kind: string): Sprite {
  if (kind === "lodge") return lodge();
  const img = surface(50, 54),
    g = ink(img),
    x = 24,
    y = 47;
  oval(g, "#33483c", x, y, kind === "ruin" ? 19 : 8, 3);
  if (kind === "stone" || kind === "ruin") {
    const w = kind === "ruin" ? 17 : 10,
      h = kind === "ruin" ? 29 : 9;
    poly(g, "#485c56", [
      [x - w, y],
      [x - w + 3, y - h],
      [x + w - 4, y - h - 2],
      [x + w, y - 4],
      [x + 6, y + 2],
    ]);
    poly(g, "#849181", [
      [x - w + 3, y - h],
      [x + 3, y - h - 3],
      [x + w - 4, y - h - 2],
      [x + 6, y - h + 3],
      [x - w, y - h + 6],
    ]);
    rect(g, "#617669", x - w + 3, y - h + 7, w, 2);
    rect(g, "#92a578", x - w, y - 2, 10, 2);
    if (kind === "ruin") {
      rect(g, "#a5a679", x - 3, y - 19, 2, 12);
      rect(g, "#a5a679", x - 5, y - 15, 6, 2);
    }
  } else if (kind === "lamp") {
    rect(g, "#484335", x - 2, y - 29, 4, 28);
    rect(g, "#9b8052", x - 1, y - 25, 1, 24);
    rect(g, "#443f34", x - 6, y - 32, 13, 3);
    rect(g, "#483b2e", x - 4, y - 28, 9, 12);
    rect(g, "#f1bd67", x - 3, y - 27, 7, 8);
    rect(g, "#ffe5a1", x - 1, y - 26, 2, 6);
  } else if (kind === "fire") {
    oval(g, "#5b5040", x, y, 9, 3);
    oval(g, "#9d7751", x, y - 2, 6, 2);
    rect(g, "#624534", x - 4, y - 3, 8, 2);
  } else if (kind === "gate") {
    for (const dx of [-14, 14]) {
      rect(g, "#514b3a", x + dx - 2, y - 32, 5, 33);
      rect(g, "#99815a", x + dx - 1, y - 29, 1, 29);
    }
    rect(g, "#63513b", x - 19, y - 32, 39, 4);
    rect(g, "#b29a63", x - 20, y - 34, 41, 2);
    rect(g, "#714b38", x - 8, y - 28, 16, 5);
    rect(g, "#d6bc82", x - 5, y - 26, 10, 1);
  }
  return { img, ox: x, oy: y };
}
const HUMANOID = [
  "       hh       ",
  "     hhhhhd     ",
  "    dhhhhhd     ",
  "    dhhllhhd    ",
  "     hssssl     ",
  "     ssdsd      ",
  "      sss       ",
  "    bbggbb      ",
  "   bgcggccb     ",
  "   bcgggccb     ",
  "  sbcgllgcs     ",
  "  s cgggg s     ",
  "    cggggc      ",
  "    clgglc      ",
  "    cclcc       ",
  "     d dd       ",
  "     d  d       ",
  "    dd  dd      ",
];
const DEER = [
  "   a        a       ",
  "   aa      aa       ",
  "  a aa    aa a      ",
  "     aa  aa         ",
  "     ww  ww         ",
  "      hhhhe         ",
  "     hcccch   w     ",
  "     hcscch  ww     ",
  "      hhhheeww      ",
  "       eeeeeeh      ",
  "       ecssccch     ",
  "       eccccceh     ",
  "       ee e eeh     ",
  "       ee   ee      ",
  "       d     d      ",
  "      dd    dd      ",
];
function actor(kind: string): Sprite {
  const isDeer = kind === "beast",
    img = surface(25, 23),
    g = ink(img);
  const palette: Record<string, string> = {
    h: isDeer ? "#84604c" : "#353937",
    d: "#303c37",
    l: "#b48b64",
    s: "#e2bc8b",
    b: "#344e46",
    g: kind === "guide" ? "#995c40" : "#628c83",
    c: kind === "guide" ? "#c19055" : "#a4b8a0",
    a: "#dfbe79",
    w: "#c9aa78",
    e: "#664e46",
  };
  const data = isDeer ? DEER : HUMANOID;
  for (let y = 0; y < data.length; y++)
    for (let x = 0; x < data[y].length; x++) {
      const color = palette[data[y][x]];
      if (color) rect(g, color, x + 2, y + 2, 1, 1);
    }
  return { img, ox: isDeer ? 12 : 10, oy: isDeer ? 17 : 19 };
}
export class Atlas {
  readonly sprites = new Map<string, Sprite>();
  constructor() {
    for (const id of ["stone", "lamp", "fire", "lodge", "ruin", "gate"])
      this.sprites.set(id, motif(id));
    for (const id of ["guide", "beast"]) this.sprites.set(id, actor(id));
    for (const [i, id] of treeIds.entries()) {
      const species = treeSpecies[id];
      this.sprites.set(
        id,
        (species.form === "round" ? tree : pine)(919 + i * 61, species),
      );
    }
    for (const id of Object.keys(herbs) as HerbId[])
      this.sprites.set(id, herbSprite(id));
  }
  draw(
    g: Ctx,
    key: string,
    x: number,
    y: number,
    flip = false,
    scaleX = 1,
    scaleY = 1,
  ) {
    const s = this.sprites.get(key)!;
    if (flip) {
      g.save();
      g.translate(Math.round(x), Math.round(y));
      g.scale(-1, 1);
      g.drawImage(s.img, -s.ox, -s.oy);
      g.restore();
    } else
      g.drawImage(
        s.img,
        Math.round(x - s.ox * scaleX),
        Math.round(y - s.oy * scaleY),
        s.img.width * scaleX,
        s.img.height * scaleY,
      );
  }
}
function herbSprite(id: HerbId): Sprite {
  const img = surface(26, 26),
    g = ink(img),
    s = herbs[id],
    r = rng(381);
  for (let j = 0; j < 5; j++) {
    const x = 4 + j * 4,
      top = 22 - s.height * (1.65 + r() * 0.75),
      lean = 2 * r() - 1;
    poly(g, s.leaf, [
      [12, 24],
      [x, top],
      [x + lean * 2 + 1, top + 6],
    ]);
    if (id === "fern")
      for (let y = top + 2; y < 21; y += 3) {
        poly(g, s.tip, [
          [x, y],
          [x - 3, y - 2],
          [x + 1, y + 2],
        ]);
        poly(g, s.leaf, [
          [x, y + 1],
          [x + 3, y - 1],
          [x, y + 3],
        ]);
      }
    if (id === "reed") rect(g, s.tip, x - 1, top - 3, 2, 5);
    if (id === "daisy") {
      rect(g, s.tip, x - 2, top, 5, 1);
      rect(g, s.tip, x - 1, top - 1, 3, 3);
      rect(g, "#deac50", x, top, 1, 1);
    }
    if (id === "bells")
      for (let k = 0; k < 3; k++)
        rect(g, s.tip, x + (k % 2) - 1, top + k * 2 - 2, 2, 2);
  }
  return { img, ox: 13, oy: 24 };
}
export function groundChunk(
  map: number,
  left: number,
  top: number,
  w: number,
  h: number,
  seed: number,
  atlas: Atlas,
): Surface {
  const img = surface(w, h),
    g = ink(img),
    data = g.createImageData(w, h),
    pixels = data.data;
  const colors = map
    ? [
        "44644d",
        "4e7154",
        "5b8059",
        "689060",
        "9b906a",
        "b1a57a",
        "4e8179",
        "72a69a",
      ]
    : [
        "637c4e",
        "6e8751",
        "819759",
        "94a962",
        "a79666",
        "bfaa77",
        "52867b",
        "77aa9a",
      ];
  const rgb = colors.map((v) => parseInt(v, 16));
  for (let y = 0; y < h; y++) {
    const wy = top + y,
      creek = stream(wy),
      widthAtRow = bankWidth(wy);
    for (let x = 0; x < w; x++) {
      const wx = x + left,
        hash = (Math.imul(wx + seed, 6733) ^ Math.imul(wy + seed, 15473)) >>> 0;
      const trail = 201 + Math.sin(wx / 66) * 12;
      const light =
        Math.sin(wx / 37 + wy / 49) * 0.6 + Math.cos(wx / 63 - wy / 27) * 0.5;
      let band = light > 0.77 ? 3 : light > 0.1 ? 2 : light > -0.66 ? 1 : 0;
      if (Math.abs(wy - trail) < 12 + 3 * Math.sin(wx / 17) + (hash % 4))
        band = hash % 13 === 0 ? 4 : 5;
      const bank = widthAtRow - Math.abs(wx - creek);
      if (bank > 0 && !onBridge(wx, wy))
        band = bank < 3 || hash % 53 < 3 ? 7 : 6;
      const color = rgb[band],
        i = (y * w + x) * 4;
      pixels[i] = color >> 16;
      pixels[i + 1] = (color >> 8) & 255;
      pixels[i + 2] = color & 255;
      if (band === 6 || band === 7) {
        const depth = Math.min(1, bank / 8);
        pixels[i] -= depth * 24;
        pixels[i + 1] -= depth * 14;
        pixels[i + 2] += depth * 3;
      }
      pixels[i + 3] = 255;
    }
  }
  g.putImageData(data, 0, 0);
  const r = rng(seed + left * 147 + top * 283);
  for (let i = 0; i < (w * h) / 37; i++) {
    const x = (r() * w) | 0,
      y = (r() * h) | 0,
      wx = x + left,
      wy = y + top;
    if (Math.abs(wx - stream(wy)) < 11) {
      if (r() < 0.25) rect(g, "#95b5a2", x, y, 4, 1);
      continue;
    }
    if (Math.abs(wy - 201 - Math.sin(wx / 66) * 12) < 17) {
      if (r() < 0.26) rect(g, "#ac9e74", x, y, 2, 1);
      continue;
    }
    if (i % 19 === 0) {
      const bank = Math.abs(wx - stream(wy));
      const id =
        bank < 18
          ? "reed"
          : i % 3 === 0
            ? "daisy"
            : i % 3 === 1
              ? "bells"
              : "fern";
      atlas.draw(g, id, x, y, false, 0.56, 0.56);
      continue;
    }
    const c = r() < 0.5 ? "#708b54" : "#a0ae6e";
    rect(g, c, x, y, 2, 1);
    rect(g, c, x + 1, y - 1, 1, 1);
    if (r() < 0.07) {
      rect(g, "#dcc692", x, y - 2, 2, 1);
      rect(g, "#caa17d", x - 1, y - 1, 1, 1);
    }
  }
  return img;
}
