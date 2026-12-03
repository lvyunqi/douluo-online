import { Box3, BufferGeometry, Color, DataTexture, Float32BufferAttribute, FrontSide,
  LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, Vector3 } from "three";

export const starDouTrunkRadius = 1.22;

function surface(textured = false) {
  const positions = [], colors = [], faces = [], uv = [];
  return {
    vertex(x, y, z, color, shade = 1) {
      const index = positions.length / 3;
      positions.push(x, y, z);
      colors.push(color.r * shade, color.g * shade, color.b * shade);
      if (textured) uv.push((x - 0.33 * y + 0.25 * z) * 0.24, (z + 0.42 * y) * 0.24);
      return index;
    },
    triangle(a, b, c) { faces.push(a, b, c); },
    joinRings(lower, upper) {
      for (let i = 0; i < lower.length; i++) {
        const j = (i + 1) % lower.length;
        faces.push(lower[i], upper[i], upper[j], lower[i], upper[j], lower[j]);
      }
    },
    geometry() {
      const g = new BufferGeometry();
      g.setAttribute("position", new Float32BufferAttribute(positions, 3));
      g.setAttribute("color", new Float32BufferAttribute(colors, 3));
      if (textured) g.setAttribute("uv", new Float32BufferAttribute(uv, 2));
      g.setIndex(faces);
      g.computeVertexNormals();
      g.computeBoundingBox();
      g.computeBoundingSphere();
      return g;
    },
  };
}

function leafPattern() {
  // Stamp overlapping leaf shapes into one small repeating texture shared by every tree.
  const size = 64, pixels = new Uint8Array(size * size * 4);
  pixels.fill(245);
  for (let index = 3; index < pixels.length; index += 4) pixels[index] = 255;
  for (let i = 0; i < 145; i++) {
    const x = (i * 13 + i * i * 31) % size, y = (i * 47 + i * i * 17) % size;
    const a = i * 2.39996, cos = Math.cos(a), sin = Math.sin(a);
    const l = 2.2 + 2.1 * (0.5 + 0.5 * Math.sin(i * 3.59));
    for (let row = -5; row <= 5; row++) for (let col = -5; col <= 5; col++) {
      const u = (col * cos - row * sin) / l, v = col * sin + row * cos;
      if (Math.abs(u) > 1 || Math.abs(v) > 1.64 * (1 - u * u)) continue;
      const value = 177 + 37 * (0.5 + 0.5 * Math.cos(i * 4.11)) + 21 * (Math.abs(v) < 0.45);
      const offset = (((y + row + size) % size) * size + (x + col + size) % size) * 4;
      pixels[offset] = pixels[offset + 1] = pixels[offset + 2] = value;
    }
  }
  const texture = new DataTexture(pixels, size, size);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

function limb(mesh, positions, sides, color) {
  let lower;
  for (let row = 0; row < positions.length; row++) {
    const [x, y, z, r] = positions[row];
    const a = positions[Math.max(0, row - 1)], b = positions[Math.min(positions.length - 1, row + 1)];
    const axis = new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    const right = new Vector3(0, 0, 1).cross(axis).normalize();
    const across = right.clone().cross(axis);
    const ring = Array.from({ length: sides }, (_, i) => {
      const angle = i * 2 * Math.PI / sides;
      const u = r * Math.cos(angle), v = r * Math.sin(angle);
      return mesh.vertex(x + right.x * u + across.x * v, y + right.y * u + across.y * v,
        z + right.z * u + across.z * v, color, 0.81 + 0.09 * Math.cos(i * 1.7) + 0.10 * row / positions.length);
    });
    if (lower) mesh.joinRings(lower, ring);
    lower = ring;
  }
}

function crownLobe(mesh, center, radius, depth, phase, sides, color, twist) {
  const [x, y, z] = center;
  const foot = mesh.vertex(x, y - depth * 0.81, z, color, 0.51);
  const cap = mesh.vertex(x + radius * 0.11, y + depth, z - radius * 0.08, color, 1.07);
  const rings = [[0.72, -0.39], [1, 0.1], [0.61, 0.72]].map(([width, level], row) =>
    Array.from({ length: sides }, (_, i) => {
      const a = phase + i * 2 * Math.PI / sides + row * twist;
      const r = radius * width * (1 + 0.13 * Math.sin(i * 2.4 + phase));
      return mesh.vertex(x + r * Math.cos(a), y + depth * (level + 0.12 * Math.sin(i * 2 - phase)),
        z + 0.86 * r * Math.sin(a), color, 0.72 + 0.14 * row + 0.09 * Math.sin(a + 0.8));
    })
  );
  mesh.joinRings(rings[0], rings[1]);
  mesh.joinRings(rings[1], rings[2]);
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    mesh.triangle(foot, rings[0][i], rings[0][j]);
    mesh.triangle(cap, rings[2][j], rings[2][i]);
  }
}

