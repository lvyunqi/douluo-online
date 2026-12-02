import { BufferGeometry, Float32BufferAttribute, Matrix4 } from "three";

const ivory = 0xe4d7bd;
const highlight = 0xece1cb;
const limestone = 0xded0b6;
const fold = 0xc9bba0;
const recess = 0xac9e84;
const chestRelief = new Matrix4().set(
  1, 0, 0, 0,
  0, .80, 0, .187,
  0, -.19, .57, .166,
  0, 0, 0, 1,
);

function geometry(positions, indices, uv) {
  const mesh = new BufferGeometry();
  mesh.setAttribute("position", new Float32BufferAttribute(positions, 3));
  mesh.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  mesh.setIndex(indices);
  mesh.computeVertexNormals();
  return mesh;
}

// Beveled volume. The outer rim follows the underlying clothing and the rise
// controls the crest independently, including plates on sloping shoulders.
function plate(s, outline, center, rise, color) {
  const xyArea = outline.reduce((sum, [x, y], i) => {
    const [nextX, nextY] = outline[(i + 1) % outline.length];
    return sum + x * nextY - nextX * y;
  }, 0);
  const contour = xyArea < 0 ? [...outline].reverse() : outline;
  const positions = [], indices = [], uv = [];
  const count = contour.length;
  for (const [scale, height] of [[1, 0], [.86, .48], [.48, .85]]) {
    for (const [x, y, z] of contour) {
      positions.push(center[0] + (x - center[0]) * scale, center[1] + (y - center[1]) * scale,
        center[2] + (z - center[2]) * scale + rise * height);
      uv.push(x + .5, y);
    }
  }
  const front = positions.length / 3;
  positions.push(center[0], center[1], center[2] + rise, center[0], center[1], center[2] - .013);
  uv.push(center[0] + .5, center[1], center[0] + .5, center[1]);
  for (let i = 0; i < count; i++) {
    const next = (i + 1) % count;
    for (let ring = 0; ring < 2; ring++) {
      const a = i + ring * count, b = next + ring * count;
      indices.push(a, b, b + count, a, b + count, a + count);
    }
    indices.push(i + count * 2, next + count * 2, front, next, i, front + 1);
  }
  s.add(geometry(positions, indices, uv), color);
}

function mantle(s) {
  const columns = s.quality === 2 ? 30 : s.quality === 1 ? 26 : 21;
  const rows = s.quality === 2 ? 11 : s.quality === 1 ? 11 : 10;
  const positions = [], indices = [], uv = [];
  const surfaceCount = (columns + 1) * (rows + 1);
  for (const inside of [false, true]) {
    const offset = inside ? surfaceCount : 0;
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= columns; i++) {
      const t = j / rows, u = 2 * i / columns - 1;
      const width = .121 - .033 * Math.sin(t * Math.PI) + .069 * t * t;
      const swing = -.015 * t + .049 * t * t;
      const pleat = .63 * Math.sin((u * 4.25 - t * .50) * Math.PI) + .24 * Math.cos((u * 6.3 + t * .34) * Math.PI);
      const y = .810 - .771 * t + .034 * t ** 6 * Math.sin(u * 5.2 + .8) + Math.abs(u) * .035 * t ** 4;
      const z = -.091 - .067 * t + (.010 + .051 * t) * u * u + pleat * (.005 + .027 * t) + (inside ? .006 : 0);
      positions.push(swing + u * width, y, z);
      uv.push(i / columns, t);
      if (!i || !j) continue;
      const a = offset + j * (columns + 1) + i, b = a - columns - 1;
      if (inside) indices.push(b - 1, a - 1, a, b - 1, a, b);
      else indices.push(b - 1, a, a - 1, b - 1, b, a);
    }
  }
  function seam(a, b) {
    indices.push(b, a, a + surfaceCount, b, a + surfaceCount, b + surfaceCount);
  }
  for (let i = 0; i < columns; i++) {
    seam(i + 1, i);
    const bottom = rows * (columns + 1) + i;
    seam(bottom, bottom + 1);
  }
  for (let j = 0; j < rows; j++) {
    const a = j * (columns + 1), b = a + columns + 1;
    seam(a, b);
    seam(b + columns, a + columns);
  }
  s.add(geometry(positions, indices, uv), limestone);
  for (const side of [-1, 1]) {
    s.ribbon([[side * .069, .809, -.038], [side * .105, .790, -.071], [side * .102, .747, -.104]],
      [.006, .015, .009], limestone, .9);
  }
}

