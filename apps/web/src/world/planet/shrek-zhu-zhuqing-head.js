import { BufferGeometry, CatmullRomCurve3, Color, Float32BufferAttribute, Vector3 } from "three";

const ivory = 0xe5dbc8, hairStone = 0xd4c9b6, lockStone = 0xdfd3c0;
const inset = new Color(0xb6a998), lidStone = new Color(0x9b8d7a);
const irisStone = new Color(0x8b8171), lipStone = new Color(0xc7b7a3);
const originX = .012, originZ = .006, tau = Math.PI * 2;

// Contours run from the chin to the crown, with denser rows near facial relief.
const contours = [
  [.849, .010, .020, -.016], [.853, .020, .027, -.024],
  [.861, .028, .033, -.033], [.874, .035, .039, -.039],
  [.888, .041, .041, -.044], [.902, .045, .042, -.049],
  [.916, .046, .042, -.053], [.933, .045, .044, -.055],
  [.948, .042, .040, -.052], [.962, .031, .026, -.041],
  [.971, .018, .010, -.027], [.976, .001, -.008, -.010],
];
const desktopRows = [
  .849, .853, .857, .862, .866, .870, .874, .877, .880, .883, .886, .889,
  .892, .895, .898, .901, .905, .908, .911, .913, .915, .917, .919, .921,
  .923, .926, .93, .934, .940, .946, .953, .961, .970, .976,
];
const mobileRows = [
  .849, .855, .863, .871, .877, .881, .886, .891, .897, .902, .908,
  .912, .915, .918, .921, .925, .931, .941, .952, .963, .976,
];

function bell(x, y) {
  return Math.exp(-(x * x + y * y));
}

function profile(y) {
  let i = 0;
  while (i < contours.length - 2 && y > contours[i + 1][0]) i++;
  const a = contours[i], b = contours[i + 1];
  const before = contours[Math.max(0, i - 1)], after = contours[Math.min(contours.length - 1, i + 2)];
  const span = b[0] - a[0], t = (y - a[0]) / span;
  const t2 = t * t, t3 = t2 * t;
  return [1, 2, 3].map(axis => {
    const inSlope = (b[axis] - before[axis]) / (b[0] - before[0]) * span;
    const outSlope = (after[axis] - a[axis]) / (after[0] - a[0]) * span;
    return (2 * t3 - 3 * t2 + 1) * a[axis] + (t3 - 2 * t2 + t) * inSlope +
      (-2 * t3 + 3 * t2) * b[axis] + (t3 - t2) * outSlope;
  });
}

function eyeLine(x) {
  return .917 + (Math.abs(x) - .020) * .14 - x * .015;
}

function expression(x, y) {
  const u = Math.abs(x);
  const eyeY = y - eyeLine(x);
  const eyeRecess = -.0035 * bell((u - .021) / .014, eyeY / .0063);
  const browArch = eyeY - .0080 - .0016 * bell((u - .024) / .010, 0);
  const brow = .0030 * bell((u - .022) / .013, browArch / .0038);
  const cheek = .0045 * bell((u - .027) / .015, (y - .900) / .0145) -
    .0008 * bell((u - .034) / .015, (y - .882) / .010);
  const nasalBridge = .008 * bell(u / .0096, (y - .910) / .013);
  const noseTip = .011 * bell(u / .0105, (y - .897) / .0104);
  const nostril = .0024 * bell((u - .0067) / .0042, (y - .8926) / .0051) -
    .0010 * bell((u - .0063) / .0027, (y - .8890) / .0022);
  const mouthY = y - .8812 - .00055 * bell((u - .0045) / .0038, 0) + .03 * u;
  const mouth = .0027 * bell(u / .0128, (mouthY - .0021) / .0033) -
    .0018 * bell(u / .014, mouthY / .00135) +
    .0029 * bell(u / .0113, (mouthY + .0032) / .0029);
  const chin = .0046 * bell(u / .013, (y - .861) / .0078);
  const mouthShade = bell(u / .0128, mouthY / .00175);
  const browShade = bell((u - .023) / .012, browArch / .00185);
  return { depth: eyeRecess + brow + cheek + nasalBridge + noseTip + nostril + mouth + chin, mouthShade, browShade };
}

