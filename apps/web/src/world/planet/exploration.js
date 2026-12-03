import { Group } from "three";
import { explorationYaw, sitePoint } from "./exploration-paths.js";
import { explorationPlaces } from "./exploration-map.js";
import { createExplorationModel } from "./exploration-models.js";

export function buildExplorationSite(site, heightAt, mobile = false) {
  const yaw = explorationYaw(site);
  const originY = heightAt(site.x, site.z);
  const model = createExplorationModel(site, {
    mobile,
    groundY: (x, z) => heightAt(...sitePoint(site, x, z, yaw)) - originY,
  });
  model.position.set(site.x, originY, site.z);
  model.rotation.y = yaw;
  model.name = site.id;
  const walls = model.userData.solids.map((shape) => {
    const [x, z] = sitePoint(site, shape.x, shape.z, yaw);
    return { x, z, halfX: shape.width / 2, halfZ: shape.depth / 2, yaw: yaw + shape.yaw,
      y0: originY + shape.y0, y1: originY + shape.y1, eaves: shape.eaves ?? 0 };
  });
  return { model, walls };
}

export function disposeExplorationSite(model) {
  model.removeFromParent();
  model.traverse((mesh) => {
    if (mesh.isMesh && !mesh.geometry.userData.shared) mesh.geometry.dispose();
  });
}

export function explorationWalls(heightAt) {
  return explorationPlaces.flatMap((site) => {
    const { model, walls } = buildExplorationSite(site, heightAt, true);
    disposeExplorationSite(model);
    return walls;
  });
}

export function createExplorationLayer(scene, world, mobile) {
  const root = new Group();
  root.name = "continental-exploration";
  scene.add(root);
  const range = mobile ? 570 : 900;
  const cacheLimit = mobile ? 2 : 4;
  const cached = new Map();
  const registered = new Set();
  let lastX = Infinity, lastY = Infinity, lastZ = Infinity;
  let visible = [];
  return {
    update(camera, feet) {
      const { x, y, z } = camera.position;
      if ((x - lastX) ** 2 + (y - lastY) ** 2 + (z - lastZ) ** 2 < 24 ** 2) return;
      lastX = x;
      lastY = y;
      lastZ = z;
      const candidates = [];
      for (const site of explorationPlaces) {
        if (Math.abs(site.x - x) > range || Math.abs(site.z - z) > range) continue;
        const distance = (x - site.x) ** 2 + (z - site.z) ** 2;
        if (distance < range ** 2 && Math.abs(y - world.baseHeightAt(site.x, site.z)) < range) {
          candidates.push({ site, distance });
        }
      }
      candidates.sort((a, b) => a.distance - b.distance);
      const near = candidates.slice(0, mobile ? 1 : 2);
      const atPlayer = candidates.find(({ site }) => (feet.x - site.x) ** 2 + (feet.z - site.z) ** 2 < site.radius ** 2);
      if (atPlayer && !near.includes(atPlayer)) near[near.length - 1] = atPlayer;
      visible = [];
      for (const entry of cached.values()) entry.model.visible = false;
      for (const { site } of near) {
        let entry = cached.get(site.id);
        if (!entry) {
          const { model, walls } = buildExplorationSite(site, world.baseHeightAt, mobile);
          root.add(model);
          if (!registered.has(site.id)) {
            for (const wall of walls) world.addCollider({
              box: true, hw: wall.halfX, hd: wall.halfZ, rot: wall.yaw, x: wall.x, z: wall.z,
              y0: wall.y0, y1: wall.y1, eaves: wall.eaves, tag: "exploration",
            });
            registered.add(site.id);
          }
          const triangles = model.children.reduce((sum, mesh) =>
            sum + (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count) / 3, 0);
          entry = { model, stats: { id: site.id, kind: site.kind, buildings: walls.length,
            triangles, drawCalls: model.children.length } };
        }
        cached.delete(site.id);
        cached.set(site.id, entry);
        entry.model.visible = true;
        visible.push(entry.stats);
      }
      while (cached.size > cacheLimit) {
        const [id, entry] = cached.entries().next().value;
        disposeExplorationSite(entry.model);
        cached.delete(id);
      }
    },
    stats: () => ({ sites: explorationPlaces.length, visible, cached: cached.size, cacheLimit }),
  };
}
