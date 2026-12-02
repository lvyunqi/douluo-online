import { BufferGeometry, CatmullRomCurve3, Float32BufferAttribute, Vector3 } from "three";

const stone = 0xe1d2bc;
const ivory = 0xe8dac4;
const highlight = 0xeddfc9;
const fold = 0xc4b49e;
const crease = 0xae9f89;

function mesh(positions, indices, uvs) {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function relief(s, outline, center, rise, color) {
  const signedArea = outline.reduce((sum, [x, y], i) => {
    const [nextX, nextY] = outline[(i + 1) % outline.length];
    return sum + x * nextY - nextX * y;
  }, 0);
  const rim = signedArea < 0 ? [...outline].reverse() : outline;
  const positions = [], indices = [], uvs = [];
  const [cx, cy, cz] = center, count = rim.length;
  for (const [scale, lift] of [[1, 0], [.85, rise * .63], [.47, rise * .93]]) {
    for (const [x, y, z] of rim) {
      positions.push(cx + (x - cx) * scale, cy + (y - cy) * scale, cz + (z - cz) * scale + lift);
      uvs.push(x + .5, y);
    }
  }
  positions.push(cx, cy, cz + rise, cx, cy, cz - .015);
  uvs.push(cx + .5, cy, cx + .5, cy);
  for (let i = 0; i < count; i++) {
    const next = (i + 1) % count;
    for (const layer of [0, count]) {
      indices.push(layer + i, layer + next, layer + count + next, layer + i, layer + count + next, layer + count + i);
    }
    indices.push(2 * count + i, 2 * count + next, 3 * count, next, i, 3 * count + 1);
  }
  const carving = mesh(positions, indices, uvs);
  s.add(carving, color);
  shadeTrim(carving, Array.from({ length: positions.length / 3 }, (_, i) => i >= count && i < 2 * count ? .65 : 0));
}

function bodice(s) {
  const rings = [
    [.012, .440, -.013, .081, .052, -.19], [.014, .483, -.015, .099, .056, -.19],
    [.020, .528, -.010, .079, .046, -.17], [.024, .579, -.007, .060, .048, -.15],
    [.021, .621, -.007, .065, .052, -.17], [.017, .663, -.010, .080, .058, -.20],
    [.013, .699, -.007, .091, .074, -.22], [.009, .733, -.008, .100, .070, -.22],
    [.001, .766, -.009, .103, .058, -.18], [.001, .789, -.010, .093, .043, -.14],
    [.006, .810, -.003, .049, .029, -.10], [.012, .833, .005, .028, .025, -.05],
    [.012, .859, .006, .024, .023, 0],
  ];
  const positions = [], indices = [], uvs = [];
  const stitching = [];
  const sides = 15 + s.quality * 5;
  for (const [j, [x, y, z, width, depth, yaw]] of rings.entries()) {
    for (let i = 0; i <= sides; i++) {
      const angle = i / sides * Math.PI * 2, front = Math.sin(angle), side = Math.cos(angle);
      const collar = Math.exp(-((y - .722) ** 2) / .0016) * Math.max(0, front);
      const seam = Math.exp(-((Math.abs(side) - .35) ** 2) / .012) * Math.max(0, front) *
        Math.max(0, Math.min((y - .591) * 30, (.821 - y) * 24, 1));
      const u = width * side, v = depth * front + collar * front * .005 * (2 * side * side - .28) + seam * .003;
      positions.push(x + u * Math.cos(yaw) + v * Math.sin(yaw), y, z - u * Math.sin(yaw) + v * Math.cos(yaw));
      uvs.push(i / sides, y);
      stitching.push(seam);
      if (j && i < sides) {
        const a = j * (sides + 1) + i, b = a - sides - 1;
        indices.push(b, a, a + 1, b, a + 1, b + 1);
      }
    }
  }
  const torso = mesh(positions, indices, uvs);
  s.add(torso, stone);
  shadeTrim(torso, stitching);

  s.profile([[.005, .807, -.002, .044, .032], [.008, .820, .001, .034, .029],
    [.012, .840, .006, .028, .026], [.012, .851, .006, .027, .024]], ivory);
  relief(s, [[.001, .810, .031], [.013, .817, .030], [.026, .811, .027], [.012, .798, .038]],
    [.012, .808, .034], .004, highlight);
}

function belt(s) {
  s.profile([[.023, .557, -.008, .073, .057], [.023, .564, -.008, .077, .061], [.024, .583, -.007, .070, .060],
    [.023, .601, -.006, .068, .057], [.022, .607, -.006, .072, .061], [.021, .616, -.006, .068, .056]], ivory);
  relief(s, [[-.006, .575, .045], [.005, .603, .045], [.028, .616, .045], [.050, .600, .041],
    [.056, .572, .044], [.028, .549, .055]], [.028, .582, .052], .008, fold);
  relief(s, [[.010, .582, .058], [.010, .601, .052], [.021, .594, .057], [.034, .595, .057],
    [.044, .602, .052], [.046, .581, .057], [.038, .569, .058], [.028, .561, .061], [.018, .568, .060]],
  [.028, .580, .059], .009, ivory);
  for (const side of [-1, 1]) {
    const cx = .028 + side * .008;
    s.ribbon([[cx - .004, .583, .065], [cx, .581, .068], [cx + .0035, .582, .066]],
      [.0005, .0017, .0005], crease, .59);
  }
  s.form([.028, .574, .067], [.0042, .0035, .0030], highlight);
}

function legs(s) {
  const poses = [
    { hip: [-.041, -.017], knee: [-.079, .024], ankle: [-.109, .031], toe: [-.115, .066] },
    { hip: [.066, -.023], knee: [.073, -.045], ankle: [.093, -.048], toe: [.114, -.019] },
  ];
  for (const [i, { hip: [hx, hz], knee: [kx, kz], ankle: [ax, az], toe: [tx, tz] }] of poses.entries()) {
    const kneeY = i === 0 ? .255 : .239;
    s.profile([[tx, .000, tz - .005, .020, .036], [tx, .005, tz - .006, .024, .044],
      [tx * .9 + ax * .1, .017, tz - .004, .025, .045],
      [(tx + ax) / 2, .033, (tz + az) / 2, .023, .035], [ax, .056, az, .021, .028],
      [ax, .089, az, .023, .025],
      [(kx + 2 * ax) / 3, .140, az * .72 + kz * .28, .026, .025],
      [(2 * kx + ax) / 3, .195, az * .40 + kz * .60, .031, .029],
      [kx, kneeY - .022, kz, .033, .032], [kx, kneeY + .013, kz, .036, .031],
      [kx * .69 + hx * .31, .318, kz * .55 + hz * .45, .043, .038],
      [kx * .32 + hx * .68, .389, kz * .16 + hz * .84, .049, .047],
      [hx, .464, hz, .054, .053], [hx, .496, hz, .046, .045]], stone, .024);

    relief(s, [[kx - .029, kneeY - .016, kz + .023], [kx - .026, kneeY + .021, kz + .025],
      [kx + .006, kneeY + .037, kz + .026], [kx + .029, kneeY + .017, kz + .023],
      [kx + .028, kneeY - .017, kz + .026], [kx, kneeY - .036, kz + .030]],
    [kx, kneeY + .003, kz + .032], .009, ivory);
    relief(s, [[ax - .014, .081, az + .022], [ax - .023, .139, az + .018], [kx - .028, kneeY - .040, kz + .022],
      [kx + .023, kneeY - .024, kz + .024], [kx + .017, .161, az + .025], [ax + .015, .100, az + .023],
      [ax + .003, .073, az + .023]], [(ax + kx) / 2, .145, (az + kz) / 2 + .027], .0065, ivory);
    s.ribbon([[ax - .012, .087, az + .022], [(2 * ax + kx) / 3, .129, az + .033],
      [(ax + 2 * kx) / 3, .181, az * .34 + kz * .66 + .034], [kx + .012, kneeY - .034, kz + .034]],
    [.0008, .0024, .0022, .0011], highlight, .62);
    if (s.detail) {
      s.ribbon([[kx - .017, kneeY + .009, kz + .033], [kx - .003, kneeY + .017, kz + .041],
        [kx + .016, kneeY + .005, kz + .035]], [.0008, .0022, .0007], highlight, .59);
    }
  }
}

function arms(s) {
  const poses = [
    [[-.082, .766, .002], [-.130, .667, .026], [-.177, .556, .057], [-.181, .529, .059]],
    [[.084, .751, -.020], [.131, .649, -.020], [.179, .551, .002], [.184, .526, .011]],
  ];
  for (const [i, [shoulder, elbow, wrist, palm]] of poses.entries()) {
    const side = i === 0 ? -1 : 1;
    const [sx, sy, sz] = shoulder, [ex, ey, ez] = elbow, [wx, wy, wz] = wrist;
    const [px, py, pz] = palm;
    s.ribbon([shoulder, [sx * .52 + ex * .48, sy * .52 + ey * .48, sz * .52 + ez * .48], elbow,
      [ex * .49 + wx * .51, ey * .49 + wy * .51, ez * .49 + wz * .51], wrist,
      [px, py + .011, pz]], [.030, .030, .024, .020, .014, .013], stone, .91);
    s.form([sx, sy + .013, sz], [.037, .026, .035], ivory, [0, 0, -.37 * side]);
    for (let layer = 0; layer < 2; layer++) {
      const x = sx + layer * side * .015, y = sy - layer * .032, z = sz + layer * .005;
      const p = (dx, dy, dz) => [x + side * dx, y + dy, z + dz];
      relief(s, [p(-.026, .013, .022), p(-.013, .029, .029), p(.018, .016, .023), p(.035, -.002, .014),
        p(.029, -.027, .026), p(.012, -.032, .033), p(-.012, -.009, .028)],
      p(.009, .001, .032), .008, layer === 0 ? ivory : stone);
    }

    const gx = ex + side * .013, gy = ey - .024, gz = ez + .025;
    relief(s, [[wx - .011, wy + .003, wz + .011], [wx + .012, wy + .004, wz + .010],
      [gx + .020, gy - .006, gz - .004], [gx + .006, gy + .022, gz - .007],
      [gx - .018, gy + .008, gz], [gx - .020, gy - .021, gz + .002]],
    [gx * .56 + wx * .44, gy * .56 + wy * .44, gz * .60 + (wz + .016) * .40], .008, ivory);
    s.ribbon([[wx - .008, wy + .012, wz + .013], [(gx + wx) / 2, (gy + wy) / 2, (gz + wz) / 2 + .014],
      [gx + .008, gy + .012, gz + .004]], [.001, .0024, .001], highlight, .68);

    s.form([px, py + .002, pz], [.0155, .025, .012], stone, [.10, -.17 * side, -.30 * side]);
    for (let finger = 0; finger < 4; finger++) {
      const spread = (finger - 1.5) * .0070;
      const x = px + spread * side;
      const y = py - .014 + Math.abs(finger - 1.2) * .002;
      const z = pz + .006 + (finger % 2) * .003 - (i === 0 ? 0 : .003);
      const curl = [.011, .017, .015, .012][finger];
      const grip = [x + side * (.005 + spread * .25), y - .010, z + .007];
      s.ribbon([[x, y + .008, z - .004], [x + side * (.004 + spread * .20), y - .003, z + .004], grip],
        [.0044, .0041, .0035], stone, .90);
      s.ribbon([grip, [grip[0] + side * .002, grip[1] - .007, grip[2] + curl * .56],
        [grip[0] - side * (.001 + finger * .0017), grip[1] - .017 - .002 * (finger % 2), grip[2] + curl]],
      [.0037, .0025, .0004], ivory, .73);
    }
    s.ribbon([[px - side * .008, py + .005, pz + .003], [px - side * .019, py - .004, pz + .007],
      [px - side * .017, py - .016, pz + .014], [px - side * .011, py - .021, pz + .019]],
    [.0058, .0049, .0038, .0008], stone, .84);
  }
}

function shadeTrim(part, strengths) {
  const colors = part.attributes.color;
  for (const [i, strength] of strengths.entries()) {
    const light = 1 + strength * .17;
    colors.setXYZ(i, colors.getX(i) * light, colors.getY(i) * light, colors.getZ(i) * light);
  }
}

function coatPanel(s, section, color, pleat) {
  const columns = s.quality === 2 ? 12 : 7 + s.quality * 3;
  const rows = s.quality === 2 ? 13 : 8 + s.quality * 3;
  const center = new CatmullRomCurve3(section.map(([x, y, z]) => new Vector3(x, y, z)), false, "catmullrom", .35);
  const width = new CatmullRomCurve3(section.map(([, , , x, z, skew]) => new Vector3(x, skew, z)), false, "catmullrom", .35);
  const positions = [], indices = [], uvs = [];
  const trim = [];
  const surface = (columns + 1) * (rows + 1);
  for (const back of [false, true]) {
    const offset = back ? surface : 0;
    for (let j = 0; j <= rows; j++) {
      const t = j / rows;
      const p = center.getPoint(t), edge = width.getPoint(t);
      for (let i = 0; i <= columns; i++) {
        const u = i * 2 / columns - 1;
        const curve = Math.max(.001, edge.x) * Math.cos(Math.PI * u * .5);
        const wave = Math.sin(u * Math.PI * 2 + t * 1.3) * curve * pleat;
        const border = Math.exp(-((Math.abs(u) - .82) ** 2) / .008) * Math.min(1, Math.max(.001, edge.x) * 36);
        positions.push(p.x + u * edge.x, p.y + u * edge.y,
          p.z + u * edge.z + wave + (back ? -.005 : border * .0015));
        uvs.push((u + 1) / 2, t);
        trim.push(back ? border * .25 : border * .65);
        if (!i || !j) continue;
        const a = offset + j * (columns + 1) + i, b = a - columns - 1;
        if (back) indices.push(b - 1, b, a, b - 1, a, a - 1);
        else indices.push(b - 1, a, b, b - 1, a - 1, a);
      }
    }
  }
  function seam(a, b) {
    indices.push(b, a, a + surface, b, a + surface, b + surface);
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
  const panel = mesh(positions, indices, uvs);
  s.add(panel, color);
  shadeTrim(panel, trim);
}

function coat(s) {
  coatPanel(s, [[-.031, .557, -.035, .039, .018, 0], [-.059, .489, -.069, .047, .030, -.014],
    [-.084, .432, -.082, .044, .034, -.027], [-.105, .376, -.094, .028, .041, -.024],
    [-.145, .340, -.081, .003, .004, -.003]], stone, .20);
  coatPanel(s, [[.042, .556, -.039, .040, -.016, 0], [.067, .479, -.069, .048, -.029, .013],
    [.088, .434, -.080, .038, -.033, .021], [.099, .390, -.069, .027, -.031, .019],
    [.122, .356, -.056, .002, .002, .003]], stone, .19);
  coatPanel(s, [[-.017, .565, .040, .047, .019, .005], [-.032, .518, .054, .057, .030, .011],
    [-.046, .466, .061, .050, .036, .019], [-.067, .416, .062, .035, .032, .023],
    [-.109, .374, .038, .003, .004, .004]], ivory, .14);
  coatPanel(s, [[.039, .566, .043, .043, -.017, -.004], [.049, .515, .062, .052, -.020, -.015],
    [.057, .467, .066, .050, -.024, -.022], [.067, .423, .068, .038, -.018, -.013],
    [.093, .386, .055, .004, -.005, -.003]], stone, .16);

  if (s.detail) for (const side of [-1, 1]) {
    const p = (dx, y, z) => [.013 + side * dx, y, z - side * .009];
    relief(s, [p(.033, .562, .054), p(.069, .568, .023), p(.092, .543, .020), p(.094, .510, .025),
      p(.071, .493, .041), p(.043, .510, .060)], p(.064, .534, .046), .006, ivory);
    if (s.quality === 2) s.ribbon([p(.043, .548, .057), p(.066, .550, .053), p(.079, .534, .048),
      p(.066, .512, .061)], [.0006, .0015, .0017, .0006], highlight, .55);
  }
}

function liftArmor(parts, riseAt) {
  for (const part of parts) {
    const position = part.attributes.position;
    let moved = false;
    for (let i = 0; i < position.count; i++) {
      const y = position.getY(i), rise = riseAt(y);
      if (rise <= 0) continue;
      position.setY(i, y + rise);
      moved = true;
    }
    if (moved) part.computeVertexNormals();
  }
}

export function sculptZhuZhuqingBody(s) {
  const fittedArmorStart = s.parts.length;
  bodice(s);
  belt(s);
  legs(s);
  coat(s);
  // Shape the reference's high waist without moving the collar, coat hem or knees.
  liftArmor(s.parts.slice(fittedArmorStart), y => Math.min((y - .31) * .25,
    .067 + (y - .580) * .015, .068 - (y - .646) * .322, (.845 - y) * .368));
  const sleevesStart = s.parts.length;
  arms(s);
  liftArmor(s.parts.slice(sleevesStart), y => Math.min((y - .62) * .15, (.845 - y) * .36));
}