function geometry(positions, uv, indices) {
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(positions, 3));
  g.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

function femaleHead(s, desktop) {
  const positions = [], uv = [], indices = [], details = [];
  const rows = desktop ? desktopRows : mobileRows;
  const columns = desktop ? 44 : 32;
  for (const [j, y] of rows.entries()) {
    const [width, face, back] = profile(y);
    const mid = (face + back) * .5;
    for (let i = 0; i <= columns; i++) {
      const signed = 2 * i / columns - 1, radius = Math.abs(signed);
      const angle = Math.sign(signed) * (radius <= .64 ? radius * 1.13 / .64 :
        1.13 + (radius - .64) * (Math.PI - 1.13) / .36);
      const cosine = Math.cos(angle), x = Math.sin(angle) * width;
      const mark = cosine > 0 ? expression(x, y) : null;
      const z = cosine > 0 ? mid + (face - mid) * cosine ** .67 + mark.depth * Math.min(1, cosine * 1.9) :
        mid + (mid - back) * cosine;
      positions.push(originX + x, y, originZ + z);
      details.push(mark);
      uv.push(i / columns, (y - .84) / .16);
      if (!j || i === columns) continue;
      const a = (j - 1) * (columns + 1) + i, b = a + columns + 1;
      indices.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const head = geometry(positions, uv, indices);
  s.add(head, ivory);
  const colors = head.attributes.color;
  const tone = new Color();
  for (const [i, mark] of details.entries()) {
    if (!mark) continue;
    tone.setRGB(colors.getX(i), colors.getY(i), colors.getZ(i));
    tone.lerp(lidStone, mark.browShade * .30).lerp(lipStone, mark.mouthShade * .56);
    colors.setXYZ(i, tone.r, tone.g, tone.b);
  }
  return head;
}

// Project onto the triangles the renderer uses, so the eyes and the hairline
// follow the head mesh at either detail level.
function frontSurface(head, lowerY, upperY) {
  const triangles = [], { position } = head.attributes;
  const indices = head.index.array;
  for (let i = 0; i < indices.length; i += 3) {
    const triangle = Array.from(indices.subarray(i, i + 3), vertex => [
      position.getX(vertex), position.getY(vertex), position.getZ(vertex),
    ]);
    if (triangle.every(([, y]) => y < lowerY) || triangle.every(([, y]) => y > upperY)) continue;
    triangles.push(triangle);
  }
  return (x, y) => {
    let nearest = -Infinity;
    for (const [[ax, ay, az], [bx, by, bz], [cx, cy, cz]] of triangles) {
      const area = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
      if (area < 1e-9) continue;
      const a = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / area;
      const b = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / area;
      const c = 1 - a - b;
      if (a >= -1e-6 && b >= -1e-6 && c >= -1e-6) nearest = Math.max(nearest, az * a + bz * b + cz * c);
    }
    if (Number.isFinite(nearest)) return nearest;

    const [width, face, back] = profile(y);
    const cosine = Math.sqrt(Math.max(0, 1 - ((x - originX) / width) ** 2));
    const mid = (face + back) * .5;
    return originZ + mid + (face - mid) * cosine ** .67 + expression(x - originX, y).depth * Math.min(1, cosine * 1.9);
  };
}

function sculptEyes(s, head, desktop) {
  const surface = frontSurface(head, .912, .925);
  const columns = desktop ? 16 : 8;
  const rows = desktop ? [0, .17, .38, .57, .75, .89, 1] : [0, .20, .49, .77, .90, 1];
  for (const side of [-1, 1]) {
    const positions = [], uv = [], indices = [];
    for (let i = 0; i <= columns; i++) {
      const u = i / columns, spread = Math.max(.015, Math.sin(Math.PI * u)) ** .81;
      const x = side * (.0075 + .0255 * u), line = eyeLine(x);
      for (const [j, v] of rows.entries()) {
        const y = line + spread * (-.0028 + .0071 * v);
        const lip = .00075 * Math.sin(v * Math.PI) + .00065 * bell(0, (v - .91) / .085);
        const z = surface(originX + x, y) + .00065 + lip * spread;
        positions.push(originX + x, y, z);
        uv.push(u, v);
        if (!i || !j) continue;
        const a = i * rows.length + j, b = a - rows.length;
        if (side > 0) indices.push(b - 1, a - 1, b, b, a - 1, a);
        else indices.push(b - 1, b, a - 1, b, a, a - 1);
      }
    }
    const eye = geometry(positions, uv, indices);
    s.add(eye, ivory);
    const colors = eye.attributes.color, tone = new Color();
    for (let i = 0; i < colors.count; i++) {
      const u = eye.attributes.uv.getX(i), v = eye.attributes.uv.getY(i);
      const corner = Math.sin(Math.PI * u) ** .55;
      const iris = bell((u - .49) / .126, (v - .55) / .50) * .87;
      const lid = (bell(0, (v - .92) / .115) * .85 + bell(0, v / .15) * .30) * corner;
      tone.setRGB(colors.getX(i), colors.getY(i), colors.getZ(i)).lerp(irisStone, iris).lerp(lidStone, lid);
      colors.setXYZ(i, tone.r, tone.g, tone.b);
    }
  }
}

function humanEar(s, side, desktop) {
  const loops = [[.02, .000], [.45, -.001], [.74, .004], [1, .001], [.72, -.005]];
  const count = desktop ? 11 : 7, positions = [], uv = [], indices = [];
  for (const [j, [r, rise]] of loops.entries()) {
    for (let i = 0; i <= count; i++) {
      const a = i * tau / count;
      const x = originX + side * (.043 + rise + r * .002 * Math.sin(a));
      const y = .902 + (.014 * Math.sin(a) + .003 * Math.cos(a)) * r;
      const z = originZ - .006 + (.0076 * Math.cos(a) - .0038 * Math.sin(a)) * r;
      positions.push(x, y, z);
      uv.push(i / count, j / (loops.length - 1));
      if (!j || i === count) continue;
      const v = j * (count + 1) + i, u = v - count - 1;
      if (side > 0) indices.push(u, u + 1, v, v, u + 1, v + 1);
      else indices.push(u, v, u + 1, v, v + 1, u + 1);
    }
  }
  s.add(geometry(positions, uv, indices), ivory);
}

function catEar(s, side) {
  const rim = [[.016, .954], [.023, .969], [.034, .984], [.046, .996], [.050, .995],
    [.052, .982], [.051, .966], [.047, .953], [.037, .947], [.024, .948]];
  const loops = [[.1, -.007], [.58, -.004], [.81, .002], [1, -.002], [.83, -.016], [.05, -.019]];
  const positions = [], uv = [], indices = [];
  for (const [j, [scale, depth]] of loops.entries()) {
    for (const [i, [u, v]] of rim.entries()) {
      const x = .035 + (u - .037) * scale * .89;
      const y = .996 + (.965 + (v - .965) * scale - .996) * .75;
      positions.push(originX + side * x, y, depth + (y - .955) * -.23 + side * .003 * scale);
      uv.push(i / rim.length, j / (loops.length - 1));
      if (!j) continue;
      const a = (j - 1) * rim.length + i, b = a + rim.length;
      const c = (j - 1) * rim.length + (i + 1) % rim.length, d = c + rim.length;
      if (side > 0) indices.push(a, c, b, c, d, b);
      else indices.push(a, b, c, c, b, d);
    }
  }
  const front = positions.length / 3;
  positions.push(originX + side * .035, .97275, -.011,
    originX + side * .035, .97275, -.024);
  uv.push(.5, 0, .5, 1);
  for (let i = 0; i < rim.length; i++) {
    const j = (i + 1) % rim.length, last = (loops.length - 1) * rim.length;
    if (side > 0) indices.push(front, j, i, front + 1, last + i, last + j);
    else indices.push(front, i, j, front + 1, last + j, last + i);
  }
  const ear = geometry(positions, uv, indices);
  s.add(ear, hairStone);
  const colors = ear.attributes.color, tone = new Color();
  for (const i of [...Array.from({ length: rim.length * 2 }, (_, vertex) => vertex), front]) {
    tone.setRGB(colors.getX(i), colors.getY(i), colors.getZ(i)).lerp(inset, i < rim.length || i === front ? .7 : .34);
    colors.setXYZ(i, tone.r, tone.g, tone.b);
  }
}

function sweptCap(s, head, desktop) {
  const rows = desktop ? 13 : 8, columns = desktop ? 44 : 30;
  const positions = [], uv = [], indices = [], streaks = [];
  const surface = frontSurface(head, .890, .976);
  for (let j = 0; j <= rows; j++) {
    const t = j / rows;
    for (let i = 0; i <= columns; i++) {
      const azimuth = i / columns * tau, forward = Math.max(0, Math.cos(azimuth));
      const swell = Math.max(.02, Math.sin(t * Math.PI * .54));
      const angle = azimuth + .10 * Math.sin(azimuth) * t - .035;
      const cosine = Math.cos(angle), sine = Math.sin(angle);
      const sweep = Math.acos(Math.min(1, cosine));
      const hairline = .853 + .080 * forward ** .51 + .023 * bell(sweep / .53, 0);
      const flute = Math.cos(azimuth * (desktop ? 15 : 9) - 7 * t * Math.sin(azimuth));
      const flow = (flute * .029 + .012 * Math.cos(azimuth * 7 + t * 2)) * Math.sin(t * 2.7);
      const ridge = (1 + flow) * swell;
      let x = originX - .002 * t + sine * .050 * ridge;
      const y = .981 + (hairline - .981) * t ** 1.56;
      let z = originZ - .008 - .008 * (1 - forward) * t + cosine * (.057 + .004 * forward * t) * ridge;

      // The scalp meets the front of the head as the swept tufts taper out.
      if (y <= .976) {
        const [width, face, back] = profile(y);
        const localX = sine * width, skinX = originX + localX;
        const mid = (face + back) * .5;
        const skinZ = cosine > 0 ? surface(skinX, y) : originZ + mid + (mid - back) * cosine;
        const relief = .0031 + .0052 * Math.sin(Math.PI * t) + .00065 * flute;
        const outside = (x - skinX) * sine + (z - skinZ) * cosine;
        const close = Math.max(0, relief - outside);
        x += sine * close;
        z += cosine * close;

        const taper = Math.max(0, (t - .55) / .45) ** 2 * Math.min(1, forward * 3);
        x += (skinX + sine * relief - x) * taper;
        z += (skinZ + cosine * relief - z) * taper;
      }
      positions.push(x, y, z);
      streaks.push(-Math.min(0, flute) * Math.sin(t * 2.6));
      uv.push(i / columns, t);
      if (!j || i === columns) continue;
      const a = (j - 1) * (columns + 1) + i, b = a + columns + 1;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const cap = geometry(positions, uv, indices);
  const normals = cap.attributes.normal, normal = new Vector3();
  for (let j = 0; j <= rows; j++) {
    const first = j * (columns + 1), last = first + columns;
    normal.set(normals.getX(first) + normals.getX(last), normals.getY(first) + normals.getY(last),
      normals.getZ(first) + normals.getZ(last)).normalize();
    normals.setXYZ(first, normal.x, normal.y, normal.z);
    normals.setXYZ(last, normal.x, normal.y, normal.z);
  }
  s.add(cap, hairStone);
  const colors = cap.attributes.color, tone = new Color();
  for (const [i, streak] of streaks.entries()) {
    tone.setRGB(colors.getX(i), colors.getY(i), colors.getZ(i)).lerp(inset, streak * .36);
    colors.setXYZ(i, tone.r, tone.g, tone.b);
  }
}

// Along each lock the wide axis follows the hair's flow. A small rippled
// cross-section catches the key light like grooves cut with a chisel.
function lock(s, path, widths, direction, options) {
  const { desktop, color } = options;
  const rows = desktop ? 14 : 8;
  const sides = desktop ? 8 : 6;
  const positions = [], uv = [], indices = [];
  const center = new Vector3(), tangent = new Vector3(), lateral = new Vector3(), normal = new Vector3();
  const outward = new Vector3(...direction).normalize();
  const curve = new CatmullRomCurve3(path.map(p => new Vector3(...p)));
  for (let j = 0; j <= rows; j++) {
    const u = j / rows, t = u * (widths.length - 1), n = Math.min(widths.length - 2, Math.floor(t));
    const width = widths[n] + (widths[n + 1] - widths[n]) * (t - n);
    curve.getPoint(u, center);
    curve.getTangent(u, tangent);
    lateral.crossVectors(tangent, outward).normalize();
    normal.crossVectors(lateral, tangent).normalize();
    for (let i = 0; i <= sides; i++) {
      const a = i / sides * tau, c = Math.cos(a), sin = Math.sin(a);
      const flute = 1 + Math.cos(a * 4 - u * 1.8) * (desktop ? .145 : .07) * Math.max(0, sin);
      const raised = sin * .49 * flute;
      positions.push(center.x + width * (lateral.x * c + normal.x * raised),
        center.y + width * (lateral.y * c + normal.y * raised),
        center.z + width * (lateral.z * c + normal.z * raised));
      uv.push(u, i / sides);
      if (!j || i === sides) continue;
      const p = (j - 1) * (sides + 1) + i, b = p + sides + 1;
      indices.push(p, b, p + 1, b, b + 1, p + 1);
    }
  }
  s.add(geometry(positions, uv, indices), color);
}

function sculptHair(s, head, desktop) {
  sweptCap(s, head, desktop);
  const tail = [
    { path: [[.012, .951, -.047], [.004, .919, -.081], [-.011, .852, -.100], [-.039, .762, -.129],
      [-.076, .671, -.153], [-.111, .594, -.154], [-.152, .556, -.136]],
    widths: [.019, .034, .033, .034, .026, .016, .0009], direction: [-.30, .08, -1], color: hairStone },
    { path: [[.005, .942, -.055], [-.025, .894, -.073], [-.038, .827, -.091], [-.057, .748, -.102],
      [-.094, .665, -.133], [-.129, .613, -.130], [-.170, .588, -.109]],
    widths: [.008, .015, .019, .018, .016, .009, .0007], direction: [-.80, .12, -.55], color: lockStone },
    { path: [[.029, .933, -.055], [.027, .887, -.088], [.022, .826, -.109], [-.004, .745, -.145],
      [-.038, .654, -.164], [-.071, .587, -.171], [-.105, .548, -.151]],
    widths: [.008, .019, .021, .019, .013, .007, .0009], direction: [.20, .06, -1], color: lockStone },
  ];
  if (desktop) tail.push({
    path: [[.014, .946, -.069], [.006, .891, -.109], [-.023, .811, -.131], [-.040, .745, -.156],
      [-.081, .648, -.170], [-.111, .604, -.173]],
    widths: [.005, .009, .010, .010, .007, .001], direction: [-.15, .05, -1], color: lockStone,
  });
  for (const { path, direction, widths, color } of tail) {
    lock(s, path, widths, direction, { desktop, color });
  }
}

export function sculptZhuZhuqingHead(s) {
  const desktop = s.quality >= 2;
  s.profile([[originX, .834, originZ, .026, .024], [originX, .846, originZ - .001, .023, .022],
    [originX, .859, originZ - .004, .021, .021], [originX, .875, originZ - .009, .020, .020]], ivory);
  const head = femaleHead(s, desktop);
  sculptEyes(s, head, desktop);
  for (const side of [-1, 1]) {
    humanEar(s, side, desktop);
    catEar(s, side);
  }
  sculptHair(s, head, desktop);
}
