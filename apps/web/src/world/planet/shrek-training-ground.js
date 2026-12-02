import * as T from "three";
import { flat } from "../../reference/majo-world/core/mats.js";
import { shrekPracticeCircles, shrekTrainingBack, shrekTrainingCapacity, shrekTrainingGates,
  shrekTrainingGround, shrekTrainingOutline, shrekTrainingRows, shrekTrainingSections,
  shrekTrainingSteps } from "./shrek-training-layout.js";

const MASONRY = 0x9d9888;
const COPING = 0xd4c5a6;
const SEAT = 0xbbad91;
const TERRACE = 0xb7a78c;
const FIELD = 0xad9367;
const PAVEMENT = 0xcabb9c;
const GREEN = 0x526b63;
const GOLD = 0xac8b50;
const INK = 0x46544d;
const TURN = Math.PI * 2;

function archShape() {
  const shape = new T.Shape();
  shape.moveTo(-.5, 0); shape.lineTo(-.5, .72);
  shape.quadraticCurveTo(-.48, 1, 0, 1);
  shape.quadraticCurveTo(.48, 1, .5, .72);
  shape.lineTo(.5, 0); shape.lineTo(.34, 0); shape.lineTo(.34, .65);
  shape.quadraticCurveTo(.34, .82, 0, .83);
  shape.quadraticCurveTo(-.34, .82, -.34, .65);
  shape.lineTo(-.34, 0); shape.closePath();
  return new T.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false, curveSegments: 6, steps: 1 }).translate(0, 0, -.5);
}

