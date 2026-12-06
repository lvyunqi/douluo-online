import { CatmullRomCurve3, Matrix4, Quaternion, Vector3 } from "three";
import coatCharts from "./gale-wolf-limb-coat.json" with { type: "json" };

const goldenAngle = Math.PI * (3 - Math.sqrt(5));
const light = new Vector3(-0.46, 0.72, -0.52).normalize();
const saturate = value => Math.max(0, Math.min(1, value));
const mix = (a, b, t) => a + (b - a) * t;
const charts = Object.fromEntries(Object.entries(coatCharts).map(([id, chart]) => [id, {
  ...chart, values: Uint8Array.from(atob(chart.luminance), value => value.charCodeAt(0)),
}]));

function furValue(id, u, across) {
  const chart = charts[id];
  const x = saturate(across) * (chart.width - 1), y = saturate(u) * (chart.height - 1);
  const index = Math.floor(y) * chart.width + Math.floor(x);
  const dx = x < chart.width - 1 ? 1 : 0, dy = y < chart.height - 1 ? chart.width : 0;
  return mix(mix(chart.values[index], chart.values[index + dx], x % 1),
    mix(chart.values[index + dy], chart.values[index + dy + dx], x % 1), y % 1);
}

function furColor(value) {
  const v = Math.round(Math.max(20, Math.min(235, value)));
  return (Math.max(0, v - 5) << 16) + (v << 8) + Math.min(255, v + 8);
}

