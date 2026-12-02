import { GaussianBatch, type GaussianSplat } from "@worldforge/render-gaussian";
import type { ResourceScope } from "@worldforge/web";
import { Color, DoubleSide, Mesh, Quaternion, Vector3, type BufferGeometry, type Object3D, type PerspectiveCamera } from "three";

const spacing = 0.0032;

function triangles(geometry: BufferGeometry) {
  const positions = geometry.getAttribute("position"), colors = geometry.getAttribute("color");
  const index = geometry.getIndex();
  const color = new Color();
  const point = (i: number) => new Vector3().fromBufferAttribute(positions, index ? index.getX(i) : i);
  const result = [];
  for (let i = 0; i < (index?.count ?? positions.count); i += 3) {
    const v = index ? index.getX(i) : i;
    color.setRGB(colors.getX(v), colors.getY(v), colors.getZ(v));
    result.push({ a: point(i), b: point(i + 1), c: point(i + 2), color: `#${color.getHexString()}` });
  }
  return result;
}

function wingSplats(geometry: BufferGeometry): GaussianSplat[] {
  const faces = triangles(geometry);
  const points: GaussianSplat[] = [];
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox!;
  for (let z = min.z + spacing / 2; z <= max.z; z += spacing) {
    for (let x = min.x + spacing / 2; x <= max.x; x += spacing) {
      let y = -Infinity, color = "";
      for (const { a, b, c, color: pigment } of faces) {
        const dx = x - a.x, dz = z - a.z;
        const abx = b.x - a.x, abz = b.z - a.z, acx = c.x - a.x, acz = c.z - a.z;
        const area = abx * acz - abz * acx;
        if (Math.abs(area) < 1e-10) continue;
        const u = (dx * acz - dz * acx) / area, v = (abx * dz - abz * dx) / area;
        if (u < 0 || v < 0 || u + v > 1) continue;
        const height = a.y + u * (b.y - a.y) + v * (c.y - a.y);
        if (height > y) { y = height; color = pigment; }
      }
      if (color) points.push({ p: [x, y, z], s: [0.00195, 0.0007, 0.00195], c: color, a: 0.92 });
    }
  }
  return points;
}

function bodySplats(geometry: BufferGeometry): GaussianSplat[] {
  const points: GaussianSplat[] = [];
  const ab = new Vector3(), ac = new Vector3(), normal = new Vector3();
  const up = new Vector3(0, 1, 0), rotation = new Quaternion();
  for (const { a, b, c, color } of triangles(geometry)) {
    ab.subVectors(b, a);
    ac.subVectors(c, a);
    const area = normal.crossVectors(ab, ac).length() / 2;
    if (area < 1e-9) continue;
    rotation.setFromUnitVectors(up, normal.normalize());
    const radius = Math.max(0.0007, Math.sqrt(area) * 0.62);
    points.push({
      p: [(a.x + b.x + c.x) / 3, (a.y + b.y + c.y) / 3, (a.z + b.z + c.z) / 3],
      s: [radius, radius * 0.42, radius],
      c: color, a: 0.9,
      rotation: [rotation.x, rotation.y, rotation.z, rotation.w],
    });
  }
  return points;
}

export function createGaussianButterfly(object: Object3D, scope: ResourceScope) {
  const sources = object.children.filter((part): part is Mesh<BufferGeometry> => part instanceof Mesh);
  const samples = new Map<BufferGeometry, GaussianSplat[]>();
  const parts = sources.map((source) => {
    const geometry = source.geometry;
    let points = samples.get(geometry);
    if (!points) {
      const wing = sources.some((other) => other !== source && other.geometry === geometry);
      points = wing ? wingSplats(geometry) : bodySplats(geometry);
      samples.set(geometry, points);
    }
    const batch = scope.own(new GaussianBatch(points, { blend: "alpha" }));
    // The billboard shader keeps its winding even when the wing matrix is reflected.
    batch.mesh.material.side = DoubleSide;
    batch.mesh.matrixAutoUpdate = false;
    batch.mesh.visible = false;
    return { source, batch };
  });
  let enabled = false;
  return {
    count: parts.reduce((sum, { batch }) => sum + batch.count, 0),
    setVisible(visible: boolean) {
      if (visible === enabled) return;
      enabled = visible;
      for (const { source, batch } of parts) {
        source.visible = !visible;
        if (visible) object.add(batch.mesh);
        else batch.mesh.removeFromParent();
      }
    },
    update(camera: PerspectiveCamera, seconds: number) {
      if (!enabled) return;
      for (const { source, batch } of parts) {
        source.updateMatrix();
        batch.mesh.matrix.copy(source.matrix);
        batch.mesh.matrixWorldNeedsUpdate = true;
        batch.update(camera, 0, seconds);
      }
    },
  };
}