export function createShrekTrainingGround({ mobile = false } = {}) {
  const group = new T.Group(), staticLayer = new T.Group(), nearLayer = new T.Group();
  group.name = "史莱克露天训练场";
  staticLayer.name = "演武场地面与环形看台";
  nearLayer.name = "看台石板、入口与训练器材";
  group.add(staticLayer, nearLayer);
  const groundMaterial = flat(0xffffff, { vertexColors: true, flatShading: false, surface: "stone", look: { detail: .24 } });
  const instanceMaterial = flat(0xffffff, { flatShading: true, surface: "stone", look: { detail: .23 } });
  const geometryCache = new Map();
  const parts = new Map([[staticLayer, new Map()], [nearLayer, new Map()]]);

  function meshFor(layer, name, geometry, color) {
    const rgb = new Float32Array(geometry.attributes.position.count * 3);
    const value = new T.Color(color);
    for (let i = 0; i < rgb.length; i += 3) value.toArray(rgb, i);
    geometry.setAttribute("color", new T.BufferAttribute(rgb, 3));
    const mesh = new T.Mesh(geometry, groundMaterial);
    mesh.name = name;
    mesh.receiveShadow = true;
    layer.add(mesh);
    return mesh;
  }

  function add(layer, shape, color, x, y, z, w, h, d, yaw = 0) {
    const pool = parts.get(layer);
    if (!pool.has(shape)) pool.set(shape, []);
    pool.get(shape).push([color, x, y, z, w, h, d, yaw]);
  }

  function band(layer, name, profile, sectors, color, closeEnds = false) {
    const positions = [], indices = [];
    for (const [start, end, steps] of sectors) {
      const offset = positions.length / 3;
      for (const [x, z, y] of profile) for (let i = 0; i <= steps; i++) {
        const theta = start + (end - start) * i / steps;
        const [px, pz] = shrekTrainingOutline(theta, x, z);
        positions.push(px, y, pz);
      }
      for (let row = 0; row < profile.length - 1; row++) for (let i = 0; i < steps; i++) {
        const a = offset + row * (steps + 1) + i, b = a + steps + 1;
        indices.push(a, b, a + 1, a + 1, b, b + 1);
      }
      if (!closeEnds) continue;
      for (const [theta, reverse] of [[start, true], [end, false]]) {
        const onGate = quadrants.some(([from, to]) => theta === from || theta === to);
        if (!onGate) continue;
        for (let row = 1; row < profile.length; row++) {
          const [outerX, outerZ, outerY] = profile[row - 1], [innerX, innerZ, innerY] = profile[row];
          if (outerX === innerX && outerZ === innerZ) continue;
          const [ax, az] = shrekTrainingOutline(theta, outerX, outerZ);
          const [bx, bz] = shrekTrainingOutline(theta, innerX, innerZ);
          const a = positions.length / 3;
          positions.push(ax, outerY, az, bx, innerY, bz, bx, .06, bz, ax, .06, az);
          if (reverse) indices.push(a, a + 2, a + 1, a, a + 3, a + 2);
          else indices.push(a, a + 1, a + 2, a, a + 2, a + 3);
        }
      }
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    meshFor(layer, name, geometry, color);
  }

  const segments = mobile ? 16 : 28;
  const quadrants = shrekTrainingGates.map(({ angle, gap }, i) =>
    [angle + gap, angle + Math.PI / 2 - shrekTrainingGates[(i + 1) % 4].gap, segments]);
  const fullRing = [[0, TURN, segments * 4]];
  band(staticLayer, "场地石铺与界沿", [[111, 79, .07], [79, 50, .07]], fullRing, TERRACE);
  band(staticLayer, "内圈沙石铺面", [[76, 47, .10], [.001, .001, .10]], fullRing, FIELD);
  band(staticLayer, "观战环带", [[79, 50, .07], [76, 47, .10]], fullRing, COPING);
  for (const [aisle, treads, color] of [[false, shrekTrainingRows, SEAT], [true, shrekTrainingSteps, COPING]]) {
    const sectors = shrekTrainingSections.filter(section => section.aisle === aisle)
      .map(({ start, end }) => [start, end, aisle ? 1 : mobile ? 4 : 7]);
    const profile = [];
    for (const { innerX, innerZ, outerX, outerZ, y } of treads.slice().reverse()) {
      profile.push([outerX, outerZ, y], [innerX, innerZ, y]);
    }
    profile.push([treads[0].innerX, treads[0].innerZ, .07]);
    band(staticLayer, aisle ? "看台石阶" : "干砌石看台", profile, sectors, color, !aisle);
    if (!aisle) {
      for (const { innerX, innerZ, y } of treads) for (const [start, end, divisions] of sectors) {
        // A jointed nosing helps read the individual terraces from a distance.
        for (let i = 0; i < divisions; i++) {
          const a = start + (end - start) * i / divisions;
          const b = start + (end - start) * (i + 1) / divisions;
          const [x0, z0] = shrekTrainingOutline(a, innerX + .21, innerZ + .21);
          const [x1, z1] = shrekTrainingOutline(b, innerX + .21, innerZ + .21);
          add(nearLayer, "box", PAVEMENT, (x0 + x1) / 2, y + .014, (z0 + z1) / 2,
            Math.hypot(x1 - x0, z1 - z0) - .045, .025, .28, -Math.atan2(z1 - z0, x1 - x0));
        }
      }
    }
  }
  const { x: backX, z: backZ, top: backTop } = shrekTrainingBack;
  band(staticLayer, "环形挡墙和顶沿", [[backX, backZ, -.45], [backX, backZ, backTop],
    [backX - 2.7, backZ - 2.7, backTop], [backX - 2.7, backZ - 2.7, shrekTrainingRows.at(-1).y]], quadrants, MASONRY, true);
  band(staticLayer, "环形石栏压顶", [[backX + .2, backZ + .2, backTop - .26], [backX + .2, backZ + .2, backTop + .06],
    [backX - 2.9, backZ - 2.9, backTop + .06], [backX - 2.9, backZ - 2.9, backTop - .26]], quadrants, COPING);
  band(nearLayer, "看台外墙石腰线", [[backX, backZ, 4.2], [backX + .14, backZ + .14, 4.22],
    [backX + .14, backZ + .14, 4.43], [backX, backZ, 4.48]], quadrants, COPING);

  for (const [i, { angle, gap, distance, width }] of shrekTrainingGates.entries()) {
    const yaw = Math.PI / 2 - angle;
    const x = Math.cos(angle) * distance, z = Math.sin(angle) * distance;
    add(staticLayer, "arch", COPING, x, .1, z, width, 13.2, 6.0, yaw);
    add(staticLayer, "box", GREEN, x, 13.54, z, width + 1, .65, 7.05, yaw);
    for (const side of [-1, 1]) {
      const front = side * 3.02;
      add(nearLayer, "arch", MASONRY, x + Math.cos(angle) * front, .1, z + Math.sin(angle) * front,
        width + .36, 13.38, .38, yaw);
      add(nearLayer, "box", GOLD, x + Math.cos(angle) * side * 3.58, 13.53, z + Math.sin(angle) * side * 3.58,
        width * .54, .13, .13, yaw);
    }
    for (const side of [-1, 1]) {
      const colX = x + side * Math.sin(angle) * width * .42;
      const colZ = z - side * Math.cos(angle) * width * .42;
      add(staticLayer, "box", MASONRY, colX, 3.25, colZ, width * .16, 6.5, 6.8, yaw);
      add(staticLayer, "box", COPING, colX, .36, colZ, width * .16, .72, 7.0, yaw);
      add(nearLayer, "box", GOLD, colX + Math.cos(angle) * 3.52, 5.75, colZ + Math.sin(angle) * 3.52, .45, 1.08, .35, yaw);
    }
    for (const direction of [-1, 1]) {
      const set = angle + direction * (gap + .31);
      const [px, pz] = shrekTrainingOutline(set, 104.6, 72.3);
      add(nearLayer, "box", GREEN, px, 11.65, pz, .16, 5.35, .16);
      add(nearLayer, "flag", GREEN, px, 12.7, pz, 2.1, 2.75, .2, yaw);
      add(nearLayer, "box", GOLD, px, 14.38, pz, .27, .18, .27);
    }
    const to = angle + Math.PI / 2 - shrekTrainingGates[(i + 1) % 4].gap;
    const from = angle + gap;
    for (let cell = 1; cell < 12; cell++) {
      const t = from + (to - from) * cell / 12;
      const [px, pz] = shrekTrainingOutline(t, backX, backZ);
      const [ax, az] = shrekTrainingOutline(t + .01, backX, backZ);
      const [bx, bz] = shrekTrainingOutline(t - .01, backX, backZ);
      const facing = -Math.atan2(az - bz, ax - bx);
      add(nearLayer, "box", MASONRY, px, 4.45, pz, .92, 8.92, .82, facing);
      add(nearLayer, "box", COPING, px, 8.61, pz, 1.3, .38, 1.02, facing);
    }
  }

  function circle(x, z, radius, color, height) {
    const rim = height - .065;
    add(staticLayer, "disc", COPING, x, rim / 2, z, radius, rim, radius);
    add(staticLayer, "disc", color, x, height - .039, z, radius - .62, .078, radius - .62);
    add(nearLayer, "disc", color === GREEN ? INK : PAVEMENT, x, height + .055, z, radius * .40, .018, radius * .40);
  }
  for (const { x, z, radius, surface, main } of shrekPracticeCircles) {
    circle(x, z, radius, main ? GREEN : x === 0 ? TERRACE : SEAT, surface);
  }
  for (let i = 0; i < 16; i++) {
    const phi = TURN * i / 16;
    const r = i % 2 ? 18 : 21;
    add(nearLayer, "box", GOLD, Math.cos(phi) * r, .26, Math.sin(phi) * r, i % 2 ? 1.1 : 2.2, .025, .26, -phi);
  }
  for (const side of [-1, 1]) for (const z of [-31, 31]) {
    const x = side * 48;
    for (let i = 0; i < 3; i++) {
      const px = x + (i - 1) * 4.8;
      add(nearLayer, "disc", GREEN, px, .21, z, .8, .35, .8);
      add(nearLayer, "disc", INK, px, 1.7, z, .28, 2.9, .28);
      add(nearLayer, "box", INK, px, 2.61, z, 2.0, .19, .18, side * .25);
      add(nearLayer, "disc", GOLD, px, 3.09, z, .36, .22, .36);
    }
  }

  function geometryOf(shape) {
    if (geometryCache.has(shape)) return geometryCache.get(shape);
    let geometry;
    if (shape === "box") geometry = new T.BoxGeometry(1, 1, 1);
    else if (shape === "arch") geometry = archShape();
    else if (shape === "disc") geometry = new T.CylinderGeometry(1, 1, 1, mobile ? 24 : 48);
    else {
      const shape = new T.Shape();
      shape.moveTo(0, .5); shape.lineTo(1, .5); shape.lineTo(1, -.24);
      shape.lineTo(.5, -.5); shape.lineTo(0, -.24); shape.closePath();
      geometry = new T.ExtrudeGeometry(shape, { depth: .10, bevelEnabled: false, curveSegments: 1 });
    }
    geometryCache.set(shape, geometry);
    return geometry;
  }

  const matrix = new T.Matrix4(), transform = new T.Object3D(), paint = new T.Color();
  for (const [layer, entries] of parts) for (const [shape, instances] of entries) {
    const geometry = geometryOf(shape);
    const batch = new T.InstancedMesh(geometry, instanceMaterial, instances.length);
    batch.name = shape;
    batch.receiveShadow = true;
    for (const [i, [color, x, y, z, w, h, d, yaw]] of instances.entries()) {
      transform.position.set(x, y, z);
      transform.rotation.y = yaw;
      transform.scale.set(w, h, d);
      matrix.compose(transform.position, transform.quaternion, transform.scale);
      batch.setMatrixAt(i, matrix);
      batch.setColorAt(i, paint.set(color));
    }
    batch.computeBoundingSphere();
    layer.add(batch);
  }
  const center = new T.Vector3(), scale = new T.Vector3();
  function countLayer(layer) {
    return layer.children.reduce((sum, child) => sum + (child.count ?? 1) *
      (child.geometry.index?.count ?? child.geometry.attributes.position.count) / 3, 0);
  }
  const farTriangles = countLayer(staticLayer), detailTriangles = countLayer(nearLayer);
  group.userData.update = (camera) => {
    group.updateWorldMatrix(true, false);
    center.setFromMatrixPosition(group.matrixWorld);
    scale.setFromMatrixScale(group.matrixWorld);
    nearLayer.visible = camera.position.distanceTo(center) < (mobile ? 185 : 264) * scale.x;
  };
  group.userData.stats = () => ({ visible: group.visible, detailsVisible: nearLayer.visible,
    draws: staticLayer.children.length + (nearLayer.visible ? nearLayer.children.length : 0),
    triangles: farTriangles + (nearLayer.visible ? detailTriangles : 0), rows: shrekTrainingRows.length,
    capacity: shrekTrainingCapacity, gates: shrekTrainingGates.length, width: 2 * shrekTrainingGround.halfWidth, length: 2 * shrekTrainingGround.halfLength });
  group.userData.dispose = () => {
    for (const layer of [staticLayer, nearLayer]) for (const object of layer.children) {
      if (object.isInstancedMesh) object.dispose();
      else object.geometry.dispose();
    }
    for (const geometry of geometryCache.values()) geometry.dispose();
    group.removeFromParent();
  };
  return group;
}
