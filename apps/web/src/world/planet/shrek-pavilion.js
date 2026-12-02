import {
  BoxGeometry, BufferGeometry, Color, Float32BufferAttribute, Group,
  InstancedMesh, Object3D,
} from "three";
import { flat, glow } from "../../reference/majo-world/core/mats.js";
import { pavilionPoint, pavilionWallSpans, seaGodPavilion } from "./shrek-pavilion-layout.js";

const ivory = 0xe9d8af, masonry = 0xac9c7c, timber = 0x513728, pillar = 0x815039;
const jade = 0x375a4c, jadeTrim = 0x304438, gilding = 0xc9a25f;

function hipRoof() {
  const points = [], uvs = [], indices = [];
  // Eave, shallow outer sweep, steep inner pitch and a straight ridge.
  for (const [y, w, d] of [[0.06, 0.50, 0.50], [0, 0.40, 0.415], [0.30, 0.35, 0.29],
    [0.70, 0.29, 0.12], [1, 0.181, 0.004]]) {
    points.push(-w, y, -d, -w, y, d, w, y, d, w, y, -d);
    uvs.push(0, y, 1, y, 0, y, 1, y);
  }
  for (let row = 0; row < 4; row++) for (let side = 0; side < 4; side++) {
    const a = row * 4 + side, b = row * 4 + (side + 1) % 4;
    indices.push(a, b, a + 4, b, b + 4, a + 4);
  }
  indices.push(16, 17, 18, 16, 18, 19);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(points, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function furnish(add, council, width) {
  if (council) {
    add("stone", 0x8e5b45, 0, 0.018, 0, 8.4, 0.043, 21, 0, true);
    for (const side of [-1, 1]) {
      add("stone", gilding, side * 4.15, 0.045, 0, 0.11, 0.024, 21, 0, true);
      add("wood", timber, side * 8, 1.02, 0, 2.2, 0.18, 15.6, 0, true);
      add("wood", pillar, side * 8, 0.63, 0, 1.35, 0.73, 14.2, 0, true);
      for (let row = -2; row <= 2; row++) {
        const z = row * 3;
        add("wood", timber, side * 10, 0.46, z, 0.92, 0.17, 0.94, 0, true);
        add("wood", pillar, side * 10.37, 0.86, z, 0.15, 0.96, 0.92, 0, true);
        add("wood", pillar, side * 10, 0.24, z, 0.62, 0.48, 0.69, 0, true);
        add("paper", ivory, side * 8, 1.17, z - 0.36, 0.39, 0.05, 0.56, 0, true);
        add("wood", timber, side * 15.4, 3, z, 0.13, 4.0, 0.13, 0, true);
        add("lantern", 0xf4bc62, side * 15.4, 1.08, z, 0.5, 0.6, 0.5, 0, true);
      }
    }
    add("wood", timber, 14.5, 0.31, 0, 4.25, 0.61, 8.2, 0, true);
    add("wood", pillar, 14.7, 1.38, 0, 1.8, 0.14, 4, 0, true);
    add("wood", pillar, 14.7, 0.96, 0, 1.48, 0.82, 3.6, 0, true);
    for (const z of [-3.18, 0, 3.18]) {
      const tall = z === 0, height = tall ? 4.6 : 3.8;
      add("wood", timber, 19.86, height / 2 + 0.72, z, 0.23, height, 2.96, 0, true);
      add("wood", tall ? jade : jadeTrim, 19.71, height / 2 + 0.72, z, 0.10, height - 0.29, 2.64, 0, true);
      add("paper", gilding, 19.64, height * 0.55 + 0.72, z, 0.065, 0.25, 1.65, 0, true);
      const x = 19.59;
      for (const bar of [-0.60, 0.60]) {
        add("wood", gilding, x, 2.62, z + bar, 0.08, 1.86, 0.068, 0, true);
      }
    }
    for (const side of [-1, 1]) for (const z of [-10, 10]) {
      add("stone", masonry, side * 18.5, 0.22, z, 0.87, 0.44, 0.87, 0, true);
      add("wood", pillar, side * 18.5, 4.7, z, 0.58, 9.4, 0.58, 0, true);
    }
    return;
  }
  for (const center of [-width / 3, 0, width / 3]) {
    add("wood", timber, center - 2.6, 0.25, -3.9, 2.16, 0.5, 4.65, 0, true);
    add("paper", 0xded0ab, center - 2.6, 0.57, -3.9, 2.05, 0.17, 4.42, 0, true);
    add("paper", 0x6a8e74, center - 2.6, 0.69, -3.31, 2.08, 0.09, 3.14, 0, true);
    add("paper", 0xf7e6be, center - 2.6, 0.72, -5.67, 1.46, 0.15, 0.63, 0, true);
    add("wood", pillar, center + 2.5, 0.56, -4.34, 2.25, 1.12, 1.9, 0, true);
    add("wood", timber, center + 2.5, 1.20, -4.34, 2.42, 0.14, 2.0, 0, true);
    add("paper", ivory, center + 2.5, 1.31, -4.23, 0.76, 0.08, 0.92, 0, true);
    add("wood", timber, center + 3.38, 1.21, 2.6, 1.0, 2.42, 1.58, 0, true);
  }
}

export function createSeaGodPavilion({ mobile = false } = {}) {
  const root = new Group(), details = new Group(), roofs = new Group();
  root.name = "海神阁";
  details.name = "海神阁室内陈设";
  roofs.name = "海神阁屋顶";
  const geometry = { box: new BoxGeometry(), tile: hipRoof() };
  const materials = {
    stone: flat(0xffffff, { surface: "stone" }),
    wood: flat(0xffffff, { surface: "wood" }),
    plaster: flat(0xffffff, { surface: "plaster" }),
    paper: flat(0xffffff, { surface: "paper", look: { wrap: 0.55, trans: 0.38 } }),
    ceiling: flat(0xffffff, { surface: "wood", emissive: 0x30241a, emissiveIntensity: 0.55 }),
    lantern: glow(0xffffff, 1.12),
    tile: flat(0xffffff, { surface: "tile", look: { spec: 0.23 } }),
  };
  const groups = [new Map(), new Map()];
  for (const building of seaGodPavilion) {
    const { key, w, d, wall, roof, door } = building;
    const council = key === "council";
    function add(kind, color, x, y, z, w, h, d, turn = 0, near = false) {
      const [px, pz] = pavilionPoint(building, x, z);
      const batch = groups[Number(near)];
      if (!batch.has(kind)) batch.set(kind, []);
      batch.get(kind).push({ color, x: px, z: pz, y: y + building.floor, w, h, d, yaw: building.yaw + turn });
    }
    const roofWide = w + (council ? 9 : 5), roofDeep = d + (council ? 8 : 5);
    add("stone", masonry, 0, -0.42, 0, w + 3.2, 0.84, d + 4.6);
    add("wood", pillar, 0, -0.015, 0, w + 0.95, 0.13, d + 0.95);
    add("eave", timber, 0, wall + 0.02, 0, roofWide - 0.44, 0.47, roofDeep - 0.40);
    add("tile", jade, 0, wall + 0.16, 0, roofWide, roof, roofDeep);
    add("ceiling", 0x987655, 0, wall - 0.245, 0, w - 0.1, 0.20, d - 0.1);
    for (let i = -2; i <= 2; i++) {
      add("ceiling", timber, i * w / 6, wall - 0.48, 0, 0.48, 0.46, d);
    }
    if (council) {
      add("tile", 0x4a6751, 0, wall + 4.4, 0, w * 0.70, roof * 0.83, d * 0.72);
      add("eave", gilding, 0, wall + 12.13, 0, w * 0.25, 0.32, 0.49);
      add("tile", jadeTrim, 0, wall * 0.75, d * 0.5 + 3, w + 1.8, 3.0, 7.0);
      add("eave", timber, 0, wall * 0.75, d * 0.5 + 3, w + 1.8, 0.28, 6.7);
    } else add("eave", gilding, 0, wall + roof + 0.24, 0, roofWide * 0.36, 0.26, 0.35);
    for (const span of pavilionWallSpans(building)) {
      add("plaster", ivory, span.x, wall * 0.50, span.z, span.w, wall, span.d);
      for (const height of [0.36, wall * 0.78]) {
        add("wood", height > 0.5 ? pillar : timber, span.x, height, span.z, span.w + 0.08, 0.20, span.d + 0.08);
      }
    }
    const openings = council ? [0] : [-w / 3, 0, w / 3];
    for (const side of council ? [-1, 1] : [1]) for (const x of openings) {
      const z = side * d / 2, head = council ? 4.9 : 2.65;
      add("plaster", ivory, x, (wall + head) / 2, z, door + 0.1, wall - head, 0.48);
      add("wood", timber, x, head, z, door + 0.68, 0.32, 0.79);
      for (const sign of [-1, 1]) {
        add("wood", pillar, x + sign * (door / 2 + 0.13), head / 2, z, 0.29, head, 0.69);
      }
      if (council) {
        add("wood", timber, x, 5.88, z + side * 0.38, 4.2, 0.94, 0.16);
        add("paper", gilding, x, 5.88, z + side * 0.49, 3.86, 0.62, 0.07);
      }
    }
    const n = council ? 6 : 4, sw = w / n;
    for (const side of [-1, 1]) for (let j = 0; j <= n; j++) {
      const x = (j - n * 0.5) * sw, front = side * (d / 2 + (council ? 2.75 : 1.1));
      if (j === n / 2) continue;
      const h = council ? wall * 0.75 : wall;
      add("wood", pillar, x, h * 0.5, front, council ? 0.57 : 0.36, h, council ? 0.57 : 0.36);
      add("stone", masonry, x, 0.23, front, council ? 0.88 : 0.62, 0.46, council ? 0.88 : 0.62);
    }

    const windowOffsets = council ? [0.18, 0.34] : [0.24, 0.44];
    for (const x of windowOffsets.flatMap(offset => [-offset * w, offset * w])) {
      for (const side of [-1, 1]) {
        const z = side * (d / 2 + 0.28), y = council ? 3.45 : 2.23, h = council ? 2.5 : 1.35;
        add("wood", timber, x, y, z, 1.62, h + 0.22, 0.12);
        add("paper", 0xcdb474, x, y, z + side * 0.082, 1.38, h, 0.06);
        add("wood", pillar, x, y, z + side * 0.13, 0.105, h, 0.08);
        if (!mobile) add("wood", pillar, x, y - h * 0.23, z + side * 0.13, 1.30, 0.105, 0.08);
      }
    }
    furnish(add, council, w);
  }

  const pose = new Object3D(), color = new Color();
  groups.forEach((batches, i) => {
    for (const [kind, parts] of batches) {
      const mesh = new InstancedMesh(geometry[kind === "tile" ? "tile" : "box"],
        materials[kind === "eave" ? "wood" : kind], parts.length);
      mesh.name = "海神阁:" + kind;
      parts.forEach((part, index) => {
        pose.position.set(part.x, part.y, part.z);
        pose.rotation.y = part.yaw;
        pose.scale.set(part.w, part.h, part.d);
        pose.updateMatrix();
        mesh.setMatrixAt(index, pose.matrix);
        mesh.setColorAt(index, color.setHex(part.color));
      });
      mesh.computeBoundingSphere();
      mesh.castShadow = i === 0 && !mobile;
      mesh.receiveShadow = true;
      const parent = kind === "tile" || kind === "eave" || kind === "ceiling" ? roofs : i ? details : root;
      parent.add(mesh);
    }
  });
  root.add(details, roofs);
  const detailRange = mobile ? 122 : 178;
  const center = pose.position;
  root.userData.update = camera => {
    root.getWorldPosition(center);
    center.y += 14;
    details.visible = center.distanceToSquared(camera.position) < detailRange ** 2;
  };
  root.userData.setRoofVisible = visible => { roofs.visible = visible; };
  root.userData.stats = () => ({
    buildings: seaGodPavilion.length, residentialRooms: 6, councilSeats: 10,
    interiorsVisible: details.visible, roofVisible: roofs.visible,
  });
  return root;
}