export function makeGaleWolfLimbs({ sculpt, fur, tube, strand, density }) {
  const frame = new Matrix4(), orientation = new Quaternion();

  function interpolate(values, t) {
    const position = Math.min(values.length - 1.000001, t * (values.length - 1));
    const first = Math.floor(position), fraction = position - first;
    const blend = fraction * fraction * (3 - 2 * fraction);
    return values[first] + (values[first + 1] - values[first]) * blend;
  }

  function makeSurface(path, widths, depths, bumps = []) {
    // Explicit muscle and joint bulges on top of the traced profile. The path
    // indices stay untouched because the rig reads path[2] and path[4].
    const curve = new CatmullRomCurve3(path.map(point => new Vector3(...point)));
    curve.arcLengthDivisions = 320;
    const length = curve.getLength();
    return {
      length,
      sample(u, angle) {
        const t = curve.getUtoTmapping(u);
        const center = curve.getPoint(t), tangent = curve.getTangent(t).normalize();
        const across = new Vector3(1, 0, 0).addScaledVector(tangent, -tangent.x).normalize();
        const depthAxis = new Vector3().crossVectors(tangent, across).normalize();
        const bulge = component => bumps.reduce((sum, bump) =>
      sum + bump[component] * Math.exp(-(((t - bump[0]) / bump[3]) ** 2)), 0);
        const width = interpolate(widths, t) + bulge(1), depth = interpolate(depths, t) + bulge(2);
        const cos = Math.cos(angle), sin = Math.sin(angle);
        const normal = across.clone().multiplyScalar(cos / width).addScaledVector(depthAxis, sin / depth).normalize();
        const point = center.addScaledVector(across, width * cos).addScaledVector(depthAxis, depth * sin);
        return { point, normal, tangent, radius: Math.sqrt(width * depth) };
      },
    };
  }

  function coat(id, u, angle, normal) {
    // Wrap the traced side-view coat around each anatomical centerline. The
    // longitudinal values retain the real tendon shadows and tail hair bundles.
    const gray = furValue(id, u, 0.5 + 0.46 * Math.sin(angle));
    return gray * (0.91 + 0.12 * Math.max(0, normal.dot(light)) - 0.04 * Math.max(0, -normal.y));
  }

  // Golden-angle samples distribute the coat continuously across joint transitions.
  function skin(surface, count, id) {
    const points = [], size = Math.round(count * density);
    for (let index = 0; index < size; index++) {
      const u = (index + 0.5) / size;
      const angle = index * goldenAngle;
      const { point, normal, tangent, radius } = surface.sample(u, angle);
      const across = new Vector3().crossVectors(normal, tangent).normalize();
      orientation.setFromRotationMatrix(frame.makeBasis(tangent, across, normal));
      const spacing = Math.sqrt(surface.length * Math.PI * 2 * radius / size);
      points.push({
        p: point.toArray(), s: [Math.max(0.0015, spacing * 0.74), Math.max(0.0015, spacing * 0.69), 0.003],
        c: furColor(coat(id, u, angle, normal)), a: 0.99, rotation: orientation.toArray(),
      });
    }
    return points;
  }

  function flowingFur(surface, count, hairLength, id) {
    const tail = id === "tail";
    const points = [], size = Math.round(count * density);
    for (let index = 0; index < size; index++) {
      const u = (index + 0.38) / size, angle = index * goldenAngle + 0.87;
      const root = surface.sample(u, angle);
      const length = Math.min(hairLength * (0.57 + 0.43 * Math.sin(index * 2.71) ** 2)
        * (tail ? 1 : 1 - u * 0.53), (1 - u) * surface.length * 0.72 + 0.001);
      const lock = Math.sin(13 * angle + u * 29 + 1.1 * Math.sin(angle * 4 - u * 7));
      const endU = Math.min(0.9999, u + length / surface.length);
      const tip = surface.sample(endU, angle + (tail ? 0.30 : 0.07) * lock);
      root.point.addScaledVector(root.normal, 0.0015);
      tip.point.addScaledVector(tip.normal, length * (tail ? 0.45 : 0.26));
      const shade = coat(id, u, angle, root.normal) + lock * (tail ? 30 : 24)
        + 13 * Math.sin(index * 127.11);
      const width = (tail ? 0.0038 : 0.0029) / Math.sqrt(density);
      let hair;
      if (tail) {
        const middle = surface.sample((u + endU) * 0.5, angle + 0.04 * lock);
        middle.point.addScaledVector(middle.normal, length * 0.20);
        hair = [...strand(root.point.toArray(), middle.point.toArray(), width, furColor(shade)),
          ...strand(middle.point.toArray(), tip.point.toArray(), width * 0.72, furColor(shade))];
      } else {
        hair = strand(root.point.toArray(), tip.point.toArray(), width, furColor(shade));
      }
      hair.forEach((point, index) => { point.c = furColor(shade + 19 * index / (hair.length - 1)); });
      points.push(...hair);
    }
    return points;
  }

  function paw(pawX, pawZ) {
    const pawCoat = (x, y, z, index) => furColor(117 + 19 * y + 11 * Math.sin(index * 17.3) + 9 * Math.sin(x * 11 + z * 8));
    // The pad sits darker than the toes so the digits read as separate.
    const padCoat = (x, y, z, index) => furColor(92 + 19 * y + 11 * Math.sin(index * 17.3) + 9 * Math.sin(x * 11 + z * 8));
    const points = [
      ...sculpt([pawX, -0.772, pawZ + 0.015], [0.046, 0.030, 0.054], 220, padCoat),
      ...fur([pawX, -0.758, pawZ + 0.013], [0.046, 0.022, 0.054], 110, 0.008,
        [0, -0.1, -1], padCoat),
    ];
    for (let toe = 0; toe < 4; toe++) {
      const spread = toe - 1.5, middle = toe === 1 || toe === 2;
      const x = pawX + spread * 0.038;
      const z = pawZ - 0.056 - (middle ? 0.014 : 0);
      // Outer digits are shorter and splay outwards so the row stops reading
      // as four identical beads.
      const reach = middle ? 1 : 0.78, splay = spread * 0.010;
      points.push(
        ...sculpt([x, -0.786, z], [0.014, 0.026, middle ? 0.052 : 0.042], 75, pawCoat),
        ...tube([[x + splay * 0.3, -0.780, z - 0.034], [x + splay * 0.7, -0.791, z - 0.034 - 0.024 * reach],
          [x + splay, -0.804, z - 0.034 - 0.042 * reach]],
          [0.011, 0.0075, 0.0012], (t, dorsal) => dorsal > 0.25 ? "#333b42" : "#10171c", 9),
        // A terminal splat keeps the claw point readable at gameplay distance.
        { p: [x + splay, -0.804, z - 0.036 - 0.042 * reach], s: [0.0016, 0.0016, 0.0022], c: "#10171c", a: 0.99 },
      );
    }
    // The pad and toe lofts meet the wrist above their centers; seat their
    // lower coat on the ground shared by both views of the concept.
    for (const point of points) point.p[1] -= 0.014;
    return points;
  }

  // The right hind leg defines the joint proportions and silhouette on both sides.
  const rightHindleg = {
    id: "right-hindleg", at: [-0.17, 0.826, 0.509], pawZ: 0.507,
    path: [[0.150, 0.160, -0.015], [0.055, -0.110, -0.030], [0.004, -0.245, -0.068],
      [0, -0.385, 0.200], [-0.009, -0.532, 0.433], [-0.015, -0.685, 0.460], [-0.016, -0.750, 0.490]],
    widths: [0.009, 0.118, 0.105, 0.072, 0.041, 0.030, 0.035],
    depths: [0.012, 0.130, 0.110, 0.090, 0.046, 0.034, 0.046],
    bumps: [[0.18, 0.012, 0.014, 0.07], [0.333, 0.006, 0.008, 0.04], [0.667, 0.006, 0.008, 0.035]],
  };
  const mirrorX = ([x, y, z]) => [-x, y, z];
  const legs = [
    {
      id: "right-foreleg", at: [-0.18, 0.826, -0.090], pawZ: -0.040,
      path: [[0.155, 0.150, -0.030], [0.015, -0.130, 0.012], [0, -0.270, 0.025],
        [0.052, -0.520, 0.015], [0.100, -0.695, -0.024], [0.107, -0.750, -0.042]],
      widths: [0.009, 0.096, 0.078, 0.052, 0.042, 0.040],
      depths: [0.012, 0.106, 0.082, 0.058, 0.048, 0.054],
      bumps: [[0.22, 0.014, 0.016, 0.07], [0.40, 0.012, 0.014, 0.04], [0.80, 0.008, 0.010, 0.03]],
    },
    {
      id: "left-foreleg", at: [0.18, 0.826, -0.265], pawZ: -0.288,
      path: [[-0.155, 0.150, -0.026], [-0.015, -0.130, -0.055], [0, -0.270, -0.100],
        [-0.052, -0.520, -0.196], [-0.100, -0.695, -0.258], [-0.107, -0.750, -0.277]],
      widths: [0.009, 0.093, 0.075, 0.052, 0.042, 0.040],
      depths: [0.012, 0.103, 0.079, 0.056, 0.046, 0.053],
      bumps: [[0.22, 0.014, 0.016, 0.07], [0.40, 0.012, 0.014, 0.04], [0.80, 0.008, 0.010, 0.03]],
    },
    rightHindleg,
    {
      ...rightHindleg,
      id: "left-hindleg", at: mirrorX(rightHindleg.at), path: rightHindleg.path.map(mirrorX),
      standing: { hipZ: 0.410, pawZ: 0.470 },
    },
  ];
  const parts = legs.map(({ id, at, path, widths, depths, bumps, pawZ, standing }) => {
    const foreleg = id.endsWith("foreleg"), surface = makeSurface(path, widths, depths, bumps);
    return {
      id, parent: "body", at, path, paw: [path.at(-1)[0], 0.040 - at[1], pawZ], standing,
      points: [
        ...skin(surface, foreleg ? 1050 : 1350, id),
        ...flowingFur(surface, foreleg ? 620 : 850, foreleg ? 0.055 : 0.078, id),
        ...paw(path.at(-1)[0], pawZ),
      ],
    };
  });

  const tail = makeSurface(
    [[0, 0, 0], [0.010, -0.065, 0.160], [0.025, -0.150, 0.330], [0.030, -0.225, 0.490],
      [0.035, -0.289, 0.622], [0.033, -0.383, 0.704], [0.030, -0.478, 0.689],
      [0.025, -0.540, 0.623]],
    [0.065, 0.105, 0.134, 0.143, 0.118, 0.078, 0.040, 0.0012],
    [0.070, 0.117, 0.151, 0.155, 0.120, 0.074, 0.036, 0.0012],
  );
  parts.push({
    id: "tail", parent: "body", at: [0, 0.771, 0.630],
    points: [...skin(tail, 1950, "tail"), ...flowingFur(tail, 1350, 0.150, "tail"),
      // A terminal splat keeps the traced tail-tip landmark exact.
      { p: [0.025, -0.540, 0.623], s: [0.0016, 0.0032, 0.0016], c: "#7d8a95", a: 0.99 }],
  });
  return parts;
}
