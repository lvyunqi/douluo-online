import * as T from "three";
import { flat } from "../../reference/majo-world/core/mats.js";
import { mulberry32 } from "../../reference/majo-world/core/util.js";
import { createShrekArchitecture } from "./shrek-architecture.js";
import { createShrekDecoration } from "./shrek-decoration.js";
import { shrekLandmarkDecorations } from "./shrek-landmarks-decoration.js";
import { shrekStreetDecorations } from "./shrek-street-decoration.js";
import { createSeaGodPavilion } from "./shrek-pavilion.js";
import { createShrekStatues } from "./shrek-statues.js";
import { createShrekTrainingGround } from "./shrek-training-ground.js";
import { createShrekLifeTree, SHREK_TREE_HEIGHT, SHREK_TREE_RADIUS } from "./shrek-life-tree.js";
import { shrekMonuments, shrekPlaza } from "./shrek-plaza-layout.js";
import { shrekTrainingFloors, shrekTrainingGround } from "./shrek-training-layout.js";
import { seaGodIsland, seaGodLake, shrekBounds, shrekIslandDistance, shrekLakeDistance,
  shrekLayout, shrekPavilionFloors, shrekRoadDistance } from "./shrek-layout.js";

function addInstances(parent, geometry, material, items) {
  const mesh = new T.InstancedMesh(geometry, material, items.length);
  const pose = new T.Object3D();
  items.forEach(({ x, y, z, w, h, d, yaw = 0, color }, i) => {
    pose.position.set(x, y, z);
    pose.rotation.y = yaw;
    pose.scale.set(w, h, d);
    pose.updateMatrix();
    mesh.setMatrixAt(i, pose.matrix);
    if (color) mesh.setColorAt(i, new T.Color(color));
  });
  mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  parent.add(mesh);
  return mesh;
}

function buildShore(heightAt, mobile) {
  const group = new T.Group();
  group.name = "海神湖园林";
  const random = mulberry32(5372);
  const rocks = [], bark = [], leaves = [];
  function grove(x, z, height) {
    const y = heightAt(x, z);
    if (y < 1 || shrekRoadDistance(x, z, 6) < 4.8) return;
    bark.push({ x, z, y: y + height * 0.25, w: height * 0.12, h: height * 0.5, d: height * 0.12 });
    const angle = random() * Math.PI * 2;
    for (let i = 0; i < 4; i++) {
      const a = angle + i * 2.4, offset = (3 - i) * height * 0.052;
      const spread = height * (0.28 - i * 0.044);
      leaves.push({ x: x + Math.cos(a) * offset, z: z + Math.sin(a) * offset,
        y: y + height * (0.52 + i * 0.087), w: spread, h: height * 0.24, d: spread * 0.87,
        yaw: a, color: [0x526d3e, 0x6f8743, 0x6a834f, 0x839447][i] });
    }
  }
  const steps = mobile ? 72 : 128;
  for (let i = 0; i < steps; i++) {
    const angle = (i + random() * 0.6) / steps * Math.PI * 2;
    const dx = Math.cos(angle), dz = Math.sin(angle);
    const island = i % 3 === 0;
    const { x, z, rx, rz } = island ? seaGodIsland : seaGodLake;
    const distance = island ? shrekIslandDistance : shrekLakeDistance;
    const shore = (island ? 0.997 : 0.976) / distance(x + dx * rx, z + dz * rz);
    const px = x + dx * rx * shore, pz = z + dz * rz * shore;
    const scale = 0.5 + random() ** 2 * (island ? 3.1 : 4.5);
    rocks.push({ x: px, z: pz, y: heightAt(px, pz) - scale * 0.12, w: scale, h: scale * 0.55, d: scale * 0.81,
      yaw: angle, color: [0x908c79, 0xada18b, 0x717a69][i % 3] });
    if (i % 2 === 0 && !island) {
      const setback = shore + 0.075 + random() * 0.055;
      const tx = x + dx * rx * setback, tz = z + dz * rz * setback;
      if (i % 4 === 0 && !shrekLayout.buildings.some((b) =>
        Math.abs(b.x - tx) < b.w / 2 + 5 && Math.abs(b.z - tz) < b.d / 2 + 5)) grove(tx, tz, 5 + random() * 5);
    }
  }
  for (const [x, z] of [[1480, 477], [1481, 501], [1502, 536], [1551, 548], [1582, 540], [1605, 525],
    [1488, 449], [1515, 424], [1560, 431], [1607, 441]]) grove(x, z, 5.5 + random() * 5.5);
  addInstances(group, new T.IcosahedronGeometry(1, 0), flat(0xffffff, { surface: "rock" }), rocks);
  addInstances(group, new T.CylinderGeometry(0.4, 0.6, 1, 5), flat(0x68523d, { surface: "bark" }), bark);
  addInstances(group, new T.IcosahedronGeometry(1, mobile ? 0 : 1), flat(0xffffff, { look: { trans: 0.33 } }), leaves);
  return group;
}

