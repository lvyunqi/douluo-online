import * as T from "three";
import { flat, hookMaterial } from "../../reference/majo-world/core/mats.js";

const districts = {
  old: { walls: [0xe3cfaa, 0xc9b39a, 0xdbb487, 0xd2ac91], roofs: [0x935743, 0xa76449, 0x725766], trim: 0x614337 },
  market: { walls: [0xebd8ab, 0xead1a4, 0xd6b38e, 0xdfb6a1], roofs: [0x9a5d42, 0x68614f, 0xa77543], trim: 0x76463b },
  lakeside: { walls: [0xe5dcc1, 0xdccdb4, 0xcccebb], roofs: [0x38646b, 0x4a7473, 0x527572], trim: 0x4e5d4f },
  academy: { walls: [0xeee0c1, 0xe2dcc7, 0xe2c9a9], roofs: [0x3c5762, 0x408080, 0x4a6778], trim: 0x884e3c },
  outer: { walls: [0xc6b8a3, 0xd9c9ae, 0xb1ada3, 0xb6aa9b, 0xcec6b6, 0xc6ad97],
    roofs: [0x4b5660, 0x435661, 0x54535d, 0x6f5350, 0x596568], trim: 0xdfcfb1 },
};
const wallStone = 0xb1aa98;
const wallTrim = 0xc9bca2;
const plinth = 0x8e8778;
const darkGlass = 0x284549;
const litGlass = 0x756248;
const brass = 0xc09857;
const awnings = [0xac5546, 0x587f70, 0xc49554, 0x5c7888];
const cellSize = 148;
const westernStone = [0xd8c39d, 0xcbaf91, 0xbe927c, 0xc6b8a0];
const westernTile = [0x91553c, 0xa16d48, 0x6d5552, 0x7c4e45];
const stoneFamilies = {
  gabled: { wallRatio: 0.64, wall: westernStone, roof: westernTile, trim: 0xd3ba91 },
  stepped: { wallRatio: 0.71, wall: [0xb8876c, 0xccab8d, 0xc6ae94, 0xd3c4a6],
    roof: [0x775044, 0x604d48, 0x644c53], trim: 0xe0c5a0 },
  mansard: { wallRatio: 0.74, wall: [0xc4b8a3, 0xd8c8ae, 0xa9afa9, 0xc9beb1],
    roof: [0x454c59, 0x3d505f, 0x56636e], trim: 0xe0d2b7 },
  workshop: { wallRatio: 0.72, wall: [0xb59b7f, 0xad8b76, 0xb5afa0, 0xc8b49a],
    roof: [0x655248, 0x4d5659, 0x856353], trim: 0xcdbaa1 },
  parapet: { wallRatio: 0.91, wall: [0xd9cdb5, 0xd4c5aa, 0xbbc0b5, 0xc3b69d],
    roof: [0x627674, 0x576e72, 0x72796a], trim: 0xe6dabb },
};
const westernFamilies = ["gabled", "stepped", "gabled", "mansard", "stepped"];
const southernFamilies = ["mansard", "workshop", "gabled", "mansard", "parapet"];
const easternFamilies = ["parapet", "mansard", "stepped", "parapet", "workshop"];
const marblePalette = { wall: [0xfffdf8], roof: [0x647781, 0x566c73], trim: 0xe8dcc9 };

function lotSeed({ x, z }) {
  const key = Math.imul(Math.round(x * 10), 1597334677) ^ Math.imul(Math.round(z * 10), 3812015801);
  return Math.imul(key ^ key >>> 16, 0x7feb352d) >>> 0;
}

export function shrekHouseFamily(model) {
  if (model.style === "tower" || model.style === "gate" || model.style === "hall" || model.style === "pavilion") return model.style;
  if (model.district !== "outer") return model.district;
  const families = model.z < 790 && model.x > 1980 ? easternFamilies : model.x < 1010 ? westernFamilies : southernFamilies;
  return families[lotSeed(model) % families.length];
}

function usesMarble({ x, z }, seed) {
  return x > 2073 || (z > 810 && x > 1100 && ((seed >>> 6) % 3 === 0 || (x > 1220 && x < 1255)));
}