function legs(s) {
  for (const side of [-1, 1]) {
    const forward = side < 0 ? .042 : -.022;
    const toe = side * .091, knee = side * .081, hip = side * .060;
    s.profile([[toe, 0, forward + .026, .001, .001], [toe, .002, forward + .026, .030, .058],
      [toe, .016, forward + .029, .035, .060],
      [toe, .038, forward + .021, .035, .055], [toe, .070, forward, .027, .037],
      [toe * .97, .115, forward - .004, .028, .034], [toe * .92, .179, forward - .010, .035, .035],
      [knee, .234, forward + .004, .040, .042], [knee, .282, forward + .017, .045, .043],
      [hip, .357, forward * .7, .049, .046], [hip, .422, -.002, .058, .051],
      [hip, .495, -.003, .063, .062]], limestone, .027);
    const shin = [[toe - .025, .064, forward + .030], [toe + .024, .055, forward + .030],
      [toe + .031, .157, forward + .027], [knee + .034, .221, forward + .029],
      [knee, .249, forward + .052], [knee - .031, .216, forward + .035], [toe - .030, .151, forward + .028]];
    plate(s, shin, [toe, .151, forward + .033], .022, ivory);
    const kneeZ = forward + .045;
    plate(s, [[knee - .036, .270, kneeZ], [knee - .020, .305, kneeZ], [knee + .025, .310, kneeZ - .005],
      [knee + .043, .280, kneeZ - .009], [knee + .023, .245, kneeZ], [knee - .019, .237, kneeZ]],
    [knee, .275, kneeZ + .010], .010, highlight);
    for (const y of [.104, .163]) {
      const x = toe + (knee - toe) * (y - .087) / .113;
      s.ribbon([[x - .022, y + .010, forward + .040], [x, y - .004, forward + .056],
        [x + .023, y + .010, forward + .040]], [.001, .003, .001], highlight, .62);
    }
  }
}

function arms(s) {
  for (const side of [-1, 1]) {
    const handY = side < 0 ? .495 : .456;
    const handZ = side < 0 ? .044 : .022;
    const handX = side * (side < 0 ? .147 : .159);
    const elbowX = side * .151;
    s.profile([[handX, handY - .008, handZ, .016, .015], [handX, handY + .039, handZ - .010, .018, .021],
      [side * .151, .567, .022, .022, .027], [elbowX, .625, .006, .029, .032],
      [side * .143, .670, -.004, .033, .037], [side * .127, .734, -.009, .037, .040],
      [side * .107, .783, -.005, .039, .042], [side * .097, .809, -.005, .017, .026]], limestone, .038);

    for (let i = 0; i < 3; i++) {
      const y = .801 - i * .032, shoulder = side * (.108 + .010 * i);
      const spread = .045 - .006 * i;
      s.form([shoulder, y - .008, -.007], [spread, .025, .048 - i * .003], i ? limestone : ivory,
        [0, 0, side * -.33]);
      const x = local => shoulder + side * local;
      plate(s, [[x(-spread), y + .010, .020], [x(-.024), y + .025, .040], [x(.015), y + .010, .043],
        [x(spread * 1.24), y - .009, .032], [x(spread * 1.36), y - .029, .025],
        [x(.010), y - .014, .053], [x(-.029), y - .019, .041]], [shoulder, y - .006, .039], .017,
      i ? limestone : highlight);
    }

    const guardX = handX * .48 + elbowX * .52;
    const low = handY + .042;
    plate(s, [[handX - .017, low, handZ + .013], [handX + .015, low - .006, handZ + .010],
      [guardX + .025, .590, .040], [elbowX + .024, .621, .038], [guardX, .610, .061],
      [elbowX - .023, .624, .035], [guardX - .025, .579, .036]], [guardX, (low + .603) / 2, .042], .014, ivory);
    s.ribbon([[handX - .018, low, handZ + .018], [handX, low - .007, handZ + .027],
      [handX + .017, low + .003, handZ + .017]], [.001, .003, .001], highlight, .7);

    s.form([handX, handY - .006, handZ], [.019, .029, .014], ivory, [.12, .09 * side, .17 * side]);
    s.ribbon([[handX - side * .012, handY + .004, handZ + .001],
      [handX - side * .016, handY - .010, handZ + .009],
      [handX - side * .009, handY - .017, handZ + .017]], [.006, .007, .0025], ivory, .86);
    for (let i = 0; i < 4; i++) {
      const x = handX + side * (-.008 + i * .0062);
      const curl = side < 0 ? .008 : .019;
      const y = handY - .021 + Math.abs(i - 1.4) * .0024;
      s.ribbon([[x, y + .013, handZ + .003], [x + side * .004, y, handZ + .009],
        [x + side * .002, y - .006, handZ + curl], [x - side * .002, y - .001, handZ + curl + .002]],
      [.0040, .0034, .0031, .0024], i ? ivory : highlight, .89);
    }
  }
}

