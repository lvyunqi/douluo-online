import {
  BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Group, MathUtils,
  Mesh, MeshStandardMaterial, SphereGeometry,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const TAU = 2 * Math.PI;
export const RABBIT_HOP_SECONDS = 0.6;

export function rabbitLift(seconds) {
  return 0.16 * Math.sin(Math.PI * MathUtils.euclideanModulo(seconds / RABBIT_HOP_SECONDS, 1));
}

export const butterflyVariants = [
  { id: "amber", name: "琥珀橙", colors: [0x482620, 0xee8c2f, 0xf7bc55, 0xffebbc] },
  { id: "lake-blue", name: "湖蓝", colors: [0x272941, 0x488cc2, 0x81cfd7, 0xe8f7d6] },
  { id: "pale-gold", name: "浅金", colors: [0x544535, 0xf5d47c, 0xffefac, 0xfff6dc] },
  { id: "lilac", name: "丁香紫", colors: [0x302347, 0x9165ca, 0xc4a0ed, 0xf0dbff] },
  { id: "jade", name: "翡翠绿", colors: [0x1e4639, 0x48ad70, 0xa2db85, 0xf0ecac] },
  { id: "rose", name: "蔷薇粉", colors: [0x673c58, 0xf08cb2, 0xfbc3d5, 0xffeddd] },
  { id: "ink", name: "墨白", colors: [0x272a34, 0xe4e8e9, 0x9ba8bb, 0xfaf8ec] },
  { id: "cinnabar", name: "朱砂红", colors: [0x472126, 0xcc4342, 0xf77a54, 0xffe5b8] },
];
const butterflyColors = butterflyVariants.map(({ colors }) => colors);
const birdColors = [
  [0x293348, 0x41526a, 0xc38065, 0xf1dfc6],
  [0x30433f, 0x61766b, 0xc5a278, 0xf3e8d3],
];
const rabbitColors = [
  [0x976851, 0xbe8867, 0xecd9bb, 0xc9908a],
  [0x756d64, 0xaa9a86, 0xe0d5c0, 0xc59396],
];
const eye = 0x221c21;

function tint(geometry, hex) {
  const { r, g, b } = new Color(hex);
  const colors = new Float32Array(geometry.attributes.position.count * 3);
  for (let i = 0; i < colors.length; i += 3) {
    colors[i] = r;
    colors[i + 1] = g;
    colors[i + 2] = b;
  }
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  return geometry;
}

function disk(x, z, rx, rz) {
  return Array.from({ length: 8 }, (_, i) => [
    x + rx * Math.cos(i * TAU / 8), z + rz * Math.sin(i * TAU / 8),
  ]);
}

function panel(center, points, hex, surface) {
  const vertices = [];
  for (let i = 0; i < points.length; i++) {
    for (const [x, z] of [center, points[i], points[(i + 1) % points.length]]) {
      vertices.push(x, surface(x, z), z);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(vertices, 3));
  geometry.computeVertexNormals();
  return tint(geometry, hex);
}

function butterflyModel({ oval, part }, [border, main, light, spots]) {
  const camber = (x, z) => -0.2 * x * z;
  const top = (x, z) => camber(x, z) + 0.0012;
  const bottom = (x, z) => camber(x, z) - 0.0012;
  const offset = (surface, amount) => (x, z) => surface(x, z) + amount;
  const fore = [[0, -0.018], [0.041, -0.068], [0.126, -0.076], [0.153, -0.049],
    [0.137, -0.015], [0.103, 0.012], [0.062, 0.019], [0.009, 0.009]];
  const hind = [[0.003, 0.003], [0.071, -0.007], [0.12, 0.016], [0.119, 0.039],
    [0.107, 0.055], [0.092, 0.057], [0.083, 0.068], [0.073, 0.059],
    [0.055, 0.063], [0.037, 0.054], [0.016, 0.033]];
  const wingPieces = [
    panel([0.058, 0.027], hind, border, camber),
    panel([0.059, -0.026], fore, border, offset(camber, 0.0004)),
  ];
  for (const side of [1, -1]) {
    const surface = side > 0 ? top : bottom;
    wingPieces.push(
      panel([0.05, -0.021], [[0.008, -0.016], [0.046, -0.055], [0.119, -0.063],
        [0.133, -0.045], [0.115, -0.02], [0.092, -0.012]], main, surface),
      panel([0.048, 0.001], [[0.01, -0.011], [0.099, -0.012], [0.115, -0.013],
        [0.091, 0.007], [0.061, 0.01], [0.01, 0.006]], light, surface),
      panel([0.052, 0.034], [[0.014, 0.018], [0.062, 0.017], [0.101, 0.022],
        [0.106, 0.034], [0.094, 0.049], [0.074, 0.053], [0.05, 0.047], [0.03, 0.038]], main, surface),
    );
    const mark = offset(surface, side * 0.0007);
    for (const [x, z, r] of [[0.123, -0.066, 0.0035], [0.14, -0.053, 0.0041],
      [0.131, -0.033, 0.0035], [0.112, 0.032, 0.0036], [0.101, 0.046, 0.003],
      [0.054, 0.033, 0.008]]) {
      wingPieces.push(panel([x, z], disk(x, z, r, r * 0.63), spots, mark));
    }
  }
  const wing = part(wingPieces);
  const body = part([
    oval(border, 0.008, 0.009, 0.037, 0, 0, 0.003),
    oval(0x282529, 0.01, 0.01, 0.014, 0, 0, -0.023),
    oval(border, 0.0014, 0.0014, 0.024, -0.004, 0.009, -0.042, 0.38, -0.25),
    oval(border, 0.0014, 0.0014, 0.024, 0.004, 0.009, -0.042, 0.38, 0.25),
  ]);
  return () => {
    const object = new Group(), wings = bilateral(wing, 0.005, 0.001);
    object.add(body(), ...wings);
    return {
      object,
      pose(seconds, moving = true) {
        const wave = Math.sin(TAU * seconds * (moving ? 7.4 : 2.2));
        const angle = moving ? 0.43 + 0.8 * wave : 1.07 + 0.23 * wave;
        wings[0].rotation.z = -angle;
        wings[1].rotation.z = angle;
      },
    };
  };
}

function birdModel({ oval, part }, [dark, back, throat, breast]) {
  const wing = part([
    panel([0.104, 0.005], [[0, -0.045], [0.083, -0.072], [0.179, -0.051], [0.304, 0.024],
      [0.324, 0.06], [0.29, 0.055], [0.255, 0.056], [0.261, 0.071], [0.194, 0.056],
      [0.111, 0.06], [0.036, 0.027], [0, 0.043]], dark, (x) => -0.035 * x),
    panel([0.102, -0.025], [[0.014, -0.045], [0.082, -0.059], [0.163, -0.043], [0.224, -0.012],
      [0.177, -0.014], [0.142, 0.009], [0.083, 0.018], [0.014, 0.018]], back, (x) => 0.002 - 0.035 * x),
    panel([0.081, 0.004], [[0.001, -0.037], [0.08, -0.044], [0.16, -0.013], [0.15, 0.014],
      [0.085, 0.027], [0.004, 0.025]], breast, (x) => -0.002 - 0.035 * x),
  ]);
  const body = part([
    oval(dark, 0.051, 0.046, 0.116, 0, 0.012, 0.011),
    oval(breast, 0.044, 0.034, 0.093, 0, -0.016, -0.002, -0.13),
    oval(dark, 0.038, 0.038, 0.048, 0, 0.023, -0.086),
    oval(throat, 0.033, 0.024, 0.036, 0, 0.005, -0.105, 0.23),
    oval(0x362c30, 0.014, 0.008, 0.026, 0, 0.022, -0.127),
    ...[-1, 1].map((side) => oval(eye, 0.005, 0.006, 0.006, side * 0.033, 0.035, -0.102)),
  ]);
  const tail = part([
    panel([0, 0.045], [[-0.027, 0], [0.027, 0], [0.059, 0.118],
      [0.026, 0.15], [0.003, 0.071], [-0.026, 0.15], [-0.059, 0.118]], dark, (x, z) => -z * 0.13),
  ]);
  return () => {
    const object = new Group(), wings = bilateral(wing, 0.033, 0.018);
    const fork = tail();
    fork.position.set(0, 0.004, 0.083);
    object.add(body(), fork, ...wings);
    return {
      object,
      pose(seconds, moving = true) {
        const glide = MathUtils.smoothstep(Math.cos(seconds * 2.05), -0.6, 0.74);
        const beat = Math.sin(TAU * seconds * 4.8);
        const angle = moving ? 0.12 + beat * (0.65 - 0.56 * glide) : 0.12;
        wings[0].rotation.z = -angle;
        wings[1].rotation.z = angle;
        fork.rotation.x = (moving ? 0.055 : 0.02) * Math.sin(seconds * 5);
      },
    };
  };
}

function rabbitModel({ oval, part }, [coat, warm, cream, inner]) {
  const chest = part([
    oval(coat, 0.106, 0.124, 0.179, 0, 0.015, 0.018, 0.14),
    oval(warm, 0.092, 0.103, 0.111, 0, 0.06, 0.062, 0.28),
    oval(cream, 0.071, 0.084, 0.103, 0, -0.028, -0.055),
    oval(cream, 0.045, 0.052, 0.051, 0, 0.019, 0.185, -0.6),
  ]);
  const face = part([
    oval(coat, 0.081, 0.091, 0.092, 0, 0.014, -0.008, -0.13),
    oval(warm, 0.068, 0.062, 0.08, 0, 0.034, -0.019),
    oval(cream, 0.057, 0.042, 0.049, 0, -0.018, -0.073),
    oval(0x6c4548, 0.017, 0.011, 0.013, 0, -0.006, -0.116),
    ...[-1, 1].flatMap((side) => [
      oval(eye, 0.015, 0.016, 0.014, side * 0.068, 0.032, -0.044),
      oval(0xfff5e3, 0.004, 0.004, 0.004, side * 0.08, 0.039, -0.047),
    ]),
  ]);
  const ear = part([
    oval(coat, 0.028, 0.101, 0.019, 0, 0.091, 0.001, 0, 0, 8, 8),
    oval(inner, 0.018, 0.075, 0.008, 0, 0.096, -0.014, 0, 0, 8, 8),
  ]);
  const forefoot = part([
    oval(warm, 0.026, 0.062, 0.028, 0, -0.037, 0, 0.17),
    oval(cream, 0.029, 0.026, 0.051, 0, -0.068, -0.022),
  ]);
  const hindfoot = part([
    oval(coat, 0.056, 0.081, 0.089, 0, -0.029, 0.021, -0.19),
    oval(warm, 0.039, 0.025, 0.072, 0, -0.084, -0.012),
  ]);
  return () => {
    const object = new Group(), torso = new Group(), head = new Group();
    torso.position.y = 0.143;
    head.position.set(0, 0.087, -0.123);
    const ears = bilateral(ear, 0.041, 0.069, 0.021);
    const forelegs = bilateral(forefoot, 0.055, 0.095, -0.11);
    const hindlegs = bilateral(hindfoot, 0.075, 0.11, 0.089);
    torso.add(chest(), head);
    head.add(face(), ...ears);
    object.add(torso, ...forelegs, ...hindlegs);
    return {
      object,
      pose(seconds, moving = true) {
        const stride = TAU * seconds / RABBIT_HOP_SECONDS;
        const extension = moving ? Math.sin(stride) : 0;
        torso.rotation.x = extension * 0.13;
        torso.position.y = 0.143 + (moving ? 0.012 * Math.sin(stride - 0.8) : 0.004 * Math.sin(seconds * 4));
        head.rotation.x = (moving ? -0.14 * extension : 0.07 * Math.sin(seconds * 2.2));
        head.rotation.y = moving ? 0 : 0.21 * Math.sin(seconds * 1.3);
        for (let i = 0; i < 2; i++) {
          const side = i === 0 ? -1 : 1;
          const flick = Math.sin(seconds * 4.1 + i * 2.4);
          ears[i].rotation.set(0.25 + (moving ? -0.24 * extension : 0.17 * flick ** 5), 0, -side * 0.19);
          forelegs[i].rotation.x = -0.12 + 0.68 * extension;
          hindlegs[i].rotation.x = 0.08 - 0.85 * extension;
        }
      },
    };
  };
}

function bilateral(part, x, y, z = 0) {
  return [-1, 1].map((side) => {
    const mesh = part();
    mesh.position.set(side * x, y, z);
    mesh.scale.x = side;
    return mesh;
  });
}

/** Models face local -Z and can be sampled at any absolute time. Rabbit paws rest at Y=0. */
export function createWildlifeModels(scope) {
  const material = scope.own(new MeshStandardMaterial({
    vertexColors: true, side: DoubleSide, roughness: 0.91,
  }));
  const catalog = {
    butterfly: { build: butterflyModel, palettes: butterflyColors, variants: [] },
    bird: { build: birdModel, palettes: birdColors, variants: [] },
    rabbit: { build: rabbitModel, palettes: rabbitColors, variants: [] },
  };
  function oval(color, sx, sy, sz, x, y, z, rx = 0, ry = 0, width = 9, height = 6) {
    const sphere = new SphereGeometry(1, width, height);
    const geometry = sphere.toNonIndexed();
    sphere.dispose();
    geometry.deleteAttribute("uv");
    return tint(geometry.scale(sx, sy, sz).rotateX(rx).rotateY(ry).translate(x, y, z), color);
  }
  function part(pieces) {
    const geometry = scope.own(mergeGeometries(pieces));
    for (const piece of pieces) piece.dispose();
    return () => new Mesh(geometry, material);
  }
  return (kind, variant = 0) => {
    const entry = catalog[kind];
    const index = MathUtils.euclideanModulo(variant, entry.palettes.length);
    entry.variants[index] ??= entry.build({ oval, part }, entry.palettes[index]);
    return entry.variants[index]();
  };
}
