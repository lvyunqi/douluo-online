const tau = 2 * Math.PI;

const point = (p, s, c, a = 0.9) => ({ p, s, c, a });

function dome(density) {
  const points = [];
  const factor = Math.sqrt(density);
  const rows = Math.round(15 * factor);
  for (let ring = 0; ring < rows; ring++) {
    const angle = (ring + 0.36) / (rows - 1) * Math.PI / 2;
    const radial = Math.sin(angle), vertical = Math.cos(angle);
    const count = Math.max(5, Math.ceil(radial * 53 * factor));
    for (let i = 0; i < count; i++) {
      const azimuth = tau * (i + 0.5 * (ring % 2)) / count;
      const petals = Math.cos(azimuth * 6);
      const radius = 0.218 * radial * (1 + 0.04 * petals);
      const x = Math.cos(azimuth), z = Math.sin(azimuth);
      const y = 0.065 + 0.154 * vertical - 0.007 * radial ** 8 * petals;
      const normalY = 1.25 * vertical;
      const normalLength = Math.hypot(x * radial, normalY, z * radial);
      const align = Math.sqrt(2 * (1 + normalY / normalLength));
      const color = ring >= rows - 3 ? (ring === rows - 2 ? "#d596e1" : "#935da6")
        : petals > 0.91 ? "#dba4e4"
        : x - z > 0.37 ? "#a579c7"
        : vertical > 0.65 ? "#746699" : "#5d4f92";
      points.push({
        ...point([radius * x, y, radius * z], [0.013 / factor, 0.004, 0.0125 / factor], color, 0.77),
        rotation: [z * radial / normalLength / align, 0, -x * radial / normalLength / align, align / 2],
      });
    }
  }
  return points;
}

function lanternRim() {
  const points = [];
  for (let i = 0; i < 88; i++) {
    const angle = tau * i / 88;
    const scallop = Math.cos(angle * 6);
    const x = Math.cos(angle), z = Math.sin(angle);
    const border = 0.212 + 0.009 * scallop;
    points.push(point([x * border, 0.044 - 0.008 * scallop, z * border],
      [0.012, 0.009, 0.012], i % 4 === 0 ? "#fbd3a4" : "#cc82ba", 0.94));
    points.push(point([x * 0.156, 0.046, z * 0.156], [0.012, 0.008, 0.012], "#9c5d9f", 0.85));
  }
  for (let i = 0; i < 32; i++) {
    const angle = tau * i / 32;
    points.push(point([0.071 * Math.cos(angle), 0.039 - 0.005 * Math.cos(angle * 4), 0.071 * Math.sin(angle)],
      [0.015, 0.021, 0.014], "#f1ae75", 0.8));
  }
  points.push(point([0, 0.046, 0], [0.064, 0.043, 0.063], "#ffe5a8", 0.46));
  return points;
}

function streamer(length, angle, gold) {
  const points = [];
  for (let i = 0; i <= 30; i++) {
    const t = i / 30;
    const bend = Math.sin(t * 2.3 * Math.PI + angle) - Math.sin(angle);
    const reach = 0.057 * t + bend * 0.018 * t;
    const x = reach * Math.cos(angle), z = reach * Math.sin(angle);
    const y = -t * length;
    const width = 0.012 * (1 - 0.68 * t);
    points.push(point([x, y, z], [width, 0.010, width],
      gold ? "#ffd398" : t < 0.4 ? "#d398dc" : "#e6b5e0", 0.87 - 0.35 * t));
    if (i % 3 === 0) points.push(point([x - 0.005 * Math.sin(angle), y, z + 0.005 * Math.cos(angle)],
      [width * 0.68, 0.008, width * 0.68], "#f6cab9", 0.60 - 0.2 * t));
  }
  return points;
}

function rayWing(side, start, end, density) {
  const points = [];
  const span = 0.52;
  const pivot = span * start;
  const factor = Math.sqrt(density);
  const rows = Math.ceil((end - start) * 29 * factor);
  for (let i = 0; i <= rows; i++) {
    const t = start + (end - start) * i / rows;
    const leading = -0.185 + 0.275 * t ** 1.45;
    const chord = 0.37 * (1 - t) ** 1.04;
    const wide = Math.max(1, Math.ceil(chord * factor / 0.019));
    for (let j = 0; j <= wide; j++) {
      const u = j / wide;
      const x = side * (span * t - pivot);
      const y = 0.026 * Math.sin(Math.PI * u) * Math.sin(t * Math.PI / 2) - 0.043 * t ** 1.7;
      const z = leading + chord * u;
      const stripe = Math.abs(u - (0.39 + 0.17 * Math.sin(Math.PI * t))) < 0.043;
      const dapple = Math.sin(67 * t + 38 * u) * Math.cos(28 * t - 55 * u) > 0.74;
      const top = u < 0.06 ? "#a5ebe7" : stripe && t > 0.24 ? "#d99555" : dapple && t > 0.45 ? "#99ded2"
        : t > 0.77 ? "#6eacbd" : t > 0.33 ? "#407e9a" : "#355674";
      points.push(point([x, y + 0.004, z], [0.013 / factor, 0.0035, 0.014 / factor], top));
      if (j > 0 && j < wide) points.push(point([x, y - 0.006, z], [0.012 / factor, 0.003, 0.015 / factor],
        t > 0.29 ? "#a0c1cb" : "#789cae", 0.78));
    }
  }
  return points;
}