function tunic(s) {
  s.profile([[0, .402, -.004, .086, .065], [0, .480, -.006, .114, .078], [0, .537, -.006, .086, .064],
    [0, .587, -.004, .081, .067], [0, .627, -.001, .085, .073], [0, .701, -.001, .105, .080],
    [0, .762, -.003, .124, .083], [0, .791, -.004, .123, .063], [0, .810, -.007, .075, .047],
    [0, .829, -.002, .033, .030], [0, .859, 0, .026, .027]], limestone, .021);

  for (const side of [-1, 1]) {
    const point = (x, y, z) => [side * x, y, z];
    for (let i = 0; i < 3; i++) {
      const y = .555 - i * .039;
      plate(s, [point(.010, y + .002, .064), point(.082 + i * .009, y + .027, .040),
        point(.111 + i * .008, y - .019, .039), point(.126 + i * .009, y - .057, .032),
        point(.080 + i * .011, y - .066, .066), point(.027, y - .034, .076)],
      point(.070 + i * .010, y - .018, .061), .012, i === 1 ? limestone : ivory);
    }
    const hem = side < 0 ? .304 : .266;
    plate(s, [point(.014, .551, .079), point(.067, .546, .071), point(.056, .480, .088),
      point(.081, .389, .096), point(.091, hem + .021, .089), point(.054, hem, .104),
      point(.028, hem + .014, .107), point(.013, .408, .108)],
    point(.043, .428, .087), .025, limestone);
    s.ribbon([point(.023, .540, .088), point(.029, .481, .113), point(.040, .413, .115),
      point(.056, hem + .019, .113)], [.001, .006, .004, .001], ivory, .56);
    s.ribbon([point(.045, .536, .083), point(.055, .462, .110), point(.068, .395, .107),
      point(.076, hem + .030, .100)], [.001, .0034, .003, .001], highlight, .53);

    // Contoured chest armor sweeps into the waist around the raised tiger.
    plate(s, [point(.012, .789, .060), point(.046, .792, .057), point(.088, .775, .046),
      point(.106, .738, .047), point(.092, .681, .057), point(.074, .626, .055),
      point(.044, .606, .063), point(.006, .643, .078)], point(.055, .702, .057), .022, ivory);
    s.ribbon([point(.026, .810, .024), point(.042, .798, .036), point(.056, .787, .047),
      point(.076, .777, .059)], [.001, .0032, .0038, .001], highlight, .7);
    if (s.quality === 2) {
      s.ribbon([point(.086, .705, .061), point(.068, .684, .075), point(.036, .663, .087)],
        [.001, .0026, .001], highlight, .62);
    }
  }

  s.profile([[0, .544, -.004, .084, .065], [0, .550, -.004, .090, .071], [0, .569, -.004, .092, .073],
    [0, .580, -.004, .084, .068]], fold, .005);
  plate(s, [[-.031, .576, .067], [0, .595, .077], [.034, .574, .074], [.027, .549, .072],
    [.001, .527, .076], [-.026, .545, .071]], [0, .559, .080], .012, highlight);
  plate(s, [[-.014, .562, .089], [0, .579, .088], [.014, .564, .089], [0, .542, .089]], [0, .559, .091], .005, fold);
  s.profile([[0, .803, -.004, .044, .036], [0, .813, -.003, .041, .036], [.001, .842, -.001, .034, .034],
    [.001, .846, -.001, .026, .027]], ivory);
}

