import {
  BoxGeometry, BufferGeometry, CanvasTexture, CatmullRomCurve3, Color, CylinderGeometry, Euler, Float32BufferAttribute,
  Frustum, Group, Matrix4, Mesh, MeshLambertMaterial, PlaneGeometry, Quaternion, Sphere, SphereGeometry,
  SRGBColorSpace, Vector3,
} from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { GaussianBatch } from "@worldforge/render-gaussian";
import { flat, hookMaterial } from "../../reference/majo-world/core/mats.js";
import { mulberry32, smoothstep } from "../../reference/majo-world/core/util.js";
import { sculptDaiMubaiBody } from "./shrek-dai-mubai-body.js";
import { sculptDaiMubaiHead } from "./shrek-dai-mubai-head.js";
import { shrekPedestalHeight } from "./shrek-plaza-layout.js";
import { createSculptureSplats } from "./shrek-sculpture-splats.js";
import { sculptZhuZhuqingBody } from "./shrek-zhu-zhuqing-body.js";
import { sculptZhuZhuqingHead } from "./shrek-zhu-zhuqing-head.js";

const TAU = Math.PI * 2;
const stone = 0xb5af9b, light = 0xd4cdb6, fold = 0x8e8d80, trim = 0xc5b695;
const slate = 0x76796d, bronze = 0x789087, gold = 0xa88d61;
const vertical = new Vector3(0, 1, 0);
const sculptureFiles = typeof document === "undefined" ? {} :
  import.meta.glob(["../../assets/shrek-{tang-san,dai-mubai,zhu-zhuqing,oscar,ning-rongrong,ma-hongjun,xiao-wu}-{desktop,mobile}.glb",
    "../../assets/shrek-tang-san-distant.glb"],
    { eager: true, query: "?url", import: "default" });
const sculptureModels = new Map();
const handSculptures = new Map([
  ["dai-mubai", {
    body: sculptDaiMubaiBody,
    head: sculptDaiMubaiHead,
    densityAt(_x, y, z) {
      if (y > 0.84) return 4;
      return y > 0.6 && z > 0.17 / 3 ? 1.8 : 1;
    },
  }],
  ["zhu-zhuqing", {
    body: sculptZhuZhuqingBody,
    head: sculptZhuZhuqingHead,
    densityAt(x, y, z) {
      if (y > 0.84) return 4;
      if (y > 0.36 && y < 0.55 && Math.abs(x) > 0.14) return 3.2;
      if (y > 0.55 && y < 0.66 && Math.abs(x) < 0.07 && z > 0.052) return 2.6;
      return 1;
    },
  }],
]);

function sculpturePath(id, detail) {
  return `../../assets/shrek-${id}-${detail}.glb`;
}

export function shrekHasSculpture(id, mobile) {
  return shrekHasGaussianSculpture(id) || Object.hasOwn(sculptureFiles, sculpturePath(id, mobile ? "mobile" : "desktop"));
}

export function shrekHasGaussianSculpture(id) {
  return handSculptures.has(id);
}

function loadSculpture(id, detail) {
  const path = sculpturePath(id, detail);
  if (!sculptureModels.has(path)) {
    const model = new GLTFLoader().loadAsync(sculptureFiles[path]).then(({ scene }) => {
      const sculpture = scene.children.find((child) => child.isMesh);
      if (!sculpture?.geometry.index) throw new Error(`${shrekStatueNames[id]}石雕缺少网格`);
      sculpture.material.color.set(detail === "distant" ? stone : 0xfff5e6);
      sculpture.material.userData.surface = "stone";
      sculpture.material.userData.look = { spec: 0.1, detail: 0.16, bump: 0.1 };
      hookMaterial(sculpture.material);
      sculpture.castShadow = detail === "desktop";
      sculpture.receiveShadow = true;
      return sculpture;
    }).catch((error) => {
      sculptureModels.delete(path);
      console.warn(`${shrekStatueNames[id]}石雕加载失败`, error);
      return null;
    });
    sculptureModels.set(path, model);
  }
  return sculptureModels.get(path);
}

export const shrekStatueNames = Object.freeze({
  "dai-mubai": "戴沐白",
  "oscar": "奥斯卡",
  "ma-hongjun": "马红俊",
  "xiao-wu": "小舞",
  "ning-rongrong": "宁荣荣",
  "zhu-zhuqing": "朱竹清",
  "tang-san": "唐三",
});

const characters = {
  "dai-mubai": { shoulder: 1.23, stance: 1.27, turn: -.12, head: .87, left: [-.24, .44, .115], right: [.207, .50, .13] },
  "oscar": { shoulder: .98, stance: .96, turn: .16, head: .88, left: [-.26, .69, .13], right: [.135, .50, .088] },
  "ma-hongjun": { shoulder: 1.15, stance: 1.19, turn: -.04, head: .84, left: [-.285, .67, .16], right: [.29, .68, .135] },
  "xiao-wu": { shoulder: .79, stance: .81, turn: -.23, head: .80, left: [-.18, .51, .15], right: [.275, .715, .083] },
  "ning-rongrong": { shoulder: .83, stance: .67, turn: .12, head: .87, left: [-.23, .515, .15], right: [.168, .577, .23] },
  "zhu-zhuqing": { shoulder: .86, stance: 1.42, turn: -.28, head: .83, left: [-.29, .41, .21], right: [.209, .64, .167] },
  "tang-san": { shoulder: 1.05, stance: 1.01, turn: .19, head: .75, left: [-.224, .51, .16], right: [.208, .57, .12] },
};