function roofGeometry(hip, profileType = "curved") {
  const points = [], uv = [], indices = [];
  const eave = [0, 0.5, 0.5], ridge = [1, 0.009, hip ? 0.30 : 0.5];
  const profile = profileType === "pitched" ? [eave, ridge] : profileType === "mansard"
    ? [eave, [0.68, 0.35, 0.35], ridge] : [eave, [0.18, 0.37, hip ? 0.44 : 0.5],
    [0.53, 0.19, hip ? 0.38 : 0.5], ridge];
  for (const [height, x, z] of profile) {
    points.push(-x, height, -z, -x, height, z, x, height, z, x, height, -z);
    uv.push(0, height, 1, height, 0, height, 1, height);
  }
  for (let tier = 0; tier < profile.length - 1; tier++) for (let i = 0; i < 4; i++) {
    const a = tier * 4 + i, b = tier * 4 + (i + 1) % 4;
    indices.push(a, b, a + 4, b, b + 4, a + 4);
  }
  const cap = (profile.length - 1) * 4;
  indices.push(cap, cap + 1, cap + 2, cap, cap + 2, cap + 3);
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function gateArch() {
  const shape = new T.Shape();
  shape.moveTo(-0.5, 1);
  shape.lineTo(-0.5, 0);
  shape.lineTo(-0.34, 0);
  shape.lineTo(-0.34, 0.40);
  shape.bezierCurveTo(-0.34, 0.80, 0.34, 0.80, 0.34, 0.40);
  shape.lineTo(0.34, 0);
  shape.lineTo(0.5, 0);
  shape.lineTo(0.5, 1);
  shape.closePath();
  return new T.ExtrudeGeometry(shape, { bevelEnabled: false, depth: 1, curveSegments: 12 }).translate(0, 0, -0.5);
}

function windowArch() {
  const shape = new T.Shape();
  shape.moveTo(-0.5, 0);
  shape.lineTo(0.5, 0);
  shape.lineTo(0.5, 0.72);
  shape.quadraticCurveTo(0.5, 1, 0, 1);
  shape.quadraticCurveTo(-0.5, 1, -0.5, 0.72);
  shape.closePath();
  return new T.ShapeGeometry(shape, 4);
}

function gableStone(stepped = false) {
  const shape = new T.Shape();
  if (stepped) {
    const steps = [[-0.5, 0], [-0.5, .22], [-.36, .22], [-.36, .48], [-.22, .48], [-.22, .74], [-.09, .74], [-.09, 1]];
    shape.moveTo(...steps[0]);
    for (const [x, y] of steps.slice(1)) shape.lineTo(x, y);
    for (const [x, y] of steps.slice().reverse()) shape.lineTo(-x, y);
  } else {
    shape.moveTo(-0.47, 0);
    shape.lineTo(0.47, 0);
    shape.lineTo(0, 0.98);
  }
  shape.closePath();
  const geometry = stepped
    ? new T.ExtrudeGeometry(shape, { depth: .30, bevelEnabled: false }).translate(0, 0, -.15)
    : new T.ShapeGeometry(shape);
  const uv = geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) + 0.5, uv.getY(i) * 0.50);
  return geometry;
}

let ashlar;
function ashlarMaterial() {
  if (ashlar) return ashlar;
  const size = 256, data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const course = (y + 0.5 + Math.sin(x * 0.21) * 0.33) * 16 / size;
    const row = Math.floor(course);
    const brick = (x + 0.5 + Math.sin(y * 0.4) * 0.4) * 13 / size + 0.48 * (row % 2);
    const column = Math.floor(brick);
    const u = brick - column, v = course - row;
    const edge = Math.min(u * size / 13, (1 - u) * size / 13, v * size / 16, (1 - v) * size / 16);
    const joint = T.MathUtils.smoothstep(edge, 0.30, 1.65);
    const tone = 230 + (Math.imul(37 * column + 71 * row, 2654435761) >>> 27) * 0.79;
    const value = Math.round(T.MathUtils.lerp(180, tone, joint));
    const i = (y * size + x) * 4;
    data[i] = data[i + 1] = data[i + 2] = value;
    data[i + 3] = 255;
  }
  const map = new T.DataTexture(data, size, size);
  map.minFilter = T.LinearMipmapLinearFilter;
  map.magFilter = T.LinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  ashlar = new T.MeshLambertMaterial({ map, flatShading: true });
  ashlar.userData = { shared: true, surface: "stone" };
  return hookMaterial(ashlar);
}