export function createShrekCity(G) {
  const mobile = !!G.quality.mobile;
  const island = seaGodIsland;
  for (const floor of shrekPavilionFloors()) G.world.addPlatform(floor);
  for (const floor of shrekTrainingFloors()) G.world.addPlatform(floor);
  let root, architecture, decoration, shore, tree, pavilion, monuments, training;

  return {
    update(camera, seconds) {
      const { x, z } = camera.position;
      const dx = Math.max(shrekBounds.west - x, 0, x - shrekBounds.east);
      const dz = Math.max(shrekBounds.north - z, 0, z - shrekBounds.south);
      const visible = dx * dx + dz * dz < (mobile ? 1320 : 1840) ** 2;
      if (!root && visible) {
        root = new T.Group();
        root.name = "史莱克城";
        architecture = createShrekArchitecture(shrekLayout, G.world.heightAt, {
          mobile, multiDraw: G.renderer.extensions.has("WEBGL_multi_draw"),
        });
        decoration = createShrekDecoration([...shrekStreetDecorations(), ...shrekLandmarkDecorations()],
          G.world.heightAt, { mobile });
        shore = buildShore(G.world.heightAt, mobile);
        tree = createShrekLifeTree({ mobile, distant: true });
        tree.position.set(island.x, G.world.heightAt(island.x, island.z), island.z);
        pavilion = createSeaGodPavilion({ mobile });
        pavilion.position.set(island.x, 0, island.z);
        monuments = createShrekStatues(shrekMonuments, G.world.heightAt, { mobile });
        root.add(architecture, decoration, shore, tree, pavilion, monuments);
        G.scene.add(root);
      }
      if (!root) return;
      root.visible = visible;
      decoration.visible = visible;
      decoration.userData.update(camera, G.journeyWeather.state.night);
      if (!visible) return;
      const range = Math.hypot(x - island.x, z - island.z);
      shore.visible = range < (mobile ? 540 : 790);
      const trainingRange = Math.hypot(x - shrekTrainingGround.x, z - shrekTrainingGround.z);
      const trainingVisible = trainingRange < (mobile ? 840 : 1050);
      if (!training && trainingVisible) {
        training = createShrekTrainingGround({ mobile });
        training.position.set(shrekTrainingGround.x, shrekTrainingGround.grade, shrekTrainingGround.z);
        root.add(training);
      }
      if (training) {
        training.visible = trainingVisible;
        if (trainingVisible) training.userData.update(camera);
      }
      architecture.userData.update?.(camera);
      pavilion.userData.update(camera);
      monuments.userData.update(camera, seconds, G.journeyWeather.state.sunlight);
      tree.userData.update(camera, seconds, G.journeyWeather.state.sunlight);
    },
    stats() {
      const treeStats = tree?.userData.stats();
      return { visible: root?.visible ?? false, resident: !!root, buildings: shrekLayout.buildings.length,
        wallSegments: shrekLayout.wallSegments.length, lake: [seaGodLake.rx * 2, seaGodLake.rz * 2],
        island: [island.rx * 2, island.rz * 2], treeHeight: SHREK_TREE_HEIGHT, treeRadius: SHREK_TREE_RADIUS,
        plaza: [shrekPlaza.halfWidth * 2, shrekPlaza.halfLength * 2],
        training: training && { ...training.userData.stats(), visible: !!root?.visible && training.visible },
        monuments: monuments?.userData.stats(),
        architecture: architecture?.userData.stats?.(),
        decoration: decoration?.userData.stats(),
        treeQuality: root?.visible ? treeStats.quality : null,
        pavilion: pavilion?.userData.stats(),
        gaussian: root?.visible ? treeStats.canopy : { ...treeStats?.canopy, visible: false } };
    },
  };
}
