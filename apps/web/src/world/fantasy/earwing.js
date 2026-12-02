import { CatmullRomCurve3, Vector3 } from "three";

const PI = Math.PI;
const TAU = PI * 2;

// Each row follows the narrowing outline of the outer pinna. Two pigment
// layers give the ear its warm upper fur and rose-colored inner surface.
function earPoints(side, start, end, density) {
  const points = [];
  const sampling = Math.sqrt(density);
  const rows = Math.max(4, Math.ceil((end - start) * 23 * sampling));
  const columns = Math.max(3, Math.round(6 * sampling));
  for (let row = 0; row <= rows; row++) {
    const span = start + (end - start) * row / rows;
    const lobe = Math.sin(PI * span);
    const chord = 0.005 + 0.104 * lobe ** 0.61 * (1 - 0.30 * span);
    const centerZ = 0.016 + 0.092 * span - 0.028 * span ** 2;
    for (let column = 0; column <= columns; column++) {
      if ((span === 0 || span === 1) && column % 3 !== 0) continue;
      const across = 2 * column / columns - 1;
      const rim = Math.abs(across) > 0.78;
      const rise = 0.029 * lobe - 0.094 * span ** 2 + 0.017 * across * lobe;
      const thickness = 0.003 + 0.013 * lobe * Math.sqrt(1 - across ** 2);
      const tip = span > 0.86;
      const vein = Math.abs(across + 0.45 * (1 - span)) < 0.105;
      const stripe = Math.abs(span - 0.67 - across * 0.08) < 0.042;
      const x = side * (0.025 + 0.452 * (span - start));
      const z = centerZ + chord * across;
      const width = 0.006 + 0.010 * lobe / sampling;
      points.push({
        p: [x, rise + thickness, z], s: [0.0130 / sampling, 0.0050, width], a: 0.92,
        c: tip ? "#6b2d27" : rim ? "#9c472c" : stripe ? "#f1be79" : "#ce7540",
      }, {
        p: [x, rise - thickness, z], s: [0.0130 / sampling, 0.0042, width], a: 0.91,
        c: tip ? "#6b2d27" : rim ? "#b16041" : vein ? "#ffe0ae" : stripe ? "#efad85" : "#df9873",
      });
    }
  }
  return points;
}

function tailPoints(density) {
  const curve = new CatmullRomCurve3([
    new Vector3(0, 0, 0),
    new Vector3(-0.005, 0.027, 0.102),
    new Vector3(-0.002, 0.147, 0.201),
    new Vector3(0.018, 0.273, 0.180),
    new Vector3(0.015, 0.340, 0.065),
    new Vector3(-0.005, 0.302, -0.048),
    new Vector3(-0.013, 0.231, -0.058),
  ]);
  const points = [];
  const sampling = Math.sqrt(density);
  const rows = Math.max(6, Math.round(22 * sampling));
  const columns = Math.max(5, Math.round(13 * sampling));
  const across = new Vector3(1, 0, 0), normal = new Vector3();
  for (let row = 0; row <= rows; row++) {
    const span = row / rows;
    const center = curve.getPointAt(span);
    normal.crossVectors(across, curve.getTangentAt(span)).normalize();
    const radius = 0.011 + 0.115 * Math.sin(PI * span) ** 0.78;
    for (let column = 0; column < columns; column++) {
      const angle = TAU * (column + (row % 2) / 2) / columns;
      const x = Math.cos(angle), ridge = Math.sin(angle);
      const sweep = ridge * radius * 0.80;
      const fleck = Math.sin(53 * span + 7 * angle) * Math.cos(27 * span - 9 * angle);
      let color = "#bc613b";
      if (span > 0.84 - 0.08 * ridge) color = fleck > 0.2 ? "#a95736" : "#853d2b";
      else if (ridge > 0.50 && span > 0.32) color = fleck > 0.1 ? "#f5c68b" : "#dda463";
      else if (ridge < -0.55 || fleck < -0.48) color = "#a54e32";
      else if (x > 0.42 || fleck > 0.48) color = "#da854c";
      const softness = Math.min(0.025, 0.012 + 0.13 * radius) / sampling;
      points.push({
        p: [center.x + x * radius + sweep * normal.x,
          center.y + sweep * normal.y, center.z + sweep * normal.z],
        s: [softness, softness * 0.90, softness], c: color, a: 0.87,
      });
    }
  }
  return points;
}

