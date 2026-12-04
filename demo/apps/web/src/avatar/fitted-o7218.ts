import {
  Box3, DynamicDrawUsage, Float32BufferAttribute, Group, Matrix3, Mesh, SkinnedMesh,
  Uint16BufferAttribute, Vector3, type BufferAttribute, type BufferGeometry, type Object3D,
} from "three";
import { createUniformSkirtRig } from "./o7218-skirt-rig";

const neighborCount = 40;
type Point = { id: number; x: number; y: number; z: number };
type Node = { point: Point; axis: "x" | "y" | "z"; left?: Node; right?: Node };

function pointTree(points: Point[], depth = 0): Node | undefined {
  if (!points.length) return;
  const axis = (["x", "y", "z"] as const)[depth % 3];
  points.sort((a, b) => a[axis] - b[axis]);
  const middle = points.length >> 1;
  return { point: points[middle], axis,
    left: pointTree(points.slice(0, middle), depth + 1), right: pointTree(points.slice(middle + 1), depth + 1) };
}

function nearest(tree: Node, point: Point, count: number) {
  const found: { point: Point; distance: number }[] = [];
  function visit(node: Node | undefined) {
    if (!node) return;
    const p = node.point;
    const distance = (p.x - point.x) ** 2 + (p.y - point.y) ** 2 + (p.z - point.z) ** 2;
    let index = found.length;
    while (index > 0 && found[index - 1].distance > distance) index--;
    if (index < count) {
      found.splice(index, 0, { point: p, distance });
      if (found.length > count) found.pop();
    }
    const difference = point[node.axis] - p[node.axis];
    visit(difference < 0 ? node.left : node.right);
    if (found.length < count || difference * difference <= found[found.length - 1].distance)
      visit(difference < 0 ? node.right : node.left);
  }
  visit(tree);
  return found;
}

function bodyPoints(geometry: BufferGeometry) {
  const position = geometry.getAttribute("position");
  const source = geometry.getAttribute("_source_vertex");
  const seen = new Set<number>(), points: Point[] = [];
  for (let id = 0; id < position.count; id++) {
    const sourceId = source?.getX(id) ?? id;
    if (seen.has(sourceId)) continue;
    seen.add(sourceId);
    points.push({ id, x: position.getX(id), y: position.getY(id), z: position.getZ(id) });
  }
  return points;
}

/** Transfer the nearest body influences to the generated garments after their initial fit. */
export function skinFittedGarment(body: SkinnedMesh, garment: Group) {
  const tree = pointTree(bodyPoints(body.geometry))!;
  const joints = body.geometry.getAttribute("skinIndex");
  const weights = body.geometry.getAttribute("skinWeight");
  for (const panel of [...garment.children]) {
    if (!(panel instanceof Mesh)) continue;
    const position = panel.geometry.getAttribute("position");
    const indices = new Uint16Array(position.count * 4), influences = new Float32Array(position.count * 4);
    for (let id = 0; id < position.count; id++) {
      const point = { id, x: position.getX(id), y: position.getY(id), z: position.getZ(id) };
      const combined = new Map<number, number>();
      for (const { point: anchor, distance } of nearest(tree, point, 6)) {
        const strength = 1 / (distance + 0.003 ** 2);
        for (let slot = 0; slot < 4; slot++) {
          const index = joints.getComponent(anchor.id, slot);
          combined.set(index, (combined.get(index) ?? 0) + weights.getComponent(anchor.id, slot) * strength);
        }
      }
      const dominant = [...combined].sort((a, b) => b[1] - a[1]).slice(0, 4);
      const total = dominant.reduce((sum, [, weight]) => sum + weight, 0);
      dominant.forEach(([index, weight], slot) => {
        indices[id * 4 + slot] = index;
        influences[id * 4 + slot] = weight / total;
      });
    }
    panel.geometry.setAttribute("skinIndex", new Uint16BufferAttribute(indices, 4));
    panel.geometry.setAttribute("skinWeight", new Float32BufferAttribute(influences, 4));
    const skinned = new SkinnedMesh(panel.geometry, panel.material);
    skinned.bind(body.skeleton, body.bindMatrix);
    skinned.frustumCulled = false;
    garment.remove(panel).add(skinned);
  }
}

