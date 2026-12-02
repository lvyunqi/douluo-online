import { BufferGeometry, CatmullRomCurve3, Float32BufferAttribute, Vector3 } from "three";

const ivory = 0xe8dbc1, hairStone = 0xd8c9ab, litHair = 0xe2d2b5;
const lidStone = 0xd4c5aa, eyeStone = 0xe2d3ba;
const tau = Math.PI * 2;

// Y, temples, face depth, back of the skull. The higher density rows sit
// around the eyes, lips and nose where the relief changes fastest.
const skull = [
  [.844, .015, .020, -.015], [.852, .025, .035, -.029],
  [.864, .034, .043, -.041], [.879, .040, .043, -.048],
  [.895, .047, .045, -.052], [.909, .050, .043, -.055],
  [.924, .049, .043, -.056], [.941, .050, .045, -.056],
  [.954, .047, .041, -.052], [.969, .033, .025, -.039],
  [.978, .019, .014, -.027], [.983, .001, -.003, -.004],
];

const faceRows = [
  .844, .849, .856, .862, .867, .872, .875, .877, .880, .883, .887, .891, .895, .898,
  .902, .905, .908, .911, .914, .9165, .919, .922, .925, .929, .933, .939, .945, .952,
  .959, .968, .975, .983,
];
const mobileRows = [
  .844, .852, .861, .870, .875, .880, .886, .892, .898, .905, .911,
  .915, .919, .924, .930, .939, .948, .960, .972, .983,
];

function exponent(a, b) {
  return Math.exp(-(a * a + b * b));
}

function skullSection(y) {
  let row = 0;
  while (row + 2 < skull.length && y > skull[row + 1][0]) row++;
  const a = skull[row], b = skull[row + 1];
  const t = (y - a[0]) / (b[0] - a[0]);
  const before = skull[Math.max(0, row - 1)], after = skull[Math.min(skull.length - 1, row + 2)];
  const sample = (i) => {
    const d0 = (b[i] - before[i]) / (b[0] - before[0]) * (b[0] - a[0]);
    const d1 = (after[i] - a[i]) / (after[0] - a[0]) * (b[0] - a[0]);
    return a[i] + t * (d0 + t * (3 * (b[i] - a[i]) - 2 * d0 - d1 +
      t * (2 * (a[i] - b[i]) + d0 + d1)));
  };
  return [sample(1), sample(2), sample(3)];
}

function facialRelief(x, y) {
  const u = Math.abs(x);
  const eyeLine = .917 + (u - .022) * .125 + x * .018;
  const bridge = .013 * exponent(u / .0091, (y - .912) / .017);
  const noseTip = .018 * exponent(u / .0100, (y - .8993) / .0084);
  const alar = .008 * exponent((u - .0092) / .0047, (y - .895) / .0051);
  const nostril = -.005 * exponent((u - .0084) / .0030, (y - .8923) / .0019);
  const socket = -.009 * exponent((u - .022) / .012, (y - eyeLine) / .0065);
  const eye = .0026 * exponent((u - .022) / .009, (y - eyeLine - .0007) / .0031);
  const brow = .0057 * exponent((u - .022) / .014, (y - eyeLine - .0095) / .0043);
  const glabella = .0032 * exponent(u / .009, (y - .927) / .010);
  const cheek = .0068 * exponent((u - .033) / .015, (y - .904) / .012);
  const cheekHollow = -.0022 * exponent((u - .037) / .012, (y - .887) / .010);
  const philtrum = .0033 * exponent((u - .0037) / .0028, (y - .8855) / .0045);
  const lipY = .879 + .0012 * exponent((u - .006) / .0037, 0) - .055 * u;
  const mouth = .0043 * exponent(u / .014, (y - lipY - .0023) / .0042) -
    .0034 * exponent(u / .017, (y - lipY) / .0016) +
    .0037 * exponent(u / .013, (y - lipY + .0034) / .0037);
  const chin = .0078 * exponent(u / .018, (y - .862) / .0075);
  const labiomentalFold = -.0029 * exponent(u / .013, (y - .870) / .0029);
  return bridge + noseTip + alar + nostril + socket + eye + brow + glabella + cheek + cheekHollow +
    philtrum + mouth + chin + labiomentalFold;
}

function surfaceZ(x, y, width, forward, back) {
  const angular = Math.sqrt(Math.max(0, 1 - (x / width) ** 2));
  const mid = (forward + back) * .5;
  const face = mid + (forward - mid) * angular ** .63;
  return face + facialRelief(x, y) * Math.min(1, angular * 2);
}