function bodyPoints({ ellipsoid, dot }) {
  const amber = (x, y, z, i) => {
    const grain = Math.sin(i * 2.72) * Math.cos(i * 0.37);
    if (y < -0.32 - grain * 0.1) return "#ae5737";
    if (y > 0.52 || grain > 0.66) return "#e49753";
    return "#d07842";
  };
  const shapes = [
    { center: [0, -0.014, 0.037], radii: [0.126, 0.117, 0.171], count: 320, color: amber },
    { center: [0, -0.041, -0.059], radii: [0.094, 0.103, 0.107], count: 152, color: "#eec894" },
    { center: [0, 0.109, -0.158], radii: [0.128, 0.128, 0.140], count: 372, color: amber },
    { center: [0, 0.065, -0.275], radii: [0.073, 0.057, 0.055], count: 106, color: "#f2d7b1" },
    { center: [0, 0.101, -0.324], radii: [0.026, 0.018, 0.018], count: 40, color: "#613333" },
    { center: [0.007, 0.225, -0.176], radii: [0.030, 0.033, 0.038],
      count: 41, color: "#c06737", rotation: [-0.47, 0, 0] },
  ];
  const details = [dot([0, 0.110, -0.342], [0.009, 0.004, 0.004], "#d89679", 0.90)];
  for (const side of [-1, 1]) {
    shapes.push(
      { center: [side * 0.073, 0.190, -0.177], radii: [0.039, 0.042, 0.047],
        count: 64, color: "#bf6439" },
      { center: [side * 0.057, 0.063, -0.271], radii: [0.043, 0.047, 0.047],
        count: 62, color: "#f5d4a6" },
      { center: [side * 0.086, 0.139, -0.257], radii: [0.036, 0.041, 0.026],
        count: 78, color: "#744034" },
      { center: [side * 0.092, 0.140, -0.274], radii: [0.025, 0.031, 0.019],
        count: 48, color: "#35232b" },
      { center: [side * 0.078, 0.178, -0.250], radii: [0.031, 0.010, 0.014],
        count: 25, color: "#edb465", rotation: [0, 0, -side * 0.20] },
      { center: [side * 0.076, -0.102, -0.097], radii: [0.036, 0.046, 0.061],
        count: 70, color: "#a8573a", rotation: [-0.42, 0, side * 0.17] },
      { center: [side * 0.078, -0.114, -0.132], radii: [0.031, 0.025, 0.038],
        count: 44, color: "#df9b60" },
      { center: [side * 0.094, -0.057, 0.102], radii: [0.058, 0.073, 0.081],
        count: 97, color: amber },
      { center: [side * 0.085, -0.114, 0.149], radii: [0.033, 0.028, 0.065],
        count: 59, color: "#ae5737", rotation: [0.23, 0, 0] },
    );
    details.push(
      dot([side * 0.093 - 0.006, 0.151, -0.292], [0.008, 0.010, 0.005], "#fff0d2", 0.99),
      dot([side * 0.109, 0.131, -0.285], [0.005, 0.004, 0.005], "#d39774", 0.70),
      dot([side * 0.050, 0.073, -0.313], 0.0045, "#c48764"),
      dot([side * 0.063, 0.080, -0.312], 0.0045, "#c48764"),
    );
  }
  return shapes.flatMap((shape) => ellipsoid({ ...shape, count: Math.round(shape.count * 0.61) })).concat(details);
}

export function makeEarwing(toolkit) {
  const density = toolkit.density ?? 1;
  const parts = [
    { id: "body", points: bodyPoints(toolkit) },
    { id: "brush-tail", parent: "body", at: [0, -0.023, 0.153], points: tailPoints(density) },
  ];
  const hinge = 0.54;
  const ears = [-1, 1].map((side) => {
    const name = side < 0 ? "left-ear" : "right-ear";
    const tip = `${name}-tip`;
    parts.push(
      { id: name, parent: "body", at: [side * 0.064, 0.204, -0.177],
        points: earPoints(side, 0, hinge + 0.02, density) },
      { id: tip, parent: name, at: [side * 0.452 * hinge, 0, 0],
        points: earPoints(side, hinge, 1, density) },
    );
    return { side, name, tip };
  });

  return {
    parts,
    pose(seconds, motion, joints) {
      const body = joints.body;
      const tail = joints["brush-tail"];
      const rest = motion === false || motion === "rest";
      const powered = !rest && motion !== "glide";
      const phase = seconds * (powered ? TAU * 3.4 : 3.2);
      const roll = Math.sin(seconds * 2.1) * (powered ? 0.065 : 0.020);
      body.position.y = Math.sin(phase - 0.74) * (powered ? 0.036 : rest ? 0.008 : 0.016);
      body.rotation.set((rest ? -0.13 : 0.03) + 0.034 * Math.cos(phase), 0, roll);
      tail.rotation.set(0.075 * Math.cos(phase - 1.35), 0.14 * Math.sin(seconds * 2.2 - 0.43), -roll * 1.35);
      for (const { side, name, tip } of ears) {
        const stroke = Math.sin(phase + side * 0.075);
        const spread = rest ? 1.24 + 0.12 * stroke : powered ? 0.30 + 0.78 * stroke : 0.23 + 0.065 * stroke;
        joints[name].rotation.set(-0.24 + 0.15 * Math.cos(phase - 0.18),
          -side * (0.18 + (powered ? 0.12 : 0.05) * Math.cos(phase)), side * spread);
        joints[tip].rotation.set(-0.12 * stroke, 0,
          side * (powered ? 0.29 * Math.sin(phase - 0.87) : -0.06 + 0.06 * stroke));
      }
    },
  };
}
