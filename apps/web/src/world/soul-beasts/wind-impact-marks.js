import {
  AdditiveBlending, DoubleSide, Group, InstancedMesh, Matrix4, MeshBasicMaterial,
  Matrix3, PlaneGeometry, Quaternion, Raycaster, Vector3,
} from "three";

const MAX_MARKS = 24;
const STRUCTURE_NAME = /building|house|roof|wall|gate|tower|bridge|castle|city|structure|城|阁|屋|门|墙|殿|楼|塔|桥|亭|院|街区|建筑/i;
const IGNORE_NAME = /terrain|ground|water|grass|flora|tree|foliage|wolf|avatar|hero|shadow|particle|effect|splat|road/i;
const basis = new Matrix4();
const basisRotation = new Quaternion();
const normalMatrix = new Matrix3();

function namedStructure(object) {
  for (let node = object; node; node = node.parent) {
    if (IGNORE_NAME.test(node.name)) return false;
    if (STRUCTURE_NAME.test(node.name)) return true;
  }
  return false;
}

function visibleInTree(object) {
  for (let node = object; node; node = node.parent) {
    if (!node.visible) return false;
  }
  return true;
}

export function createWindImpactMarks(scene, world) {
  const raycaster = new Raycaster();
  const geometry = [
    new PlaneGeometry(2.0, 0.34),
    new PlaneGeometry(1.82, 0.06),
    new PlaneGeometry(1.86, 0.022),
  ];
  const records = [];
  const instanceTransform = new Matrix4();
  const localRotation = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), 0.56);
  const localPosition = new Vector3();
  const unitScale = new Vector3(1, 1, 1);
  const direction = new Vector3();
  const origin = new Vector3();
  const normal = new Vector3();
  const tangent = new Vector3();
  const bitangent = new Vector3();

  function remove(record) {
    scene.remove(record.root);
    for (const material of record.materials) material.dispose();
    records.splice(records.indexOf(record), 1);
  }

  function add(event, now) {
    const key = `${event.id}:${Math.round(event.to.x * 100)}:${Math.round(event.to.z * 100)}`;
    if (records.some((record) => record.key === key)) return false;
    direction.set(event.to.x - event.from.x, 0, event.to.z - event.from.z);
    const distance = direction.length();
    if (distance < 1 || event.ttl <= 0) return false;
    direction.multiplyScalar(1 / distance);
    origin.set(event.from.x, world.groundAt(event.from.x, event.from.z) + 1.35, event.from.z);
    scene.updateMatrixWorld(true);
    raycaster.set(origin, direction);
    // Navigation expands solid walls by the actor radius, so extend the cosmetic
    // ray to the facade after the server reports the projectile's stop point.
    raycaster.far = distance + 0.9;
    const hit = raycaster.intersectObjects(scene.children, true)
      .find((entry) => entry.object.isMesh && visibleInTree(entry.object) && namedStructure(entry.object));
    if (!hit?.face) return false;

    normal.copy(hit.face.normal).applyNormalMatrix(normalMatrix.getNormalMatrix(hit.object.matrixWorld));
    tangent.copy(direction).addScaledVector(normal, -direction.dot(normal)).normalize();
    if (tangent.lengthSq() < 0.001) tangent.set(1, 0, 0).addScaledVector(normal, -normal.x).normalize();
    bitangent.crossVectors(normal, tangent).normalize();
    const root = new Group();
    root.name = "疾风狼·建筑切痕";
    root.position.copy(hit.point).addScaledVector(normal, 0.014);
    basis.makeBasis(tangent, bitangent, normal);
    basisRotation.setFromRotationMatrix(basis);
    root.quaternion.copy(basisRotation);
    const materials = [
      new MeshBasicMaterial({ color: 0x58efff, transparent: true, opacity: 0, depthWrite: false,
        side: DoubleSide, blending: AdditiveBlending, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2 }),
      new MeshBasicMaterial({ color: 0xf6fff5, transparent: true, opacity: 0, depthWrite: false,
        side: DoubleSide, blending: AdditiveBlending, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -3 }),
      new MeshBasicMaterial({ color: 0xff5899, transparent: true, opacity: 0, depthWrite: false,
        side: DoubleSide, blending: AdditiveBlending, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4 }),
    ];

    for (let layer = 0; layer < geometry.length; layer++) {
      const mesh = new InstancedMesh(geometry[layer], materials[layer], 3);
      mesh.frustumCulled = false;
      mesh.renderOrder = 20 + layer;
      for (let cut = 0; cut < 3; cut++) {
        localPosition.set((cut - 1) * 0.20, (cut - 1) * 0.12, (layer + 1) * 0.003);
        instanceTransform.compose(localPosition, localRotation, unitScale);
        mesh.setMatrixAt(cut, instanceTransform);
      }
      mesh.instanceMatrix.needsUpdate = true;
      root.add(mesh);
    }
    scene.add(root);
    records.push({ key, root, materials, createdAt: now, ttl: event.ttl });
    while (records.length > MAX_MARKS) remove(records[0]);
    return true;
  }

  function update(now) {
    for (let index = records.length - 1; index >= 0; index--) {
      const record = records[index];
      const age = now - record.createdAt;
      const remaining = record.ttl - age;
      if (remaining <= 0) {
        remove(record);
        continue;
      }
      const fadeIn = Math.min(1, Math.max(0, age / 0.045));
      const fadeOut = Math.min(1, Math.max(0, remaining / 1.15));
      const flash = age < 0.095 ? 1 + (0.095 - age) * 3.2 : 1;
      record.materials[0].opacity = 0.34 * fadeIn * fadeOut * flash;
      record.materials[1].opacity = 0.96 * fadeIn * fadeOut * flash;
      record.materials[2].opacity = 0.38 * fadeIn * fadeOut * flash;
    }
  }

  function clear() {
    while (records.length) remove(records[records.length - 1]);
  }

  function dispose() {
    clear();
    for (const value of geometry) value.dispose();
  }

  return { add, update, clear, dispose, get count() { return records.length; } };
}