let marble;
function marbleMaterial() {
  if (marble) return marble;
  const size = 128, data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / (size - 1), v = y / (size - 1);
    const bend = Math.sin(v * 13 + u * 5) * .09 + Math.sin(u * 26 - v * 21) * .025;
    const streak = Math.abs(Math.sin((u + v * .74 + bend) * Math.PI * 3.1));
    const veins = (1 - T.MathUtils.smoothstep(streak, .02, .14)) * (.55 + .45 * Math.sin(u * 8 - v * 9) ** 2);
    const cloud = Math.sin(u * 10 + v * 14) * Math.sin(v * 6 - u * 11);
    const value = Math.round(247 + cloud * 3 - veins * 29);
    const offset = (y * size + x) * 4;
    data[offset] = value;
    data[offset + 1] = value - 1;
    data[offset + 2] = value - 4;
    data[offset + 3] = 255;
  }
  const map = new T.DataTexture(data, size, size);
  map.colorSpace = T.SRGBColorSpace;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.magFilter = T.LinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  marble = new T.MeshLambertMaterial({ map });
  marble.userData = { shared: true, surface: "stone", look: { detail: .10, spec: .14 } };
  return hookMaterial(marble);
}

export function createShrekArchitecture(layout, heightAt, { mobile = false } = {}) {
  const root = new T.Group();
  root.name = "史莱克城街区与城墙";
  const box = new T.BoxGeometry();
  const geom = { body: box, masonry: box, ashlar: box, wood: box, glass: box, cloth: box, accent: box,
    marbleWall: box, marbleColumn: new T.CylinderGeometry(.44, .5, 1, mobile ? 8 : 12),
    gable: roofGeometry(false), hip: roofGeometry(true), slateGable: roofGeometry(false, "pitched"),
    slateHip: roofGeometry(true, "pitched"), mansard: roofGeometry(true, "mansard"),
    spire: new T.ConeGeometry(0.66, 1, 8).translate(0, 0.5, 0),
    arch: gateArch(), gableStone: gableStone(), steppedStone: gableStone(true), archTrim: windowArch() };
  geom.archPane = geom.archTrim;
  const mats = { body: flat(0xffffff, { surface: "plaster" }), masonry: flat(0xffffff, { surface: "stone" }),
    wood: flat(0xffffff, { surface: "wood" }), glass: flat(0xffffff, { surface: "none", look: { spec: 0.6 } }),
    cloth: flat(0xffffff, { surface: "cloth" }), accent: flat(0xffffff, { surface: "metal" }) };
  const roofMat = flat(0xffffff, { surface: "tile" });
  const ashlarMat = ashlarMaterial();
  const materialFor = { ...mats, gable: roofMat, hip: roofMat, spire: roofMat, arch: mats.masonry,
    slateGable: roofMat, slateHip: roofMat, mansard: roofMat, ashlar: ashlarMat,
    gableStone: ashlarMat, steppedStone: ashlarMat, archTrim: mats.masonry,
    archPane: mats.glass };
  const cells = new Map();
  const outerBatches = new Map();
  let marbleBuildings = 0;

  function partsFor(model) {
    const { x, z, yaw, w, d, base } = model;
    const ix = Math.floor(x / cellSize), iz = Math.floor(z / cellSize), id = `${ix},${iz}`;
    const c = Math.cos(yaw), s = Math.sin(yaw), y = base ?? heightAt(x, z);
    if (!cells.has(id)) cells.set(id, { x: (ix + 0.5) * cellSize, y, z: (iz + 0.5) * cellSize,
      main: new Map(), near: new Map() });
    const cell = cells.get(id);
    let main = cell.main;
    if (model.district === "outer") {
      const outerId = `${Math.floor(ix / 2)},${Math.floor(iz / 2)}`;
      if (!outerBatches.has(outerId)) outerBatches.set(outerId, new Map());
      main = outerBatches.get(outerId);
    }
    const grade = Math.min(y, ...[-1, 1].flatMap(side => [-1, 1].map(face => heightAt(
      x + c * w * side / 2 + s * d * face / 2, z - s * w * side / 2 + c * d * face / 2))));
    return {
      grade: y - grade,
      part(kind, color, lx, ly, lz, width, height, depth, detail = false, turn = 0, tilt = 0, roll = 0) {
        const parts = detail ? cell.near : main;
        if (!parts.has(kind)) parts.set(kind, []);
        parts.get(kind).push({ x: x + c * lx + s * lz, y: y + ly, z: z - s * lx + c * lz,
          w: width, h: height, d: depth, yaw: yaw + turn, tilt, roll, color });
      },
    };
  }

  function roof(add, type, color, trim, floor, w, h, d) {
    add(type, color, 0, floor, 0, w, h, d);
    if (type === "spire") {
      add("accent", brass, 0, floor + h, 0, 0.55, 1.7, 0.55);
      return;
    }
    add("wood", trim, 0, floor - 0.06, 0, w, 0.21, d);
    const ridgeLength = type === "hip" || type === "slateHip" ? 0.61 : 1.015;
    add("accent", trim, 0, floor + h, 0, 0.26, 0.24, d * ridgeLength);
  }

  function windows(add, w, d, wallH, trim, market, hall, index) {
    const bays = hall ? 5 : Math.max(2, Math.floor(w / 3.9)), stories = Math.max(1, Math.floor(wallH / 3.0));
    for (const side of [-1, 1]) for (let storey = 0; storey < stories; storey++) {
      const y = (storey + 0.52) * wallH / stories;
      for (let i = 0; i < bays; i++) {
        if (side === 1 && !storey && i === Math.floor(bays / 2)) continue;
        const x = ((i + 0.5) / bays - 0.5) * w * 0.86;
        const zw = side * (d * 0.5 + 0.08);
        const ww = storey === 0 && market ? 1.56 : hall ? 1.35 : 0.93;
        const hw = hall ? 1.48 : 1.12;
        add("wood", trim, x, y, zw, ww + 0.30, hw + 0.27, 0.18, true);
        add("glass", (i + storey + index) % 7 ? darkGlass : litGlass, x, y, zw + side * 0.11, ww, hw, 0.045, true);
        if (!mobile || hall) {
          add("wood", trim, x, y, zw + side * 0.15, 0.075, hw, 0.085, true);
          add("masonry", wallTrim, x, y - hw / 2 - 0.1, zw, ww + 0.33, 0.18, 0.29, true);
        }
      }
    }
    for (const side of [-1, 1]) for (const z of [-0.24 * d, 0.24 * d]) {
      add("wood", trim, side * (w / 2 + 0.045), wallH * 0.67, z, 1.15, 1.46, 0.17, true, Math.PI / 2);
      add("glass", darkGlass, side * (w / 2 + 0.15), wallH * 0.67, z, 0.91, 1.20, 0.065, true, Math.PI / 2);
    }
  }

  function home(model, index) {
    const { w, d, height, style, district } = model;
    const { part: add, grade } = partsFor(model), palette = districts[district];
    const tone = palette.walls[index % palette.walls.length];
    const tile = palette.roofs[(index * 7 + 1) % palette.roofs.length], trim = palette.trim;
    const hall = style === "hall", market = style === "shop", open = style === "pavilion";
    const lake = district === "lakeside", old = district === "old" && !hall;
    const timberGable = old && lotSeed(model) % 4 < 2;
    const hip = district === "academy" || lake || market || (!old && index % 3 === 1);
    const rise = height * (hall || open ? 0.29 : timberGable ? .41 : market ? .22 : lake ? .31 : .25 + (index % 4) * .025);
    const wallH = height - rise;
    const baseH = 0.57 + grade;
    add("masonry", plinth, 0, 0.30 - baseH / 2, 0, w + 0.20, baseH, d + 0.20);
    if (open) {
      for (const x of [-w * 0.33, w * 0.33]) for (const z of [-d * 0.33, d * 0.33]) {
        add("wood", trim, x, wallH / 2, z, 0.42, wallH, 0.42);
        add("masonry", wallTrim, x, 0.34, z, 0.80, 0.68, 0.80);
      }
    } else {
      add(lake ? "ashlar" : "body", tone, 0, wallH / 2, 0, w, wallH, d);
      add("wood", trim, 0, wallH * 0.52, 0, w + 0.12, hall ? 0.32 : 0.17, d + 0.14);
      add("wood", trim, 0, 1.4, d / 2 + 0.065, hall ? 3.5 : market ? 1.65 : 1.2, 2.8, 0.18, true);
      add("masonry", wallTrim, 0, 0.12, d / 2 + 0.31, hall ? 6.4 : 2.2, 0.24, 0.73, true);
      windows(add, w, d, wallH, trim, market, hall, index);
    }
    const overhang = hall || open ? 2.4 : lake ? 1.65 : 1.04;
    const roofType = timberGable ? "slateGable" : hip || open ? "hip" : "gable";
    roof(add, roofType, tile, trim, wallH, w + overhang, rise, d + overhang);
    if (timberGable) {
      for (const side of [-1, 1]) {
        const z = side * (d + overhang) / 2;
        add("gableStone", tone, 0, wallH, z + side * .025, w + overhang, rise, 1, false, side > 0 ? 0 : Math.PI);
        add("wood", trim, 0, wallH + .11, z, w * .91, .23, .14);
        add("wood", trim, 0, wallH + rise * .45, z + side * .08, .24, rise * .89, .15);
        for (const brace of [-1, 1]) {
          add("wood", trim, brace * w * .21, wallH + rise * .22, z + side * .08, .19,
            Math.hypot(w * .31, rise * .41), .14, false, 0, 0, brace * Math.atan2(w * .31, rise * .41));
        }
      }
    }
    if (lake && index % 3 !== 0) {
      roof(add, "slateHip", tile, wallTrim, wallH * .64, w + 1.5, rise * .26, d + 1.8);
      add("masonry", wallTrim, 0, .42, d / 2, w * .82, .32, .86);
    }
    if (hall) {
      roof(add, "hip", tile, trim, wallH * 0.63, w + 2.9, rise * 0.37, d + 2.9);
      for (const x of [-w * 0.39, -w * 0.19, w * 0.19, w * 0.39]) {
        add("wood", trim, x, wallH * 0.33, d * 0.5 + 0.70, 0.41, wallH * 0.66, 0.41);
      }
      add("accent", brass, 0, wallH * 0.59, d * 0.5 + 1.22, w * 0.24, 0.28, 0.12, true);
    } else if (!open && index % 3 !== 0) {
      add("masonry", tone, w * 0.34, height - 0.51, d * 0.19, 0.88, 2.6, 0.89, true);
      add("masonry", plinth, w * 0.34, height + 0.70, d * 0.19, 1.03, 0.24, 1.05, true);
    }
    if (market) {
      const shade = awnings[index % awnings.length], aw = w * 0.68;
      for (const side of [-1, 1]) {
        add("archPane", darkGlass, side * w * .249, .53, d / 2 + .19, w * .21, 2.18, 1, true);
        add("masonry", wallTrim, side * w * .249, .45, d / 2 + .12, w * .22, .18, .25, true);
      }
      add("cloth", shade, 0, 2.92, d / 2 + 0.96, aw, 0.105, 1.87, true, 0, 0.22);
      for (const stripe of [-0.33, 0, 0.33]) {
        add("cloth", 0xf0dfb8, stripe * aw, 2.985, d / 2 + 0.96, aw * 0.12, 0.06, 1.89, true, 0, 0.22);
      }
      add("wood", trim, w * 0.35, 3.72, d / 2 + 0.68, 0.08, 0.11, 1.28, true);
      add("wood", shade, w * 0.35, 3.32, d / 2 + 1.08, 0.12, 0.59, 0.62, true);
    }
  }

  function stoneRoof(add, family, { w, d, height, wallH, rise }, tone, tile, trim, seed) {
    const roofW = w + 0.64, roofD = d + 0.64;
    if (family === "parapet") {
      add("masonry", tile, 0, wallH + rise * .26, 0, w, rise * .52, d);
      for (const side of [-1, 1]) {
        add("ashlar", tone, 0, wallH + rise / 2, side * (d / 2 - .19), w, rise, .38);
        add("ashlar", tone, side * (w / 2 - .19), wallH + rise / 2, 0, .38, rise, d - .76);
        add("masonry", trim, 0, height - .09, side * (d / 2 - .19), w + .20, .18, .56);
      }
      return;
    }
    if (family === "mansard") {
      add("mansard", tile, 0, wallH, 0, roofD, rise, roofW, false, Math.PI / 2);
      for (const x of w >= 17 ? [-w * 0.22, w * 0.22] : [0]) {
        const z = roofD * .407, depth = roofD * .107, y = wallH + rise * .41;
        add("masonry", tone, x, y, z, 1.62, rise * .36, depth);
        add("slateGable", tile, x, y + rise * .18, z, 1.91, rise * .24, depth + .23);
        add("archPane", darkGlass, x, y - rise * .116, z + depth / 2 + .025, .89, rise * .249, 1, true);
      }
      return;
    }
    if (family === "workshop") {
      add("slateGable", tile, 0, wallH, 0, roofD, rise * .70, roofW, false, Math.PI / 2);
      const ventX = (seed & 1 ? -.19 : .19) * w, ventZ = -.08 * d;
      add("ashlar", tone, ventX, wallH + rise * .51, ventZ, w * .33, rise * .58, d * .35);
      add("slateHip", tile, ventX, wallH + rise * .8, ventZ, w * .35, rise * .20, d * .37);
      add("glass", darkGlass, ventX, wallH + rise * .69, ventZ + d * .175, w * .24, rise * .14, .09, true);
      return;
    }

    const stepped = family === "stepped";
    const cross = !stepped && seed % 4 === 0;
    const roofLength = stepped ? d : roofD;
    add("slateGable", tile, 0, wallH, 0, cross ? roofD : roofW, rise * (stepped ? .83 : 1),
      cross ? roofW : roofLength, false, cross ? Math.PI / 2 : 0);
    for (const side of [-1, 1]) {
      const angle = cross ? side * Math.PI / 2 : side > 0 ? 0 : Math.PI;
      const x = cross ? side * (roofW / 2 + .025) : 0, z = cross ? 0 : side * (roofLength / 2 + .025);
      add(stepped ? "steppedStone" : "gableStone", tone, x, wallH, z, cross ? roofD : roofW, rise, 1, false, angle);
    }
    if (!cross) {
      const face = roofLength / 2 + (stepped ? .18 : .03);
      add("archTrim", trim, 0, wallH + rise * .16, face + .026, 1.4, 1.38, 1, true);
      add("archPane", darkGlass, 0, wallH + rise * .16 + .12, face + .054, 1.03, 1.12, 1, true);
    }
  }

  function stoneHome(model, family, index) {
    const { w, d, height } = model, { part: add, grade } = partsFor(model);
    const tall = family === "parapet", workshop = family === "workshop", row = family === "mansard" || tall;
    const seed = lotSeed(model), useMarble = tall && usesMarble(model, seed);
    const palette = useMarble ? marblePalette : stoneFamilies[family];
    const tone = palette.wall[seed % palette.wall.length];
    const slate = palette.roof[(seed >>> 10) % palette.roof.length];
    const wallRatio = stoneFamilies[family].wallRatio;
    const wallH = height * wallRatio;
    const rise = height - wallH;
    const facade = d / 2;
    const stories = wallH >= 10.5 && (tall || !mobile) ? 3 : 2;
    const storeyHeight = wallH / stories;
    add("masonry", plinth, 0, (0.56 - grade) / 2, 0, w + 0.20, 0.70 + grade, d + 0.20);
    if (useMarble) marbleBuildings++;
    add(useMarble ? "marbleWall" : "ashlar", tone, 0, wallH / 2, 0, w, wallH, d);
    add("masonry", palette.trim, 0, wallH - 0.08, 0, w + 0.28, 0.25, d + 0.28);
    if (!workshop) add("masonry", palette.trim, 0, storeyHeight, 0, w + 0.18, 0.16, d + 0.18);
    stoneRoof(add, family, { w, d, height, wallH, rise }, tone, slate, palette.trim, seed);
    if (!tall && seed % 3 !== 1) {
      const chimneyX = (seed & 1 ? -.22 : .24) * w;
      add("ashlar", tone, chimneyX, wallH + rise * .49, -d * .26, .81, rise * .98, .86);
      add("masonry", palette.trim, chimneyX, wallH + rise * .98, -d * .26, .98, .17, 1.03);
    }
    if (useMarble) {
      const colHeight = storeyHeight * .87, start = facade + .43;
      const span = w * .42;
      add("masonry", palette.trim, 0, .15, start, span + 1.20, .30, .88);
      add("masonry", palette.trim, 0, colHeight + .31, start, span + 1.0, .42, .90);
      for (const x of [-span / 2, -span * .31, span * .31, span / 2]) {
        add("marbleColumn", tone, x, colHeight / 2 + .24, start, .46, colHeight, .46);
        add("masonry", palette.trim, x, .36, start, .62, .25, .62, true);
        add("masonry", palette.trim, x, colHeight + .13, start, .64, .20, .64, true);
      }
    } else if (tall) {
      for (const x of [-w * .44, w * .44]) {
        add("masonry", palette.trim, x, wallH / 2, facade, .55, wallH, .36);
        add("masonry", palette.trim, x, wallH - .36, facade + .11, .9, .44, .46);
      }
    }

    const bays = row ? T.MathUtils.clamp(Math.floor(w / 4.3), 3, 5) : family === "gabled" && seed % 3 === 0 ? 2 : 3;
    const bayWidth = w * 0.82 / bays;
    const rectangular = workshop || tall, openingRatio = workshop ? .73 : tall ? .50 : .56;
    const openingW = Math.min(bayWidth * openingRatio, workshop ? 2.9 : 1.52);
    const openingH = Math.min(storeyHeight * (workshop ? .43 : .56), 2.34);
    for (const side of [-1, 1]) {
      const turn = side > 0 ? 0 : Math.PI;
      const faceZ = side * facade;
      for (let story = 0; story < stories; story++) {
        const y = (story + 0.56) * storeyHeight - openingH / 2;
        for (let bay = 0; bay < bays; bay++) {
          if (side > 0 && story === 0 && bay === Math.floor(bays / 2)) continue;
          const x = (bay - (bays - 1) / 2) * bayWidth;
          const detail = side < 0 || story === 0;
          const glass = (index + bay + story) % 8 === 0 ? litGlass : darkGlass;
          if (rectangular) {
            add("glass", glass, x, y + openingH / 2, faceZ + side * .06, openingW, openingH, .095, detail);
            add("masonry", palette.trim, x, y + openingH + .09, faceZ, openingW + .26, .18, .29, true);
            if (workshop && !mobile) add("wood", 0x645343, x, y + openingH / 2, faceZ + side * .13, .11, openingH, .12, true);
          } else {
            add("archPane", glass, x, y, faceZ + side * 0.045, openingW, openingH, 1, detail, turn);
          }
          if (!mobile || side > 0) {
            if (!rectangular) add("archTrim", palette.trim, x, y - 0.12, faceZ + side * 0.017, openingW + 0.27,
              openingH + 0.25, 1, true, turn);
            add("masonry", palette.trim, x, y - 0.12, faceZ, openingW + 0.35, 0.17, 0.29, true);
          }
        }
      }
    }

    for (const side of [-1, 1]) for (const z of [-0.22 * d, 0.22 * d]) {
      const turn = side * Math.PI / 2;
      const y = wallH - storeyHeight * 0.45 - openingH / 2;
      add("archTrim", palette.trim, side * (w / 2 + 0.017), y - 0.11, z, openingW + 0.2,
        openingH + 0.22, 1, true, turn);
      add("archPane", darkGlass, side * (w / 2 + 0.043), y, z, openingW, openingH, 1, true, turn);
    }

    const doorX = (Math.floor(bays / 2) - (bays - 1) / 2) * bayWidth;
    const doorW = Math.min(bayWidth * 0.72, workshop ? 2.85 : row ? 2.10 : 1.82), doorH = Math.min(storeyHeight * 0.86, 3.5);
    add("archTrim", palette.trim, doorX, 0.15, facade + 0.032, doorW + 0.43, doorH + 0.30, 1, true);
    add("archPane", 0x4c4940, doorX, 0.23, facade + 0.054, doorW, doorH, 1);
    add("wood", 0x79614b, doorX, doorH * 0.38 + 0.23, facade + 0.09, 0.105, doorH * 0.76, 0.074, true);
    if (!mobile && !tall && !workshop) {
      for (const x of [-0.47 * w, 0.47 * w]) for (let course = 0; course < 4; course++) {
        add("masonry", palette.trim, x, (course + 0.65) * wallH / 4.4, facade - 0.01,
          course % 2 ? 0.56 : 0.75, 0.32, 0.18, true);
      }
    }
  }

  function rampart(model) {
    const { w, d, height: h } = model, { part: add, grade } = partsFor(model);
    add("masonry", wallStone, 0, (h - grade) / 2 - 0.68, 0, w, h + grade - 0.91, d);
    add("masonry", plinth, 0, 0.72, 0, w, 0.31, d + 0.22);
    add("masonry", wallTrim, 0, h - 1.10, 0, w, 0.34, d + 0.24);
    add("masonry", wallStone, 0, h - 0.72, 0, w, 0.52, d + 0.24);
    const count = Math.round(w / 2.38);
    for (let i = 0; i < count; i++) {
      add("masonry", wallTrim, ((i + 0.5) / count - 0.5) * w, h - 0.25, 0, w * 0.52 / count, 0.60, d + 0.1);
    }
    add("masonry", wallTrim, 0, h * 0.41, d / 2, 1.02, h * 0.92, 0.75, true);
    add("masonry", wallTrim, 0, h * 0.41, -d / 2, 1.02, h * 0.92, 0.75, true);
  }

  function tower(add, x, w, d, height, tile, trim, grade) {
    const floor = height * 0.70;
    add("masonry", plinth, x, 0.66 - grade / 2, 0, w + 0.48, 1.6 + grade, d + 0.48);
    add("masonry", wallStone, x, floor / 2, 0, w, floor, d);
    add("masonry", wallTrim, x, floor * 0.57, 0, w + 0.25, 0.32, d + 0.24);
    add("masonry", wallTrim, x, floor - 0.12, 0, w + 0.7, 0.74, d + 0.7);
    for (const side of [-1, 1]) for (const f of [-0.26, 0.26]) {
      add("masonry", wallTrim, x + f * w, floor * 0.49, side * (d / 2), 0.50, floor * 0.89, 0.42, true);
      add("glass", darkGlass, x, floor * 0.76, side * (d / 2 + 0.035), 0.67, 1.85, 0.10, true);
    }
    add("spire", tile, x, floor, 0, w * 0.91, height - floor, d * 0.91);
    add("accent", trim, x, height, 0, 0.38, 1.68, 0.38);
  }

  function gateOrTower(model) {
    const { w, d, height, style, district } = model, { part: add, grade } = partsFor(model);
    const { roofs, trim } = districts[district];
    if (style === "tower") {
      tower(add, 0, w, d, height, roofs[1], brass, grade);
      return;
    }
    for (const side of [-1, 1]) tower(add, side * w * 0.375, w * 0.25, d, height, roofs[1], brass, grade);
    add("arch", wallStone, 0, 0, 0, w * 0.62, height * 0.57, d * 0.69);
    for (const side of [-1, 1]) {
      add("arch", wallTrim, 0, 0, side * d * 0.36, w * 0.61, height * 0.56, 0.32);
      add(district === "outer" ? "masonry" : "wood", trim, 0, height * 0.52, side * d * 0.40, w * 0.28, 1.3, 0.16);
      add("accent", brass, 0, height * 0.52, side * d * 0.409, w * 0.16, 0.16, 0.10, true);
    }
    roof(add, "hip", roofs[0], trim, height * 0.57, w * 0.55, height * 0.20, d * 0.89);
  }

  const houses = new Map();
  layout.wallSegments.forEach(rampart);
  layout.buildings.forEach((model, index) => {
    const family = shrekHouseFamily(model);
    houses.set(family, (houses.get(family) ?? 0) + 1);
    if (model.style === "gate" || model.style === "tower") gateOrTower(model);
    else if (Object.hasOwn(stoneFamilies, family)) stoneHome(model, family, index);
    else home(model, index);
  });

  const pose = new T.Object3D(), color = new T.Color();
  const batches = [];
  let instanceCount = 0;
  function addBatches(entries, parent, shadows) {
    for (const [kind, parts] of entries) {
      const material = kind === "marbleWall" || kind === "marbleColumn" ? marbleMaterial() : materialFor[kind];
      const mesh = new T.InstancedMesh(geom[kind], material, parts.length);
      for (const [i, part] of parts.entries()) {
        pose.position.set(part.x, part.y, part.z);
        pose.rotation.set(part.tilt, part.yaw, part.roll, "YXZ");
        pose.scale.set(part.w, part.h, part.d);
        pose.updateMatrix();
        mesh.setMatrixAt(i, pose.matrix);
        mesh.setColorAt(i, color.setHex(part.color));
      }
      instanceCount += parts.length;
      mesh.computeBoundingSphere();
      mesh.receiveShadow = true;
      mesh.castShadow = shadows && kind !== "archPane" && kind !== "gableStone";
      parent.add(mesh);
    }
  }
  for (const entries of outerBatches.values()) addBatches(entries, root, !mobile);
  for (const cell of cells.values()) {
    addBatches(cell.main, root, !mobile);
    if (!cell.near.size) continue;
    const detail = new T.Group();
    addBatches(cell.near, detail, false);
    detail.visible = false;
    root.add(detail);
    batches.push({ x: cell.x, y: cell.y, z: cell.z, detail });
  }

  let detailedCells = 0;
  root.userData.update = ({ position }) => {
    detailedCells = 0;
    const reach = mobile ? 138 : 259;
    for (const { x, y, z, detail } of batches) {
      detail.visible = (x - position.x) ** 2 + (y - position.y) ** 2 + (z - position.z) ** 2 < reach ** 2;
      if (detail.visible) detailedCells++;
    }
  };
  root.userData.stats = () => ({ cells: cells.size, detailedCells, instances: instanceCount, marbleBuildings, families: Object.fromEntries(houses) });
  root.userData.dispose = () => {
    root.traverse(object => { if (object.isInstancedMesh) object.dispose(); });
    for (const geometry of new Set(Object.values(geom))) geometry.dispose();
    root.removeFromParent();
  };
  return root;
}