function tiger(s) {
  const centerY = .720;
  const mane = [];
  const tufts = s.quality > 0 ? 22 : 16;
  for (let i = 0; i < tufts; i++) {
    const angle = i / tufts * Math.PI * 2;
    const x = Math.cos(angle), y = Math.sin(angle);
    const jag = i % 2 === 0 ? 1 : .86;
    mane.push([x * .063 * jag, centerY + y * (.062 + Math.max(0, -y) * .010) * jag, .073 - .012 * Math.abs(x)]);
  }
  plate(s, mane, [0, centerY, .070], .029, fold);
  const face = [[-.045, .740, .089], [-.030, .769, .092], [-.014, .775, .097], [.013, .775, .097],
    [.032, .766, .092], [.047, .744, .088], [.045, .713, .090], [.028, .691, .097],
    [.013, .673, .098], [-.013, .674, .098], [-.033, .689, .096], [-.047, .718, .088]];
  plate(s, face, [0, .727, .092], .021, ivory);

  for (const side of [-1, 1]) {
    const p = (x, y, z) => [side * x, y, z];
    s.form(p(.034, .761, .090), [.017, .016, .014], ivory, [0, 0, -.30 * side]);
    s.form(p(.037, .766, .101), [.008, .007, .003], fold, [0, 0, -.30 * side]);
    plate(s, [p(.007, .721, .111), p(.016, .725, .112), p(.026, .726, .110),
      p(.030, .728, .107), p(.025, .719, .111), p(.017, .717, .113)], p(.018, .722, .113), .002, recess);
    s.form(p(.018, .721, .114), [.0049, .0027, .0019], limestone);
    s.ribbon([p(.006, .725, .106), p(.016, .731, .113), p(.029, .732, .105)], [.001, .004, .001], highlight, .75);
    s.ribbon([p(.007, .721, .109), p(.019, .717, .109), p(.029, .722, .103)], [.001, .0025, .001], ivory, .70);
    s.form(p(.010, .695, .111), [.016, .010, .011], highlight, [0, .28 * side, .11 * side]);
    s.ribbon([p(.010, .701, .116), p(.026, .705, .105), p(.041, .715, .094)], [.001, .0028, .0010], fold, .67);
    s.ribbon([p(.013, .750, .112), p(.023, .745, .111), p(.036, .746, .098)], [.001, .0022, .001], fold, .68);
    s.ribbon([p(.019, .760, .105), p(.027, .755, .105), p(.041, .756, .090)], [.001, .002, .001], fold, .67);
    s.ribbon([p(.021, .685, .105), p(.037, .688, .092), p(.049, .695, .082)], [.001, .0023, .001], highlight, .65);
    if (s.quality === 2) for (let i = 0; i < 3; i++) {
      const y = .743 - .017 * i;
      const x = .048 + (i < 2 ? .004 * i : -.003 * (i - 1));
      s.ribbon([p(x - .009, y + .005, .097), p(x, y, .096), p(x + .010, y - .012, .077)],
        [.0009, .003, .0004], i % 2 ? limestone : highlight, .7);
    }
  }
  s.form([0, .710, .111], [.010, .017, .009], ivory);
  plate(s, [[-.010, .700, .116], [-.009, .707, .119], [.009, .707, .119], [.011, .701, .117], [0, .694, .121]],
    [0, .702, .119], .006, fold);
  s.ribbon([[-.018, .684, .109], [-.008, .683, .117], [0, .686, .121], [.009, .683, .117], [.018, .684, .109]],
    [.001, .0023, .0019, .0023, .001], recess, .68);
  s.form([0, .678, .105], [.014, .006, .010], ivory);
  s.ribbon([[-.010, .755, .109], [0, .752, .113], [.010, .755, .109]], [.0005, .002, .0005], fold, .67);
  s.ribbon([[-.009, .765, .103], [0, .761, .111], [.009, .765, .103]], [.0005, .0017, .0005], fold, .67);
}

function raiseWaist(parts) {
  for (const part of parts) {
    const position = part.attributes.position;
    let moved = false;
    for (let i = 0; i < position.count; i++) {
      const y = position.getY(i);
      if (y <= .30 || y >= .809) continue;
      // Leave the knees and shoulder anchors fixed, with more rise at the belt.
      const rise = Math.min((y - .30) * .05 / .26, .05 - (y - .56) * .007 / .16, (.809 - y) * .043 / .089);
      position.setY(i, y + rise);
      moved = true;
    }
    if (moved) part.computeVertexNormals();
  }
}

export function sculptDaiMubaiBody(s) {
  mantle(s);
  const waistStart = s.parts.length;
  legs(s);
  tunic(s);
  raiseWaist(s.parts.slice(waistStart));
  arms(s);
  const reliefStart = s.parts.length;
  tiger(s);
  for (const part of s.parts.slice(reliefStart)) part.applyMatrix4(chestRelief);
}