const material = flat(0xffffff, { flatShading: false, vertexColors: true, surface: "stone",
  look: { spec: .12, specPower: 23, bump: .27, detail: .54, fine: .45 } });
const carvedStone = flat(0xffffff, { flatShading: false, vertexColors: true, surface: "stone",
  look: { spec: .10, specPower: 23, bump: .08, detail: .20, fine: .12 } });

function rings(sections, sides, groove = 0) {
  const positions = [], uvs = [], indices = [];
  for (const [j, [x, y, z, width, depth]] of sections.entries()) {
    for (let i = 0; i <= sides; i++) {
      const angle = i / sides * TAU;
      const r = 1 + groove * (Math.cos(angle * 5 + j * .48) + Math.sin(angle * 9 - j * .36) * .35);
      positions.push(x + Math.cos(angle) * width * r, y, z + Math.sin(angle) * depth * r);
      uvs.push(i / sides, y * 2);
      const a = j * (sides + 1) + i;
      if (j !== 0 && i !== sides) {
        const b = a - sides - 1;
        indices.push(b, a, a + 1, b, a + 1, b + 1);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

class Sculpture {
  constructor(quality) {
    this.quality = quality;
    this.detail = quality > 0;
    this.parts = [];
    this.paint = new Color();
  }

  add(geometry, color) {
    const positions = geometry.attributes.position;
    const colors = new Float32Array(positions.count * 3);
    this.paint.set(color);
    for (let i = 0; i < positions.count; i++) {
      const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i);
      const stain = Math.sin(x * 66 + z * 33 + y * 35) * Math.cos(y * 97 + z * 44);
      const lightness = .88 + y * .16 + stain * .085;
      colors[i * 3] = this.paint.r * lightness;
      colors[i * 3 + 1] = this.paint.g * lightness;
      colors[i * 3 + 2] = this.paint.b * lightness;
    }
    geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
    this.parts.push(geometry);
  }

  profile(sections, color, groove = 0) {
    this.add(rings(sections, 10 + this.quality * 5, groove), color);
  }

  form(p, s, color, rotation = [0, 0, 0]) {
    const geometry = new SphereGeometry(1, 7 + this.quality * 2, 5 + this.quality);
    geometry.scale(...s);
    geometry.applyQuaternion(new Quaternion().setFromEuler(new Euler(...rotation)));
    this.add(geometry.translate(...p), color);
  }

  box(p, s, color) {
    this.add(new BoxGeometry(...s).translate(...p), color);
  }

  disc(p, top, bottom, height, color, sides = 12, offset = 0) {
    const geometry = new CylinderGeometry(top, bottom, height, sides, 1, false, offset).translate(...p);
    this.add(geometry, color);
  }

  ribbon(points, widths, color, depth = 1) {
    const curve = new CatmullRomCurve3(points.map((point) => new Vector3(...point)));
    const steps = Math.max(2, (points.length - 1) * (this.quality + 1));
    const frames = curve.computeFrenetFrames(steps, false), sides = 5 + this.quality;
    const positions = [], uvs = [], indices = [];
    const point = new Vector3();
    for (let j = 0; j <= steps; j++) {
      const u = j / steps, center = curve.getPointAt(u), t = u * (widths.length - 1);
      const i = Math.min(Math.floor(t), widths.length - 2);
      const width = widths[i] + (widths[i + 1] - widths[i]) * (t - i);
      for (let k = 0; k <= sides; k++) {
        const angle = k / sides * TAU;
        point.copy(center).addScaledVector(frames.normals[j], Math.cos(angle) * width)
          .addScaledVector(frames.binormals[j], Math.sin(angle) * width * depth);
        point.toArray(positions, positions.length);
        uvs.push(k / sides, u);
        if (j !== 0 && k !== sides) {
          const a = j * (sides + 1) + k, b = a - sides - 1;
          indices.push(b, a + 1, a, b, b + 1, a + 1);
        }
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
    geometry.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    this.add(geometry, color);
  }

  mesh(name, castShadow = false, stoneMaterial = material) {
    const geometry = mergeGeometries(this.parts);
    for (const part of this.parts) part.dispose();
    this.parts.length = 0;
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    const mesh = new Mesh(geometry, stoneMaterial);
    mesh.name = name;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    return mesh;
  }
}

function sculptHead(s, profile, id) {
  const y = profile.head, angle = profile.turn, x = -.015 + angle * .061;
  const face = (dx, dy, dz) => [x + dx * Math.cos(angle) + dz * Math.sin(angle), y + dy,
    -.005 + dz * Math.cos(angle) - dx * Math.sin(angle)];
  const rotation = [0, angle, 0];
  const strongJaw = id === "dai-mubai" || id === "tang-san" || id === "ma-hongjun";
  s.form(face(0, -.068, -.009), [.029, .044, .026], stone, rotation);
  const skin = rings([
    [0, -.057, .014, .002, .006], [0, -.049, .014, strongJaw ? .030 : .023, .023],
    [0, -.039, .010, strongJaw ? .041 : .035, .029], [0, -.030, .007, .043, .032],
    [0, -.022, .005, .046, .036], [0, -.012, .004, .049, .038],
    [0, .001, .001, .048, .041], [0, .014, 0, .048, .046],
    [0, .035, -.004, .043, .040], [0, .050, -.008, .032, .026],
    [0, .064, -.009, .001, .001],
  ], 12 + s.quality * 8);
  const position = skin.attributes.position;
  for (let i = 0; i < position.count; i++) {
    const dx = position.getX(i), dy = position.getY(i), z = position.getZ(i);
    let dz = 0;
    if (z > .017) {
      const center = Math.abs(dx), front = smoothstep(.017, .037, z);
      const nose = .022 * Math.exp(-((center / .012) ** 2 + ((dy + .010) / .021) ** 2));
      const socket = -.006 * Math.exp(-(((center - .022) / .016) ** 2 + ((dy - .003) / .008) ** 2));
      const cheek = .006 * Math.exp(-(((center - .029) / .016) ** 2 + ((dy + .016) / .012) ** 2));
      const lip = .004 * Math.exp(-((center / .021) ** 2 + ((dy + .033) / .004) ** 2));
      dz = (nose + socket + cheek + lip) * front;
    }
    position.setXYZ(i, ...face(dx, dy, z + dz));
  }
  skin.computeVertexNormals();
  s.add(skin, light);
  s.form(face(-.008, .026, -.024), [.051, .040, .043], slate, [.14, angle, .18]);
  for (const side of [-1, 1]) {
    s.form(face(side * .045, -.009, -.009), [.008, .014, .010], stone, rotation);
    if (s.detail) {
      s.ribbon([face(side * .010, .018, .048), face(side * .025, .017, .041),
        face(side * .038, .012, .032)], [.0012, .0029, .0014], stone);
      s.ribbon([face(side * .011, .003, .042), face(side * .022, .004, .036),
        face(side * .035, .004, .032)], [.0009, .0018, .0008], fold);
    }
  }
  if (s.detail) {
    s.ribbon([face(-.014, -.034, .038), face(0, -.034, .043), face(.015, -.032, .038)], [.0008, .0014, .0009], fold);
    for (let i = 0; i < 5; i++) {
      const dx = (i - 2) * .017;
      s.ribbon([face(dx + .012, .037 - dx * .25, .026), face(dx, .062 - Math.abs(dx) * .32, -.006),
        face(dx - .007, .026, -.055)], [.002, .0072, .0024], i % 2 ? fold : slate);
    }
  }
  if (id === "dai-mubai" || id === "tang-san" || id === "ning-rongrong") {
    for (const side of [-1, 1]) {
      s.ribbon([face(side * .036, .038, .01), face(side * .055, -.033, -.016),
        face(side * .043, -.086, -.045), face(side * .086, -.16, -.068)],
        [.016, .023, .019, .001], side < 0 ? slate : fold);
    }
  }
}

function figure(s, id, profile) {
  const { shoulder, stance, turn, head, left, right } = profile;
  const waistY = head - .35;
  const shoulderY = head - .12;
  const skirt = id === "ning-rongrong" || id === "tang-san";
  const blouse = id === "xiao-wu" || id === "zhu-zhuqing";
  const hip = [.022 * turn, waistY - .045, -.016];
  for (const side of [-1, 1]) {
    const stride = side === -1 ? .065 : -.025;
    const foot = [side * .076 * stance, .021, stride];
    const knee = [side * .072 * stance, .23, stride * .36 + .023];
    s.ribbon([foot, knee, [hip[0] + side * .063, hip[1], hip[2]]], [.032, .044, .064], fold, .87);
    s.form([foot[0], .022, foot[2] + .025], [.036, .026, .071], slate, [0, side * .18, 0]);
    s.ribbon([[foot[0], .047, foot[2]], [knee[0], .12, stride * .82], knee], [.034, .041, .037], stone);
    if (s.detail) {
      s.ribbon([[foot[0], .04, foot[2] + .064], [foot[0], .088, foot[2] + .041],
        [knee[0], .165, knee[2] + .033]], [.006, .009, .002], trim);
    }
  }
  const bottom = skirt ? .055 : blouse ? waistY - .073 : .16;
  s.profile([
    [.009, bottom, -.015, skirt ? .186 : .117, .068],
    [0, bottom + .035, -.01, skirt ? .176 : .120, .090],
    [.01, (bottom + waistY) * .5, -.012, skirt ? .139 : .106, .077],
    [.012, waistY - .043, -.009, .099 * shoulder, .071],
    [0, waistY + .008, -.012, .072 * shoulder, .061],
    [-.01, waistY + .053, -.009, .081 * shoulder, .062],
    [-.021, shoulderY - .04, -.009, .120 * shoulder, .077],
    [-.021, shoulderY, -.012, .128 * shoulder, .054],
    [-.013, shoulderY + .035, -.005, .049, .034],
    [-.016, shoulderY + .041, -.005, .017, .017],
  ], stone, skirt ? .13 : .076);
  s.profile([[0, waistY - .017, -.008, .087 * shoulder, .068], [-.005, waistY + .003, -.006, .090 * shoulder, .070],
    [-.007, waistY + .024, -.006, .083 * shoulder, .068]], slate);
  s.form([turn * .024, waistY + .007, .068], [.025, .020, .012], gold, [0, turn, Math.PI / 4]);

  for (const [side, hand] of [[-1, left], [1, right]]) {
    const pivot = [side * .115 * shoulder - .021, shoulderY - (side < 0 ? .005 : .019), -.009];
    const elbow = [pivot[0] + side * (.060 + .17 * Math.abs(hand[0] - pivot[0])),
      shoulderY - .12, hand[2] * .29];
    const upperArm = pivot.map((value, axis) => value * .55 + elbow[axis] * .45);
    s.ribbon([pivot, upperArm, elbow], [blouse ? .042 : .052, .047, .035], stone, .88);
    s.form([pivot[0] * .95, pivot[1], pivot[2]], [.055, id === "dai-mubai" ? .048 : .039, .044],
      id === "dai-mubai" ? bronze : trim, [.10, 0, side * .28]);
    const wrist = hand.map((value, axis) => value * .82 + elbow[axis] * .18);
    s.ribbon([elbow, wrist, hand], [.035, .028, .020], blouse ? light : stone, .87);
    s.form(hand, [.025, .027, .022], light, [0, turn, side * .32]);
    if (s.detail) {
      for (let i = 0; i < 3; i++) {
        const x = hand[0] + (i - 1) * .010;
        s.ribbon([[x, hand[1] + .01, hand[2] + .017], [x + side * .004, hand[1] - .012, hand[2] + .023]],
          [.0031, .0023], trim);
      }
    }
    s.ribbon([[pivot[0], shoulderY + .014, .035], [side * .058, shoulderY - .071, .068],
      [.008 * side, waistY + .031, .057]], [.009, .014, .003], trim, .47);
  }
  if (s.detail) {
    for (const [side, tone] of [[-1, fold], [1, trim]]) {
      s.ribbon([[side * .025 - .014, shoulderY + .027, .027], [side * .038 - .014, shoulderY - .004, .051],
        [side * .024, shoulderY - .036, .069], [0, shoulderY - .070, .069]], [.004, .008, .008, .001], tone, .53);
    }
    for (const [i, dx] of [-.096, -.057, -.018, .024, .063, .099].entries()) {
      if (blouse && Math.abs(dx) > .06) continue;
      s.ribbon([[dx * .49, waistY - .022, .066], [dx * .81, (waistY + bottom) * .5, .080],
        [dx * (skirt ? 1.6 : 1), bottom + .009, .052]], [.0030, .011, .001], i % 2 ? light : fold, .60);
    }
  }
  sculptHead(s, profile, id);
}

function tiger(s) {
  s.form([-.02, .67, .066], [.056, .056, .018], bronze, [0, 0, .18]);
  s.form([-.02, .664, .086], [.033, .028, .014], light);
  for (const side of [-1, 1]) {
    s.form([-.02 + side * .023, .689, .090], [.011, .013, .006], gold, [0, 0, side * -.39]);
    s.ribbon([[-.02 + side * .033, .676, .087], [-.02 + side * .018, .671, .101],
      [-.02 + side * .007, .676, .101]], [.004, .005, .002], slate);
    s.ribbon([[-.02 + side * .019, .652, .100], [-.02 + side * .007, .658, .105],
      [-.02, .652, .103]], [.003, .004, .002], fold);
  }
}

function foodSoul(s) {
  const p = characters.oscar.left;
  s.ribbon([[p[0] - .050, p[1] - .011, .146], [p[0], p[1] + .019, .153],
    [p[0] + .067, p[1] + .040, .155], [p[0] + .102, p[1] + .033, .15]],
    [.012, .014, .015, .007], gold);
  s.ribbon([[p[0] - .091, p[1] + .030, .141], [p[0] - .050, p[1] + .070, .177],
    [p[0] + .012, p[1] + .077, .169], [p[0] + .061, p[1] + .046, .15]],
    [.008, .022, .024, .007], bronze, .85);
  s.ribbon([[.025, .936, .0], [-.016, .954, -.021], [-.069, .942, -.040], [-.089, .898, -.047]],
    [.017, .025, .017, .001], slate);
}

function phoenix(s) {
  for (const side of [-1, 1]) {
    s.ribbon([[side * .054, .55, -.073], [side * .245, .646, -.109],
      [side * .381, .83, -.144], [side * .532, .997, -.17]], [.052, .072, .047, .003], bronze, .61);
    const feathers = 7 + s.quality * 2;
    for (let i = 0; i < feathers; i++) {
      const u = i / (feathers - 1);
      s.ribbon([[side * (.09 + u * .30), .605 + u * .25, -.10 - u * .04],
        [side * (.18 + u * .27), .51 + u * .22, -.105 - u * .04],
        [side * (.143 + u * .433), .38 + u * .48, -.12 - u * .065]],
        [.022, .034 - u * .008, .002], i % 3 === 0 ? gold : (i % 2 ? stone : bronze), .55);
    }
  }
  s.ribbon([[.018, .878, -.035], [-.006, .925, -.037], [-.055, .975, -.083]], [.025, .026, .002], gold, .60);
}

function rabbit(s) {
  for (const [i, side] of [-1, 1].entries()) {
    const foot = [side * .024 - .018, .838, -.021 + i * .014];
    const tip = [side * .066 - .024, i === 0 ? .998 : .976, .014 + i * .022];
    s.ribbon([foot, [side * .043 - .020, .91, -.010], tip], [.018, .023, .001], stone, .71);
    s.ribbon([[foot[0], .86, foot[2] + .015], [side * .043 - .020, .92, .006], [tip[0], tip[1] - .023, tip[2] + .005]],
      [.006, .010, .001], trim, .64);
  }
  const braid = [[-.008, .835, -.059], [.063, .741, -.103], [.129, .63, -.098],
    [.211, .565, -.058], [.281, .584, -.014], [.310, .628, .011]];
  s.ribbon(braid, [.033, .029, .026, .019, .014, .004], slate);
  if (s.detail) {
    for (let i = 1; i < braid.length - 1; i++) {
      const [x, y, z] = braid[i], width = .028 - i * .003;
      s.form([x + width * .48, y + .007, z + width * .44], [width, width * 1.30, width * .58],
        i % 2 ? trim : fold, [.28, -.08, -.70]);
      s.form([x - width * .36, y - .011, z + width * .37], [width, width * 1.26, width * .55],
        fold, [-.25, .08, .62]);
    }
  }
}

function pagoda(s) {
  const [x, y, z] = characters["ning-rongrong"].right;
  s.disc([x, y + .031, z], .060, .045, .027, gold, 8);
  const tiers = 9, tierPitch = .029;
  for (let i = 0; i < tiers; i++) {
    const r = .057 - i * .0042, level = y + .053 + i * tierPitch;
    s.disc([x, level, z], r * .68, r * .76, .019, light, 8, Math.PI / 8);
    s.disc([x, level + .015, z], r * .62, r * 1.14, .012, bronze, 8, Math.PI / 8);
    if (s.detail) {
      for (const side of [-1, 1]) {
        s.box([x + side * r * .34, level, z + r * .72], [.005, .010, .003], slate);
      }
    }
  }
  s.form([x, y + .083 + (tiers - 1) * tierPitch, z], [.012, .018, .012], gold);
  s.ribbon([[-.115, .60, -.04], [-.209, .48, -.059], [-.279, .398, -.11],
    [-.301, .442, -.126], [-.267, .494, -.134]], [.016, .027, .028, .018, .002], trim, .46);
}

function shadowCat(s) {
  for (const side of [-1, 1]) {
    s.ribbon([[side * .034, .846, -.025], [side * .051, .898, -.023], [side * .064, .947, -.031]],
      [.022, .028, .001], slate, .57);
    for (let i = 0; i < 3; i++) {
      const hand = side < 0 ? characters["zhu-zhuqing"].left : characters["zhu-zhuqing"].right;
      const y = hand[1] + i * .014 - .014;
      s.ribbon([[hand[0], y, hand[2]], [hand[0] + side * .042, y + .004, hand[2] + .008],
        [hand[0] + side * (.072 + i * .004), y + i * .006, hand[2] + .019]],
        [.005, .008, .001], trim);
    }
  }
  s.ribbon([[-.026, .43, -.076], [.077, .333, -.19], [.24, .361, -.268],
    [.329, .512, -.218], [.326, .657, -.187], [.263, .723, -.24]], [.03, .031, .025, .021, .016, .003], slate);
}

function seaGod(s) {
  const x = .227, z = .138;
  s.ribbon([[x, .022, z], [x - .01, .37, z], [x - .008, .592, z], [x + .025, .825, z]],
    [.012, .013, .012, .015], bronze);
  s.disc([x + .019, .789, z], .035, .029, .029, gold, 8);
  s.ribbon([[x + .02, .799, z], [x + .028, .88, z], [x + .025, 1, z]],
    [.021, .025, .001], gold, .50);
  for (const side of [-1, 1]) {
    s.ribbon([[x + .022, .813, z], [x + .025 + side * .058, .859, z],
      [x + .025 + side * .084, .940, z], [x + .025 + side * .066, .987, z]],
      [.016, .018, .017, .001], gold, .60);
  }
  const vines = [
    [[-.017, .074, .069], [-.168, .116, .111], [-.290, .212, .086], [-.317, .376, -.021], [-.237, .495, .133], [-.171, .464, .174]],
    [[.107, .090, -.065], [.245, .156, -.101], [.346, .296, -.065], [.283, .403, .029], [.203, .384, .079]],
    [[-.117, .143, -.078], [-.232, .282, -.156], [-.254, .419, -.129], [-.184, .56, -.084]],
  ];
  for (const points of vines) {
    s.ribbon(points, [.025, .023, .016, .001], bronze);
    for (let i = 1; i < points.length - 1; i++) {
      const [px, y, pz] = points[i], side = Math.sign(px) * (i % 2 ? 1 : -1);
      const leaf = [[px, y, pz], [px + side * .053, y + .043, pz + .025],
        [px + side * .077, y + .076, pz + .055]];
      s.ribbon(leaf, [.007, .025, .001], i % 2 ? trim : bronze, .39);
      if (s.detail) s.ribbon(leaf.map(([a, b, c]) => [a, b, c + .014]), [.002, .0034, .001], fold);
    }
  }
  s.ribbon([[-.10, .637, -.062], [-.159, .515, -.101], [-.198, .342, -.125],
    [-.245, .177, -.139], [-.201, .124, -.157]], [.023, .059, .056, .070, .002], slate, .47);
}

const motifs = { "dai-mubai": tiger, "oscar": foodSoul, "ma-hongjun": phoenix, "xiao-wu": rabbit,
  "ning-rongrong": pagoda, "zhu-zhuqing": shadowCat, "tang-san": seaGod };

function buildPedestal(s, radius, height) {
  const sides = 12, angle = Math.PI / sides;
  for (const [y, top, bottom, h, color] of [
    [.055, .98, 1, .11, slate], [.16, .86, .96, .10, stone], [.44, .72, .80, .50, fold],
    [.70, .74, .75, .08, bronze], [.80, .86, .74, .12, trim],
    [.925, .84, .91, .15, stone],
  ]) {
    s.disc([0, (y - 1) * height, 0], top * radius, bottom * radius, h * height, color, sides, angle);
  }
  const face = radius * .738;
  s.box([0, -height * .54, face], [.80 * radius, .32 * height, .095 * radius], slate);
  s.box([0, -height * .54, face + .051 * radius], [.715 * radius, .238 * height, .019 * radius], gold);
  s.box([0, -height * .54, face + .065 * radius], [.63 * radius, .188 * height, .017 * radius], slate);
}

function buildStatue(id, baseRadius, pedestalHeight, quality) {
  const s = new Sculpture(quality);
  figure(s, id, characters[id]);
  motifs[id](s);
  let figureTop = 0;
  for (const part of s.parts) {
    part.computeBoundingBox();
    figureTop = Math.max(figureTop, part.boundingBox.max.y);
  }
  for (const part of s.parts) part.scale(1, 1 / figureTop, 1);
  buildPedestal(s, baseRadius, pedestalHeight);
  return s.mesh(quality > 0 ? "sculpted-stone" : "monument-silhouette", quality === 2);
}

function buildHandSculpture(id, { body, head }, quality) {
  const figure = new Sculpture(quality);
  body(figure);
  head(figure);
  const mesh = figure.mesh(`${id}-hand-sculpture`, quality === 2, carvedStone);
  const geometry = mesh.geometry;
  geometry.scale(1, 1 / geometry.boundingBox.max.y, 1);
  return mesh;
}

function mountSculpture(state, mesh, mobile, slot = "sculpture") {
  if (!state.pedestal) {
    const base = new Sculpture(mobile ? 1 : 2);
    buildPedestal(base, state.baseRadius, state.baseHeight);
    state.pedestal = base.mesh("sculpture-pedestal", !mobile);
    state.pedestal.visible = false;
    state.anchor.add(state.pedestal);
  }
  mesh.visible = false;
  state[slot] = mesh;
  state.anchor.add(mesh);
}

const nameRows = Object.keys(shrekStatueNames);
const nameRowHeight = 32, nameAtlasHeight = 256, nameAtlasWidth = 128;
let nameAtlas;

function createNameAtlas() {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = nameAtlasWidth;
  canvas.height = nameAtlasHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.font = 'bold 23px "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#c9b58c";
  nameRows.forEach((id, i) => ctx.fillText(shrekStatueNames[id], nameAtlasWidth * .5, nameRowHeight * (i + .5)));
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  return hookMaterial(new MeshLambertMaterial({ map, alphaTest: .45 }));
}

function makeNameplate(id, radius, height, atlas) {
  const geometry = new PlaneGeometry(radius * .64, height * .21);
  const offset = 1 - (nameRows.indexOf(id) + 1) * nameRowHeight / nameAtlasHeight;
  const uv = geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setY(i, offset + uv.getY(i) * nameRowHeight / nameAtlasHeight);
  const mesh = new Mesh(geometry, atlas);
  mesh.name = "inscribed-name";
  mesh.position.set(0, -.54 * height, radius * .812);
  return mesh;
}

function surfaceSplats(geometry, count, seed) {
  const index = geometry.index.array, pos = geometry.attributes.position, colors = geometry.attributes.color;
  const faces = [], totals = [];
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), ab = new Vector3(), ac = new Vector3(), n = new Vector3();
  let area = 0;
  for (let i = 0; i < index.length; i += 3) {
    a.fromBufferAttribute(pos, index[i]);
    b.fromBufferAttribute(pos, index[i + 1]);
    c.fromBufferAttribute(pos, index[i + 2]);
    if (Math.max(a.y, b.y, c.y) < .08) continue;
    n.crossVectors(ab.subVectors(b, a), ac.subVectors(c, a));
    const weight = n.length() * (.65 + .45 * Math.max(0, (a.y + b.y + c.y) / 3));
    if (weight < 1e-8) continue;
    area += weight;
    faces.push(i);
    totals.push(area);
  }
  const random = mulberry32(seed);
  const point = new Vector3(), q = new Quaternion(), spin = new Quaternion(), tone = new Color();
  const accents = [];
  let f = 0;
  for (let i = 0; i < count; i++) {
    const target = (i + random()) / count * area;
    while (totals[f] < target && f < totals.length - 1) f++;
    const offset = faces[f];
    const vertex = index[offset];
    a.fromBufferAttribute(pos, vertex);
    b.fromBufferAttribute(pos, index[offset + 1]);
    c.fromBufferAttribute(pos, index[offset + 2]);
    ab.subVectors(b, a);
    ac.subVectors(c, a);
    n.crossVectors(ab, ac).normalize();
    const r = Math.sqrt(random()), t = random();
    point.copy(a).addScaledVector(ab, r * (1 - t)).addScaledVector(ac, r * t).addScaledVector(n, .0016);
    const color = random() > .42 ? .74 + random() * .28 : 1.12 + random() * .47;
    tone.setRGB(colors.getX(vertex), colors.getY(vertex), colors.getZ(vertex)).multiplyScalar(color);
    q.setFromUnitVectors(vertical, n).multiply(spin.setFromAxisAngle(vertical, random() * TAU));
    const w = .006 + random() * .011;
    accents.push({ p: point.toArray(), s: [w, .0016, w * (.41 + random() * .34)], c: "#" + tone.getHexString(),
      a: .15 + random() * .20, rotation: q.toArray() });
  }
  return accents;
}

export function createShrekStatues(placements, heightAt, { mobile = false, version = "sculpted", onSculptureReady = () => {} } = {}) {
  const group = new Group();
  group.name = "初代史莱克七怪雕像";
  const frustum = new Frustum(), viewProjection = new Matrix4(), bounds = new Sphere(), size = new Vector3();
  const nearRange = mobile ? 3.6 : 5.0;
  const splatRange = mobile ? 2.0 : 3.0;
  const detail = mobile ? "mobile" : "desktop";
  let disposed = false;
  const states = placements.map(({ id, x, z, yaw = 0, height, radius }) => {
    const anchor = new Group(), tangSan = id === "tang-san";
    const pedestalHeight = shrekPedestalHeight(radius), baseRadius = radius / height, baseHeight = pedestalHeight / height;
    anchor.name = shrekStatueNames[id];
    anchor.position.set(x, heightAt(x, z) + pedestalHeight, z);
    anchor.rotation.y = yaw;
    anchor.scale.setScalar(height);
    const distant = buildStatue(id, baseRadius, baseHeight, 0);
    const cullingBounds = distant.geometry.boundingSphere.clone();
    // Include the full height and pedestal footprint even if the far mesh is slimmer than the sculpt.
    cullingBounds.union(new Sphere(new Vector3(0, (1 - baseHeight) / 2, 0), Math.hypot((1 + baseHeight) / 2, baseRadius)));
    anchor.add(distant);
    group.add(anchor);
    const handSculpture = version === "original" ? undefined : handSculptures.get(id);
    const gaussianOnly = !!handSculpture && version === "gaussian";
    const hasSculpture = version !== "original" && shrekHasSculpture(id, mobile);
    const hasDistantSculpture = hasSculpture && Object.hasOwn(sculptureFiles, sculpturePath(id, "distant"));
    const sculptureRange = tangSan ? (mobile ? 9 : 10) : (mobile ? 4.6 : 6);
    return { id, anchor, distant, cullingBounds, baseRadius, baseHeight, tangSan, handSculpture, gaussianOnly,
      hasSculpture, hasDistantSculpture, sculptureRange, near: null, nameplate: null, batch: null,
      sculpture: null, distantSculpture: null, pedestal: null, requestedSculpture: false,
      requestedDistantSculpture: false, sculptureLoadFailed: false };
  });
  group.userData.update = (camera, seconds = 0, daylight = 1) => {
    frustum.setFromProjectionMatrix(viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
      camera.coordinateSystem, camera.reversedDepth);
    for (const state of states) {
      const { id, anchor, distant, cullingBounds, tangSan, handSculpture, gaussianOnly,
        hasSculpture, hasDistantSculpture, sculptureRange } = state;
      anchor.updateWorldMatrix(true, false);
      bounds.copy(cullingBounds).applyMatrix4(anchor.matrixWorld);
      if (!frustum.intersectsSphere(bounds)) {
        anchor.visible = false;
        continue;
      }
      anchor.visible = true;
      const distance = camera.position.distanceTo(bounds.center) / size.setFromMatrixScale(anchor.matrixWorld).y;
      const showingDetail = state.pedestal?.visible && !state.distantSculpture?.visible;
      const sculptureNearby = distance < sculptureRange * (showingDetail ? 1.10 : 1);
      const wantsSculpture = sculptureNearby && hasSculpture;
      if (wantsSculpture && !state.requestedSculpture) {
        state.requestedSculpture = true;
        if (handSculpture) {
          mountSculpture(state, buildHandSculpture(id, handSculpture, mobile ? 1 : 2), mobile);
        } else {
          void loadSculpture(id, detail).then((sculpture) => {
            if (disposed) return;
            if (sculpture) mountSculpture(state, sculpture.clone(), mobile);
            else state.sculptureLoadFailed = true;
            onSculptureReady();
          });
        }
      }
      if (hasDistantSculpture && (!wantsSculpture || state.sculptureLoadFailed) && !state.requestedDistantSculpture) {
        state.requestedDistantSculpture = true;
        void loadSculpture(id, "distant").then((sculpture) => {
          if (disposed) return;
          if (sculpture) mountSculpture(state, sculpture.clone(), mobile, "distantSculpture");
          onSculptureReady();
        });
      }
      const detailed = !!state.sculpture && (wantsSculpture || (hasDistantSculpture && !state.distantSculpture));
      const simplified = !detailed && !!state.distantSculpture;
      const carved = detailed || simplified;
      const close = !carved && distance < nearRange * (state.near?.visible ? 1.10 : 1);
      if (close && !state.near) {
        state.near = buildStatue(id, state.baseRadius, state.baseHeight, mobile ? 1 : 2);
        anchor.add(state.near);
      }
      if ((close || carved) && !state.nameplate) {
        if (nameAtlas === undefined) nameAtlas = createNameAtlas();
        if (nameAtlas) {
          state.nameplate = makeNameplate(id, state.baseRadius, state.baseHeight, nameAtlas);
          anchor.add(state.nameplate);
        }
      }
      distant.visible = !close && !carved;
      if (state.near) state.near.visible = close;
      if (state.pedestal) state.pedestal.visible = carved;
      if (state.sculpture) state.sculpture.visible = detailed && !gaussianOnly;
      if (state.distantSculpture) state.distantSculpture.visible = simplified;
      if (state.nameplate) state.nameplate.visible = distance < splatRange;
      const detailedSplats = detailed && handSculpture && (gaussianOnly || distance < splatRange);
      if (detailedSplats || (distance < splatRange && close && !handSculpture)) {
        if (!state.batch) {
          if (detailedSplats) {
            state.batch = createSculptureSplats(state.sculpture.geometry, {
              mobile, standalone: gaussianOnly, densityAt: handSculpture.densityAt,
            });
          } else {
            const count = mobile ? (tangSan ? 112 : 72) : (tangSan ? 288 : 176);
            const batch = new GaussianBatch(surfaceSplats(state.near.geometry, count, id.length * 407), { blend: "alpha" });
            batch.mesh.geometry.boundingSphere = state.near.geometry.boundingSphere.clone();
            batch.mesh.geometry.boundingSphere.radius += .075;
            batch.mesh.frustumCulled = true;
            batch.mesh.name = "stone-gaussian-patina";
            state.batch = batch;
          }
          anchor.add(state.batch.mesh);
        }
        state.batch.mesh.material.uniforms.tint.value.setRGB(.62 + daylight * .38, .73 + daylight * .27, .84 + daylight * .16);
        const fade = 1 - smoothstep(splatRange * .76, splatRange, distance);
        state.batch.update(camera, 0, seconds, gaussianOnly ? 1 : fade * (detailedSplats ? .12 : 1));
      } else if (state.batch) {
        state.batch.mesh.visible = false;
      }
    }
  };
  group.userData.stats = () => {
    const statues = states.map(({ id, anchor, near, distant, nameplate, batch, sculpture, distantSculpture, pedestal, gaussianOnly }) => {
      const mesh = near?.visible ? near : distant, visible = anchor.visible;
      const sculpted = pedestal?.visible ?? false;
      const figure = distantSculpture?.visible ? distantSculpture : sculpture;
      const triangles = sculpted ? (pedestal.geometry.index.count + (figure?.visible ? figure.geometry.index.count : 0)) / 3
        : mesh.geometry.index.count / 3;
      const quality = (near?.visible || sculpted) && !distantSculpture?.visible ? detail : "distant";
      return { id, visible, quality,
        model: sculpted ? (gaussianOnly ? "gaussian" : "sculpted") : "original",
        triangles: visible ? triangles + (nameplate?.visible ? 2 : 0) : 0,
        splats: batch?.count ?? 0,
        visibleSplats: visible && batch?.mesh.visible ? batch.count : 0, gaussianBytes: batch?.instanceBytes ?? 0 };
    });
    return { count: statues.length, statues, triangles: statues.reduce((n, statue) => n + statue.triangles, 0),
      splats: statues.reduce((n, statue) => n + statue.splats, 0),
      visibleSplats: statues.reduce((n, statue) => n + statue.visibleSplats, 0),
      gaussianBytes: statues.reduce((n, statue) => n + statue.gaussianBytes, 0) };
  };
  group.userData.dispose = () => {
    disposed = true;
    for (const { distant, near, nameplate, batch, pedestal, sculpture, handSculpture } of states) {
      distant.geometry.dispose();
      near?.geometry.dispose();
      nameplate?.geometry.dispose();
      batch?.dispose();
      pedestal?.geometry.dispose();
      if (handSculpture) sculpture?.geometry.dispose();
    }
    group.removeFromParent();
  };
  return group;
}
