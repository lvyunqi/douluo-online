import { Group } from "three";
import { hash2 } from "../../reference/majo-world/core/util.js";
import { alpineWeight } from "./biome.js";
import { chartNorth } from "./coordinates.js";
import { destinations } from "./ground-chart.js";
import { roads, trunkRoadDistance } from "./roads.js";
import { buildRoadsideLandmark } from "./roadside-landmark-model.js";
import { explorationSiteAt } from "./exploration-paths.js";

const cellSize = 256;
const cellKey = (x, z) => `${x},${z}`;
// Base dimensions stay shared across all pieces of a kind, including the exhibit.
const footprint = { shelter: [3.36, 2.3], marker: [2.4, 1.2], lookout: [2.4, 2.1], cairn: [2.8, 1.8] };
const townCentres = [...destinations.values()].filter(place => place.route && !place.atlasId && place.id !== "forest");

function interpolateRoad(points, distance, cursor) {
  for (; cursor.index < points.length; cursor.index++) {
    const [ax, az] = points[cursor.index - 1], [bx, bz] = points[cursor.index];
    const dx = bx - ax, dz = bz - az;
    const length = Math.hypot(dx, dz);
    if (length && cursor.distance + length >= distance) {
      const fraction = (distance - cursor.distance) / length;
      return [ax + dx * fraction, az + dz * fraction, dx / length, dz / length];
    }
    cursor.distance += length;
  }
  return null;
}

export function planRoadsideLandmarks(heightAt) {
  const sites = [];
  for (const [index, route] of roads.entries()) {
    const { points } = route;
    const cursor = { index: 1, distance: 0 };
    const length = points.slice(1).reduce((total, [x, z], i) => total + Math.hypot(x - points[i][0], z - points[i][1]), 0);
    const distances = [145];
    if (index === 0) distances.push(680, 1340);
    for (let distance = 2700 + index * 92; distance < length - 1000; distance += 3800) distances.push(distance);
    distances.push(length - (route.to === "haotian" ? 148 : 120));
    for (const [ordinal, distance] of distances.entries()) {
      const position = interpolateRoad(points, distance, cursor);
      if (!position) break;
      const [roadX, roadZ, dx, dz] = position;
      const north = chartNorth(roadZ);
      const roll = hash2(index + 14, ordinal + 19);
      const height = heightAt(roadX, roadZ);
      const kind = north > 27_900 && alpineWeight(height, north) > 0.35 ? "cairn" : route.to === "haotian" || height > 820 ? "lookout" :
        roll < 0.56 ? "shelter" : "marker";
      const [halfX, halfZ] = footprint[kind];
      const prefer = roll < 0.5 ? -1 : 1;
      for (const side of [prefer, -prefer]) {
        const x = roadX + dz * 10.5 * side, z = roadZ - dx * 10.5 * side;
        const y = heightAt(x, z);
        if (y <= 4 || trunkRoadDistance(x, z) < 5 || explorationSiteAt(x, z) ||
            townCentres.some(place => (place.x - x) ** 2 + (place.z - z) ** 2 < 85 ** 2) ||
            sites.some(site => (site.x - x) ** 2 + (site.z - z) ** 2 < 110 ** 2)) continue;
        const yaw = Math.atan2(roadX - x, roadZ - z);
        const sin = Math.sin(yaw), cos = Math.cos(yaw);
        let low = y, high = y;
        for (const a of [-halfX, halfX]) for (const b of [-halfZ, halfZ]) {
          const corner = heightAt(x + a * cos + b * sin, z - a * sin + b * cos);
          low = Math.min(low, corner);
          high = Math.max(high, corner);
        }
        if (high - low > (kind === "cairn" ? 0.9 : 0.62)) continue;
        sites.push({ x, z, y: kind === "shelter" ? high : low, yaw, kind, from: route.from, to: route.to });
        break;
      }
    }
  }
  return sites;
}

export function createRoadsideLandmarks(scene, heightAt, { mobile = false } = {}) {
  const root = new Group();
  root.name = "roadside-landmarks";
  scene.add(root);
  let bins, sites = [];
  let previousX = Infinity, previousY = Infinity, previousZ = Infinity;
  const templates = new Map();
  const visible = new Map();
  function initialize() {
    bins = new Map();
    sites = planRoadsideLandmarks(heightAt);
    for (const site of sites) {
      const key = cellKey(Math.floor(site.x / cellSize), Math.floor(site.z / cellSize));
      if (!bins.has(key)) bins.set(key, []);
      bins.get(key).push(site);
    }
  }
  return {
    update(camera) {
      const { x, y, z } = camera.position;
      if (!bins && Math.max(Math.abs(x), Math.abs(z)) < 7160) return;
      if ((previousX - x) ** 2 + (previousY - y) ** 2 + (previousZ - z) ** 2 < 22 ** 2) return;
      previousX = x;
      previousY = y;
      previousZ = z;
      if (!bins) initialize();
      const range = mobile ? 300 : 420;
      const candidates = [];
      for (let i = Math.floor((x - range) / cellSize); i <= Math.floor((x + range) / cellSize); i++) {
        for (let j = Math.floor((z - range) / cellSize); j <= Math.floor((z + range) / cellSize); j++) {
          const bucket = bins.get(cellKey(i, j));
          if (!bucket) continue;
          for (const site of bucket) {
            const distance = (x - site.x) ** 2 + (y - site.y) ** 2 + (z - site.z) ** 2;
            if (distance < range ** 2) candidates.push({ site, distance });
          }
        }
      }
      candidates.sort((a, b) => a.distance - b.distance);
      const next = new Set(candidates.slice(0, mobile ? 3 : 5).map(({ site }) => site));
      for (const [site, mesh] of visible) {
        if (next.has(site)) continue;
        mesh.removeFromParent();
        visible.delete(site);
      }
      for (const site of next) {
        if (visible.has(site)) continue;
        let template = templates.get(site.kind);
        if (!template) {
          template = buildRoadsideLandmark(site.kind);
          templates.set(site.kind, template);
        }
        const mesh = template.clone();
        mesh.position.set(site.x, site.y, site.z);
        mesh.rotation.y = site.yaw;
        mesh.matrixAutoUpdate = false;
        mesh.updateMatrix();
        root.add(mesh);
        visible.set(site, mesh);
      }
    },
    stats() {
      return { sites: sites.length, templates: templates.size,
        visible: Array.from(visible.keys(), ({ kind, x, z }) => ({ kind, x, z })),
        drawCalls: Array.from(visible.values()).reduce((sum, mesh) => sum + mesh.children.length, 0) };
    },
  };
}