/** The reference is the female bind pose used by the imported uniform. */
export function createFittedO7218(
  body: SkinnedMesh, neutral: BufferGeometry, reference: BufferGeometry, source: Object3D,
) {
  const referencePoints = bodyPoints(reference), tree = pointTree([...referencePoints])!;
  reference.computeBoundingBox();
  neutral.computeBoundingBox();
  const referenceBounds = reference.boundingBox!, neutralBounds = neutral.boundingBox!;
  const referenceSize = referenceBounds.getSize(new Vector3()), neutralSize = neutralBounds.getSize(new Vector3());
  const toReference = (point: Point): Point => ({ id: point.id,
    x: (point.x - neutralBounds.min.x) * referenceSize.x / neutralSize.x + referenceBounds.min.x,
    y: (point.y - neutralBounds.min.y) * referenceSize.y / neutralSize.y + referenceBounds.min.y,
    z: (point.z - neutralBounds.min.z) * referenceSize.z / neutralSize.z + referenceBounds.min.z,
  });
  // The two MB-Lab bodies have different topology. Blend nearby male surface
  // samples in normalized coordinates so the transfer stays smooth between them.
  const targetTree = reference === neutral ? undefined : pointTree(bodyPoints(neutral).map(toReference));
  const targets = referencePoints.map(point => {
    const neighbors = targetTree ? nearest(targetTree, point, 16) : [{ point, distance: 0 }];
    const weights = neighbors.map(({ distance }) => 1 / (distance + 0.025 ** 2) ** 2);
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    return { point, ids: Uint32Array.from(neighbors, ({ point }) => point.id),
      weights: Float32Array.from(weights, weight => weight / total) };
  });
  const deltas = new Float64Array(reference.getAttribute("position").count * 3);
  const live = body.geometry.getAttribute("position");
  const mesh = new Group();
  mesh.name = "O7218 白色制服 · 体型贴合";
  const covariance = new Matrix3(), inverse = new Matrix3(), offset = new Vector3(), gradient = new Vector3();
  const normalMatrix = new Matrix3(), normalVector = new Vector3();
  const bindings = new Map<string, { ids: Uint32Array; weights: Float32Array; gradients: Float32Array }>();

  function bind(point: Point) {
    const key = `${point.x.toFixed(6)},${point.y.toFixed(6)},${point.z.toFixed(6)}`;
    const cached = bindings.get(key);
    if (cached) return cached;
    const neighbors = nearest(tree, point, neighborCount);
    const weights = neighbors.map(({ distance }) => 1 / (distance + 0.025 ** 2) ** 2);
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    let cx = 0, cy = 0, cz = 0;
    for (let i = 0; i < neighbors.length; i++) {
      weights[i] /= total;
      const p = neighbors[i].point;
      cx += weights[i] * p.x;
      cy += weights[i] * p.y;
      cz += weights[i] * p.z;
    }
    let xx = 0, xy = 0, xz = 0, yy = 0, yz = 0, zz = 0;
    for (let i = 0; i < neighbors.length; i++) {
      const p = neighbors[i].point, w = weights[i];
      const x = p.x - cx, y = p.y - cy, z = p.z - cz;
      xx += w * x * x; xy += w * x * y; xz += w * x * z;
      yy += w * y * y; yz += w * y * z; zz += w * z * z;
    }
    // Moving least squares transfers local length/width changes to the cloth's
    // offset from the body. Regularization stabilizes nearly planar skin patches.
    const regularizer = Math.max(1e-7, (xx + yy + zz) * 0.02);
    covariance.set(xx + regularizer, xy, xz, xy, yy + regularizer, yz, xz, yz, zz + regularizer);
    inverse.copy(covariance).invert();
    offset.set(point.x - cx, point.y - cy, point.z - cz).applyMatrix3(inverse);
    const binding = {
      ids: Uint32Array.from(neighbors, ({ point }) => point.id * 3),
      weights: Float32Array.from(neighbors, ({ point: p }, i) =>
        weights[i] * (1 + offset.x * (p.x - cx) + offset.y * (p.y - cy) + offset.z * (p.z - cz))),
      gradients: Float32Array.from(neighbors.flatMap(({ point: p }, i) => {
        gradient.set(p.x - cx, p.y - cy, p.z - cz).applyMatrix3(inverse).multiplyScalar(weights[i]);
        return [gradient.x, gradient.y, gradient.z];
      })),
    };
    bindings.set(key, binding);
    return binding;
  }

  const female = reference === neutral;
  const bodyJoints = new Map(body.skeleton.bones.map(({ name }, joint) => [name, joint]));
  const pelvisJoint = bodyJoints.get("pelvis")!;
  const legJoints = ["thigh_L", "calf_L", "foot_L", "thigh_R", "calf_R", "foot_R"].map(name => bodyJoints.get(name)!);
  const skirtRig = female ? createUniformSkirtRig(body, pelvisJoint, legJoints) : undefined;
  if (skirtRig) mesh.add(skirtRig.root);
  const skirtJoints = new Set([pelvisJoint, legJoints[0], legJoints[3]]);
  source.updateMatrixWorld(true);
  let triangles = 0;
  const parts: { geometry: BufferGeometry; position: BufferAttribute; rest: Float32Array;
    normal: BufferAttribute; restNormals: Float32Array; anchors: ReturnType<typeof bind>[] }[] = [];
  const skeletons = new Set<SkinnedMesh["skeleton"]>();
  source.traverse((node) => {
    const original = node as SkinnedMesh;
    if (!original.isMesh) return;
    const geometry = original.geometry;
    geometry.applyMatrix4(original.matrixWorld);
    let part: Mesh = new Mesh(geometry, original.material);
    if (skirtRig && original.isSkinnedMesh) {
      const sourceJoints = geometry.getAttribute("skinIndex");
      const jointMap = original.skeleton.bones.map(({ name }) => {
        const joint = bodyJoints.get(name);
        if (joint === undefined) throw new Error(`O7218 制服包含未知骨骼 ${name}`);
        return joint;
      });
      const indices = Uint16Array.from(sourceJoints.array, joint => jointMap[joint]);
      const sourceWeights = geometry.getAttribute("skinWeight");
      const weights = new Float32Array(sourceWeights.count * 4);
      const position = geometry.getAttribute("position");
      for (let vertex = 0; vertex < sourceWeights.count; vertex++) {
        const offset = vertex * 4;
        let influence = 0;
        for (let slot = 0; slot < 4; slot++) {
          const weight = sourceWeights.getComponent(vertex, slot);
          weights[offset + slot] = weight;
          if (skirtJoints.has(indices[offset + slot])) influence += weight;
        }
        if (influence > .5) {
          skirtRig.bindVertex(position.getX(vertex), position.getY(vertex), position.getZ(vertex), indices, weights, offset);
        }
      }
      geometry.setAttribute("skinIndex", new Uint16BufferAttribute(indices, 4));
      geometry.setAttribute("skinWeight", new Float32BufferAttribute(weights, 4));
      const skinned = new SkinnedMesh(geometry, original.material);
      skinned.bind(skirtRig.skeleton, body.bindMatrix);
      skinned.frustumCulled = false;
      part = skinned;
    } else {
      geometry.deleteAttribute("skinIndex");
      geometry.deleteAttribute("skinWeight");
    }
    const position = geometry.getAttribute("position") as BufferAttribute;
    position.setUsage(DynamicDrawUsage);
    const normal = geometry.getAttribute("normal") as BufferAttribute;
    normal.setUsage(DynamicDrawUsage);
    const anchors = Array.from({ length: position.count }, (_, id) =>
      bind({ id, x: position.getX(id), y: position.getY(id), z: position.getZ(id) }));
    parts.push({ geometry, position, normal, anchors,
      rest: Float32Array.from(position.array), restNormals: Float32Array.from(normal.array) });
    triangles += (geometry.index?.count ?? position.count) / 3;
    part.name = "O7218 制服";
    mesh.add(part);
    if (original.isSkinnedMesh) skeletons.add(original.skeleton);
  });
  for (const skeleton of skeletons) skeleton.dispose();
  if (!parts.length) throw new Error("O7218 制服缺少服装网格");

  // Remove the covered body faces while worn. The mask follows the original body
  // vertices through morphs, preserving the neck, hands and exposed lower legs.
  const originalIndex = body.geometry.index!;
  const neutralPosition = neutral.getAttribute("position");
  function covered(id: number) {
    const p = toReference({ id, x: neutralPosition.getX(id), y: neutralPosition.getY(id), z: neutralPosition.getZ(id) });
    const x = Math.abs(p.x), y = p.y;
    if (y > 0.60 && y < 1.405 && x < (y < 1.16 ? 0.24 : 0.20)) return true;
    const arm = [[0.146, 1.378], [0.3304, 1.2328], [0.5699, 1.1138]];
    for (let segment = 0; segment < 2; segment++) {
      const a = arm[segment], b = arm[segment + 1], dx = b[0] - a[0], dy = b[1] - a[1];
      const t = ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy);
      if (t < 0 || t > (segment === 1 ? 0.93 : 1)) continue;
      if (Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy) < 0.085) return true;
    }
    return false;
  }
  const hidden = Array.from({ length: neutralPosition.count }, (_, id) => covered(id));
  const animatedMask = Array.from({ length: neutralPosition.count }, (_, id) => {
    const x = Math.abs(neutralPosition.getX(id)), y = neutralPosition.getY(id);
    const underShoulder = x > .086 && x < .234 && y > 1.35 && y < 1.46;
    // The moving hem can expose more thigh than in the static fitting.
    return (hidden[id] && y > .655) || underShoulder;
  });
  const visible: number[] = [], staticOnly: number[] = [], animatedOnly: number[] = [], concealed: number[] = [];
  for (let i = 0; i < originalIndex.count; i += 3) {
    const triangle = [originalIndex.getX(i), originalIndex.getX(i + 1), originalIndex.getX(i + 2)];
    const staticHidden = triangle.every(vertex => hidden[vertex]);
    const animatedHidden = female ? triangle.every(vertex => animatedMask[vertex]) : staticHidden;
    const target = staticHidden ? (animatedHidden ? concealed : animatedOnly)
      : animatedHidden ? staticOnly : visible;
    target.push(...triangle);
  }
  originalIndex.copyArray([...staticOnly, ...visible, ...animatedOnly, ...concealed]);
  originalIndex.needsUpdate = true;
  const bounds = new Box3(), point = new Vector3();
  const waist = new Box3(), chest = new Box3();
  return {
    mesh, triangles, skirtBones: skirtRig?.count ?? 0,
    setWorn(worn: boolean, animated = false) {
      const offset = worn && animated ? staticOnly.length : 0;
      const count = !worn ? originalIndex.count : visible.length + (animated ? animatedOnly.length : staticOnly.length);
      body.geometry.setDrawRange(offset, count);
      skirtRig?.setAnimated(worn && animated);
    },
    sample(dt: number, reset: boolean, heading: number) {
      skirtRig?.sample(dt, reset, heading);
    },
    dispose() { skirtRig?.dispose(); },
    fit() {
      bounds.makeEmpty(); waist.makeEmpty(); chest.makeEmpty();
      for (const { point, ids, weights } of targets) {
        let x = 0, y = 0, z = 0;
        for (let i = 0; i < ids.length; i++) {
          x += weights[i] * live.getX(ids[i]);
          y += weights[i] * live.getY(ids[i]);
          z += weights[i] * live.getZ(ids[i]);
        }
        deltas[point.id * 3] = x - point.x;
        deltas[point.id * 3 + 1] = y - point.y;
        deltas[point.id * 3 + 2] = z - point.z;
      }
      let changedVertices = 0;
      for (const { geometry, position, rest, normal, restNormals, anchors } of parts) {
        for (let vertex = 0; vertex < position.count; vertex++) {
          const { ids, weights, gradients } = anchors[vertex];
          let dx = 0, dy = 0, dz = 0;
          let xx = 1, xy = 0, xz = 0, yx = 0, yy = 1, yz = 0, zx = 0, zy = 0, zz = 1;
          for (let i = 0; i < ids.length; i++) {
            const x = deltas[ids[i]], y = deltas[ids[i] + 1], z = deltas[ids[i] + 2];
            const gx = gradients[i * 3], gy = gradients[i * 3 + 1], gz = gradients[i * 3 + 2];
            dx += weights[i] * x; dy += weights[i] * y; dz += weights[i] * z;
            xx += x * gx; xy += x * gy; xz += x * gz;
            yx += y * gx; yy += y * gy; yz += y * gz;
            zx += z * gx; zy += z * gy; zz += z * gz;
          }
          const i = vertex * 3;
          point.set(rest[i] + dx, rest[i + 1] + dy, rest[i + 2] + dz);
          position.setXYZ(vertex, point.x, point.y, point.z);
          bounds.expandByPoint(point);
          if (Math.abs(rest[i + 1] - 1.115) < 0.025 && Math.abs(rest[i]) < 0.26) waist.expandByPoint(point);
          if (rest[i + 1] > 1.28 && rest[i + 1] < 1.40 && Math.abs(rest[i]) < 0.22) chest.expandByPoint(point);
          if (Math.hypot(dx, dy, dz) > 1e-6) changedVertices++;
          // Preserve the imported smoothing and hard edges while rotating normals
          // with the local deformation of the body surface.
          normalMatrix.set(xx, xy, xz, yx, yy, yz, zx, zy, zz).invert().transpose();
          normalVector.fromArray(restNormals, i).applyMatrix3(normalMatrix).normalize();
          normal.setXYZ(vertex, normalVector.x, normalVector.y, normalVector.z);
        }
        position.needsUpdate = true;
        normal.needsUpdate = true;
        geometry.computeBoundingBox();
        geometry.computeBoundingSphere();
      }
      return { neckline: bounds.max.y, hem: bounds.min.y, waist: waist.max.y,
        waistWidth: waist.max.x - waist.min.x, chestWidth: chest.max.x - chest.min.x,
        changedVertices, coveredBodyTriangles: (animatedOnly.length + concealed.length) / 3 };
    },
  };
}