function rayTail(second) {
  const points = [];
  const length = 0.18;
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    const radius = second ? 0.008 * (1 - 0.72 * t) : 0.020 - 0.013 * t;
    const x = second ? 0.018 * t * t : 0.014 * Math.sin(Math.PI * t);
    points.push(point([x, 0.011 * t, t * length], [radius, radius * 0.86, 0.011],
      second ? "#6da6b0" : "#537894", 0.88));
  }
  if (second) {
    for (let i = 0; i < 9; i++) {
      const t = i / 8;
      points.push(point([0.018 + 0.022 * Math.sin(Math.PI * t), 0.011, 0.139 + 0.069 * t],
        [0.008, 0.005, 0.009], "#e4a760", 0.85));
    }
  }
  return points;
}

function rayBody({ ellipsoid }) {
  const body = ellipsoid({
    radii: [0.141, 0.067, 0.222], count: 246,
    color(x, y, z) {
      if (y < -0.16) return "#a8c7d1";
      if (z < -0.64 && y > 0.58) return "#89bad0";
      const mark = Math.abs(Math.abs(x) - (0.18 + 0.45 * (z + 0.24) ** 2));
      if (y > 0.44 && mark < 0.14) return "#69adad";
      return x * z > 0.35 ? "#466f86" : "#3f5e80";
    },
  });
  for (const side of [-1, 1]) {
    body.push(
      ...ellipsoid({ center: [side * 0.082, 0.025, -0.171], radii: [0.029, 0.026, 0.082],
        count: 52, rotation: [0.14, -side * 0.38, 0],
        color: (_x, y, z) => z < -0.6 ? "#80abb7" : y > -0.1 ? "#4e7791" : "#a4c2ca" }),
      ...ellipsoid({ center: [side * 0.096, 0.039, -0.142], radii: [0.020, 0.017, 0.020],
        count: 33, color: "#f0ad5d", softness: 1.12 }),
      point([side * 0.100, 0.042, -0.156], [0.011, 0.012, 0.010], "#152440", 0.98),
      point([side * 0.103, 0.051, -0.162], [0.004, 0.004, 0.004], "#fff1cb", 0.94),
    );
  }
  for (let i = -4; i <= 4; i++) {
    const t = i / 4;
    body.push(point([0.042 * t, -0.021 + 0.009 * t * t, -0.217 + 0.007 * t * t],
      [0.006, 0.003, 0.004], "#36526a"));
  }
  return body;
}

export function makeMoonJelly({ density = 1 }) {
  const tentacles = Array.from({ length: 6 }, (_, index) => {
    const angle = index * tau / 6 + 0.32;
    const gold = index % 3 === 0;
    const points = streamer(0.29 + 0.04 * (index % 3) + (gold ? 0.07 : 0), angle, gold);
    return { id: `streamer-${index}`, angle, gold, points };
  });
  return {
    parts: [{ id: "bell", points: [...dome(density), ...lanternRim()] }, ...tentacles],
    pose(seconds, moving, joints) {
      const { bell } = joints;
      const phase = seconds * (moving ? 4.3 : 1.8);
      const pulse = Math.sin(phase), spread = 1 + pulse * (moving ? 0.094 : 0.042);
      const lift = 0.030 * Math.sin(phase - 0.45);
      bell.position.y = lift;
      bell.scale.set(spread, 1 - (spread - 1) * 1.5, spread);
      for (const [index, { id, angle, gold }] of tentacles.entries()) {
        const part = joints[id];
        const reach = (gold ? 0.081 : 0.151) * spread;
        const sway = 0.22 * Math.sin(phase - index * 0.63 - 0.5);
        part.position.set(reach * Math.cos(angle), 0.049 + lift, reach * Math.sin(angle));
        part.rotation.set(sway * Math.sin(angle), 0, -sway * Math.cos(angle));
        part.scale.y = 1 + 0.075 * Math.sin(phase - index * 0.4 - 0.95);
      }
    },
  };
}

export function makeCloudRay(toolkit) {
  const { density = 1 } = toolkit;
  const fins = [{ side: -1, name: "left" }, { side: 1, name: "right" }];
  return {
    parts: [
      { id: "body", points: rayBody(toolkit) },
      ...fins.flatMap(({ side, name }) => [
        { id: `${name}-fin`, at: [side * 0.52 * 0.14, 0, 0], points: rayWing(side, 0.14, 0.57, density) },
        { id: `${name}-tip`, parent: `${name}-fin`, at: [side * 0.52 * (0.526 - 0.14), 0, 0],
          points: rayWing(side, 0.526, 1, density) },
      ]),
      { id: "tail", at: [0, 0, 0.170], points: rayTail(false) },
      { id: "tail-tip", parent: "tail", at: [0, 0.011, 0.176], points: rayTail(true) },
    ],
    pose(seconds, moving, joints) {
      const { body, tail, "tail-tip": tip } = joints;
      const phase = seconds * (moving ? 6.5 : 2.4);
      const stroke = Math.sin(phase);
      const heave = Math.sin(phase - 0.32) * (moving ? 0.025 : 0.012);
      body.position.y = heave;
      tail.position.y = heave;
      tail.rotation.set(-0.05 + 0.08 * Math.cos(phase - 0.9), 0.14 * Math.sin(phase * 0.79), 0);
      tip.rotation.set(0.14 * Math.cos(phase - 1.5), 0.24 * Math.sin(phase * 0.79 - 0.62), 0);
      for (const { side, name } of fins) {
        const inner = joints[`${name}-fin`], outer = joints[`${name}-tip`];
        inner.position.y = heave;
        inner.rotation.z = side * (0.08 + (moving ? 0.49 : 0.09) * stroke);
        inner.rotation.y = side * 0.050 * Math.cos(phase);
        outer.rotation.z = side * (moving ? 0.42 : 0.060) * Math.sin(phase - 0.68);
      }
    },
  };
}