function mesh(positions, indices, uv) {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function skullGeometry(rows, columns) {
  const positions = [], uv = [], indices = [];
  for (const [j, y] of rows.entries()) {
    const [width, forward, back] = skullSection(y);
    for (let i = 0; i <= columns; i++) {
      const angle = (i / columns - .5) * tau;
      const x = Math.sin(angle) * width, cos = Math.cos(angle), mid = (forward + back) * .5;
      const z = cos >= 0 ? surfaceZ(x, y, width, forward, back) : mid + (mid - back) * cos;
      positions.push(x, y - .005 * Math.max(0, (.906 - y) / .062), z);
      uv.push(i / columns, (y - .83) / .16);
      if (j && i < columns) {
        const a = (j - 1) * (columns + 1) + i, b = a + columns + 1;
        indices.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
  }
  return mesh(positions, indices, uv);
}

function eyeSurface(skin) {
  const triangles = [];
  const position = skin.attributes.position, indices = skin.index.array;
  for (let i = 0; i < indices.length; i += 3) {
    const triangle = Array.from(indices.subarray(i, i + 3), vertex => [
      position.getX(vertex), position.getY(vertex), position.getZ(vertex),
    ]);
    if (triangle.every(([, y]) => y < .907) || triangle.every(([, y]) => y > .929) ||
      triangle.every(([, , z]) => z < .009)) continue;
    triangles.push(triangle);
  }
  return (x, y) => {
    let nearest = -Infinity;
    for (const [[ax, ay, az], [bx, by, bz], [cx, cy, cz]] of triangles) {
      const area = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
      if (Math.abs(area) < 1e-9) continue;
      const u = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / area;
      const v = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / area;
      const w = 1 - u - v;
      if (u >= -1e-6 && v >= -1e-6 && w >= -1e-6) nearest = Math.max(nearest, az * u + bz * v + cz * w);
    }
    return Number.isFinite(nearest) ? nearest : surfaceZ(x, y, ...skullSection(y));
  };
}

function sculptEyes(s, skin) {
  const depth = eyeSurface(skin);
  for (const side of [-1, 1]) {
    const positions = [], uv = [], indices = [];
    const desktop = s.quality >= 2;
    const columns = desktop ? 10 : 6;
    const rows = 3;
    const upper = [], lower = [];
    for (let i = 0; i <= columns; i++) {
      const u = i / columns, spread = Math.max(.035, Math.sin(Math.PI * u)) ** .72;
      const x = side * (.0105 + .025 * u), mid = .917 + (Math.abs(x) - .022) * .125 + x * .018;
      for (let j = 0; j <= rows; j++) {
        const v = j / rows, y = mid + spread * (-.0023 + .0061 * v);
        const z = depth(x, y) + .00065 + Math.sin(Math.PI * v) * spread * .0011;
        positions.push(x, y, z);
        uv.push(u, v);
        if (i && j) {
          const a = i * (rows + 1) + j, b = a - rows - 1;
          if (side > 0) indices.push(b - 1, a - 1, b, b, a - 1, a);
          else indices.push(b - 1, b, a - 1, b, a, a - 1);
        }
        if (i % 2 === 0 && j === 0) lower.push([x, y, z]);
        if (i % 2 === 0 && j === rows) upper.push([x, y, z]);
      }
    }
    s.add(mesh(positions, indices, uv), eyeStone);
    const upperShape = [upper[0], upper[Math.floor(upper.length / 2)], upper.at(-1)];
    s.ribbon(upperShape, [.0004, .00110, .00020], lidStone, .55);
    if (desktop) {
      const lowerShape = [lower[0], lower[Math.floor(lower.length / 2)], lower.at(-1)];
      s.ribbon(lowerShape, [.00025, .00068, .00020], ivory, .55);
      const x = side * .0228, y = .918 + x * .018;
      const z = depth(x, y) + .0018;
      s.form([x, y, z], [.0025, .00245, .00065], lidStone);
    }
  }
}

function ear(s, side) {
  const spots = s.quality >= 2 ? 12 : 8;
  const positions = [], uv = [], indices = [];
  for (const [j, [radius, shift]] of [[.015, .003], [.42, .002], [.76, .008], [1, .004], [.8, -.003]].entries()) {
    for (let i = 0; i <= spots; i++) {
      const theta = i * tau / spots;
      const x = side * (.048 + shift + Math.sin(theta) * radius * .0035);
      const y = .899 + (Math.sin(theta) * .020 + Math.cos(theta) * .0028) * radius;
      const z = -.007 + (Math.cos(theta) * .012 - Math.sin(theta) * .006) * radius;
      positions.push(x, y, z);
      uv.push(i / spots, j / 4);
      if (!j || i === spots) continue;
      const b = j * (spots + 1) + i, a = b - spots - 1;
      if (side > 0) indices.push(a, a + 1, b, b, a + 1, b + 1);
      else indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  s.add(mesh(positions, indices, uv), ivory);
}

function hairCap(rows, columns) {
  const positions = [], uv = [], indices = [];
  for (let j = 0; j <= rows; j++) {
    const fraction = j / rows;
    for (let i = 0; i <= columns; i++) {
      const a = i * tau / columns, front = Math.max(0, Math.cos(a));
      const angle = a - .48 * (1 - fraction) + Math.sin(a * 2) * .11 * fraction;
      const hairline = .815 + front ** .63 * .135 + front * Math.sin(a + .45) * .010;
      const radius = Math.max(.018, Math.sin(fraction * Math.PI * .51));
      const furrow = 1 + .038 * Math.cos(a * 11 + fraction * 4) + .018 * Math.sin(a * 17);
      const x = -.011 * (1 - fraction) + Math.sin(angle) * (.054 + .008 * fraction * (1 - front)) * radius * furrow;
      const y = .995 + (hairline - .995) * fraction ** 1.52 + Math.cos(a * 8) * .0015 * fraction;
      const z = -.011 - .007 * fraction * (1 - front) + Math.cos(angle) * (.057 + .007 * (1 - front)) * radius * furrow;
      positions.push(x, y, z);
      uv.push(i / columns, fraction);
      if (!j || i === columns) continue;
      const b = j * (columns + 1) + i, c = b - columns - 1;
      indices.push(c, b, c + 1, c + 1, b, b + 1);
    }
  }
  return mesh(positions, indices, uv);
}

function sweptLock(s, points, widths, outward, color) {
  const curve = new CatmullRomCurve3(points.map(point => new Vector3(...point)));
  const facing = new Vector3(...outward).normalize();
  const center = new Vector3(), tangent = new Vector3(), cross = new Vector3(), normal = new Vector3();
  const positions = [], uv = [], indices = [];
  const rows = s.quality >= 2 ? 8 : 5, sides = s.quality >= 2 ? 6 : 5;
  for (let j = 0; j <= rows; j++) {
    const u = j / rows, t = u * (widths.length - 1), sample = Math.min(widths.length - 2, Math.floor(t));
    const width = widths[sample] + (widths[sample + 1] - widths[sample]) * (t - sample);
    curve.getPoint(u, center);
    curve.getTangent(u, tangent);
    cross.crossVectors(tangent, facing).normalize();
    normal.crossVectors(cross, tangent).normalize();
    for (let i = 0; i <= sides; i++) {
      const a = i * tau / sides, c = Math.cos(a), n = Math.sin(a);
      positions.push(center.x + width * (cross.x * c + normal.x * n * .51),
        center.y + width * (cross.y * c + normal.y * n * .51),
        center.z + width * (cross.z * c + normal.z * n * .51));
      uv.push(u, i / sides);
      if (!j || i === sides) continue;
      const b = j * (sides + 1) + i, p = b - sides - 1;
      indices.push(p, b, p + 1, b, b + 1, p + 1);
    }
  }
  s.add(mesh(positions, indices, uv), color);
}

function sculptHair(s) {
  s.add(hairCap(s.quality >= 2 ? 10 : 7, s.quality >= 2 ? 24 : 16), hairStone);
  // Each turning lock leaves the cheek open and tapers toward the back.
  for (const side of [-1, 1]) {
    const rise = side > 0 ? -.008 : 0;
    sweptLock(s, [[side * .005, .957 + rise, .033], [side * .021, .979 + rise, .0315],
      [side * .040, .970 + rise, .023], [side * .058, .947 + rise * .42, .004], [side * .070, .936, -.026]],
      [.006, .011, .011, .007, .0008], [side * .38, .46, 1], litHair);
    sweptLock(s, [[side * .028, .974 + rise, .022], [side * .046, .954, .019],
      [side * .056, .931, .008], [side * .066, .921, -.017], [side * .079, .927, -.043]],
      [.0045, .010, .011, .008, .0009], [side, .10, .55], hairStone);
    sweptLock(s, [[side * .051, .947, -.007], [side * .054, .915, -.016],
      [side * .061, .888, -.033], [side * .077, .876, -.055], [side * .087, .884, -.078]],
      [.005, .011, .013, .009, .001], [side, .14, .28], litHair);
    sweptLock(s, [[side * .038, .951, -.040], [side * .052, .908, -.048],
      [side * .055, .871, -.058], [side * .045, .824, -.073], [side * .062, .796, -.085]],
      [.011, .016, .017, .012, .001], [side, .05, -.45], hairStone);
  }
  sweptLock(s, [[-.004, .976, -.027], [.003, .950, -.055], [-.002, .890, -.073],
    [.014, .836, -.081], [.008, .791, -.084]], [.009, .020, .024, .016, .001], [0, .1, -1], litHair);
}

export function sculptDaiMubaiHead(s) {
  const desktop = s.quality >= 2;
  s.profile([
    [0, .822, 0, .033, .029], [0, .836, -.001, .029, .028],
    [0, .852, -.004, .026, .025], [0, .875, -.006, .026, .026],
    [0, .882, -.007, .021, .023],
  ], ivory);
  const skin = skullGeometry(desktop ? faceRows : mobileRows, desktop ? 34 : 20);
  s.add(skin, ivory);
  ear(s, -1);
  ear(s, 1);
  sculptEyes(s, skin);
  sculptHair(s);
}