/** A tall canopy tree with plated buttress roots and lianas, shared by the map and asset lab. */
export function buildStarDouTree(mobile = false) {
  const wood = surface(), leaves = surface(true);
  const bark = new Color(0x746050), root = new Color(0x585449), vine = new Color(0x49604a);
  const crowns = [0x507b48, 0x4b7545, 0x62894c, 0x467648].map((value) => new Color(value));
  const trunk = [[0, -0.42, 0, 1.37], [0.01, 2.5, -0.09, 1.04], [-0.28, 8.7, -0.08, 0.84],
    [0.25, 14.7, 0.32, 0.67], [0.82, 19.7, 0.07, 0.52], [0.53, 23.0, -0.10, 0.17]];
  limb(wood, trunk, mobile ? 7 : 10, bark);

  for (let i = 0; i < 5; i++) {
    const angle = i * 2.39996;
    const dx = Math.cos(angle), dz = Math.sin(angle), reach = 2.7 + 0.52 * Math.cos(i);
    const h = 3.3 + 0.8 * Math.sin(i * 1.9);
    const foot = wood.vertex(dx * reach, -0.18, dz * reach, root, 0.72);
    const ridge = wood.vertex(dx * 1.51, h * 0.41, dz * 1.51, root, 1.03);
    const shoulder = wood.vertex(dx * 0.83, h, dz * 0.83, bark);
    const left = wood.vertex(dx * 0.53 - dz * 0.63, -0.24, dz * 0.53 + dx * 0.63, root, 0.65);
    const right = wood.vertex(dx * 0.53 + dz * 0.63, -0.24, dz * 0.53 - dx * 0.63, root, 0.83);
    wood.triangle(shoulder, left, ridge);
    wood.triangle(ridge, left, foot);
    wood.triangle(shoulder, ridge, right);
    wood.triangle(ridge, foot, right);
  }

  const forks = mobile ? 5 : 7;
  for (let i = 0; i < forks; i++) {
    const angle = i * 2.39996 + 0.19;
    const dx = Math.cos(angle), dz = Math.sin(angle);
    const r = 4.75 + 1.48 * Math.cos(i * 1.4);
    const y = 18.8 + 3.5 * (i / forks) + 1.5 * Math.sin(i * 2);
    limb(wood, [[0.3, y - 5, 0.2, 0.48], [dx * 0.43 * r, y - 1.65, dz * 0.43 * r, 0.32],
      [dx * 0.79 * r, y - 0.14, dz * 0.79 * r, 0.14], [dx * r, y + 0.18, dz * r, 0.04]], 4, bark);
    crownLobe(leaves, [dx * r, y + 0.42, dz * r], 3.77 + 0.42 * Math.sin(i * 3),
      1.58 + 0.33 * Math.cos(i), angle, mobile ? 6 : 8, crowns[i % crowns.length], 0.16);
    if (i >= (mobile ? 3 : 4)) continue;
    const vx = dx * r * 0.81, vz = dz * r * 0.81;
    const length = 5.4 + 2.45 * Math.cos(i * 3.2);
    limb(wood, [[vx, y - length, vz + 0.48, 0.036], [vx + 0.37, y - length * 0.58, vz + 0.58, 0.053],
      [vx - 0.17, y - length * 0.25, vz + 0.14, 0.065], [vx, y - 0.3, vz, 0.076]], 3, vine);
  }
  crownLobe(leaves, [0.35, 23.1, -0.6], 4.89, 2.9, 0.12, mobile ? 7 : 10, crowns[2], 0.12);
  crownLobe(leaves, [-1.3, 19.9, 1.4], 3.42, 1.68, 0.94, mobile ? 6 : 8, crowns[3], 0.14);
  const trunkGeometry = wood.geometry(), leafGeometry = leaves.geometry();
  const box = new Box3().copy(trunkGeometry.boundingBox).union(leafGeometry.boundingBox);
  const center = leafGeometry.boundingBox.getCenter(new Vector3());
  const extent = leafGeometry.boundingBox.getSize(new Vector3());
  return {
    parts: [
      { geo: trunkGeometry, rule: { mode: "mul" }, side: FrontSide, mat: { surface: "bark" } },
      { geo: leafGeometry, map: leafPattern(), rule: { mode: "mul", crown: true }, side: FrontSide,
        mat: { look: { trans: 0.66, rim: 0.22, wrap: 0.52 } } },
    ],
    height: box.max.y,
    box,
    crown: { cx: center.x, cy: center.y, cz: center.z, rx: extent.x / 2, ry: extent.y / 2, rz: extent.z / 2 },
  };
}
