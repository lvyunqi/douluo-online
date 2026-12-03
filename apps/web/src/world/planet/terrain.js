import * as T from "three";
import { Line2 } from "three/addons/lines/Line2.js";
import { LineGeometry } from "three/addons/lines/LineGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import { RIVERS } from "../../reference/majo-world/data/world.js";
import { baseHeightAt } from "../../reference/majo-world/world/ground.js";
import { floodedTrialHeight, trialViewHeight } from "../../reference/majo-world/world/trial-lake.js";
import { CONTINENT_QUERY_ANGLE, MAP_ORIGIN_EAST, MAP_ORIGIN_NORTH, RADIUS, TILE_LEVEL,
  chartEast, chartNorth, chartPosition, surfacePoint, toContinent, toSphere } from "./coordinates.js";
import { desertWeight, forestWeight, snowLine } from "./biome.js";
import { createAtlasSurfaceMaterial } from "./surface-material.js";

const N = 16;
const ROW = N + 1;
const INNER = ROW * ROW;
const MARGIN = 4 * N;
const DETAIL_LEVEL = 11;
const MAX_CACHE = 420;
export const RELIEF_BOUND = 0.064;

const outline = [];
const tris = [];
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
  const a = j * ROW + i, b = a + 1, c = a + ROW, d = c + 1;
  tris.push(a, b, c, b, d, c);
}
for (let i = 0; i < N; i++) {
  outline[i] = i;
  outline[N + i] = i * ROW + N;
  outline[2 * N + i] = N * ROW + N - i;
  outline[3 * N + i] = (N - i) * ROW;
}
for (let i = 0; i < MARGIN; i++) {
  const next = (i + 1) % MARGIN;
  tris.push(outline[i], INNER + i, outline[next], outline[next], INNER + i, INNER + next);
}
const index = new T.BufferAttribute(Uint16Array.from(tris), 1);
const emptyIndex = new T.BufferAttribute(new Uint16Array(0), 1);
const shore = new T.Color("#d9c392");
const meadow = new T.Color("#a8b36f");
const woodland = new T.Color("#627d48");
const denseWood = new T.Color("#365a3a");
const aridSand = new T.Color("#d7af72");
const aridRock = new T.Color("#aa7656");
const stone = new T.Color("#a49a85");
const snow = new T.Color("#e7eff2");
const paint = new T.Color();
const direction = [0, 0, 0];
const tangent = new T.Vector3(), bitangent = new T.Vector3();
const CONTINENT_QUERY_DOT = Math.cos(CONTINENT_QUERY_ANGLE);
const riverHemisphere = new T.Vector3(...toSphere(MAP_ORIGIN_EAST, MAP_ORIGIN_NORTH));
const blend = T.MathUtils.smoothstep;
const lerp = T.MathUtils.lerp;

function atlasGround(x, z) {
  const dry = baseHeightAt(x, z);
  // The globe uses the game's default flooded landscape.
  return trialViewHeight(x, z, floodedTrialHeight(x, z, dry), true);
}

export function sampleAtlasHeight(east, north) {
  return atlasGround(...chartPosition(east, north));
}

// The atlas exaggerates elevation for readability. Geography and travel use the original metres.
export function atlasRadius(metres) {
  const elevation = metres * (2.3 + 2.5 * blend(metres, 35, 650));
  return 1 + Math.min(RELIEF_BOUND, elevation / RADIUS);
}

function makeMesh(tile, material) {
  const { face, level, x, y } = tile;
  const margin = Math.max(1, 2 ** (level - 9));
  const sampleRow = ROW + 2 * margin;
  const positions = new Float32Array((INNER + MARGIN) * 3);
  const heights = new Float32Array(INNER + MARGIN);
  const samples = new Float32Array(sampleRow * sampleRow * 3);
  const lowland = new Float32Array(INNER);
  const frost = new Float32Array(INNER);
  const forest = new Float32Array(INNER), desert = new Float32Array(INNER);
  const count = 2 ** level;
  const skirt = 0.18 / count + 0.0002;
  let hasLand = false, hasWater = false;
  for (let j = -margin; j <= N + margin; j++) for (let i = -margin; i <= N + margin; i++) {
    const onColumn = i >= 0 && i <= N, onRow = j >= 0 && j <= N;
    if (!onColumn && !onRow) continue;
    surfacePoint(direction, face, (x + i / N) / count, (y + j / N) / count);
    let metres = -210;
    const interior = onColumn && onRow;
    const vertex = j * ROW + i;
    if (direction[0] >= CONTINENT_QUERY_DOT) {
      const [east, north] = toContinent(...direction);
      const [worldX, worldZ] = chartPosition(east, north);
      metres = atlasGround(worldX, worldZ);
      if (interior) {
        const line = snowLine(north);
        const snowSpan = lerp(55, 125, blend(line, 380, 1050));
        frost[vertex] = blend(metres, line - 55, line + snowSpan);
        lowland[vertex] = 1 - blend(Math.max(Math.abs(worldX), Math.abs(worldZ)), 1700, 3500);
        forest[vertex] = forestWeight(worldX, worldZ) * blend(metres, 8, 80);
        desert[vertex] = desertWeight(worldX, worldZ) * blend(metres, 5, 35);
      }
    }
    const radius = atlasRadius(metres);
    const at = ((j + margin) * sampleRow + i + margin) * 3;
    for (let k = 0; k < 3; k++) samples[at + k] = direction[k] * radius;
    if (!interior) continue;
    heights[vertex] = metres;
    hasLand ||= metres >= 0;
    hasWater ||= metres < 0;
    for (let k = 0; k < 3; k++) positions[vertex * 3 + k] = direction[k] * radius;
  }
  const geometry = new T.BufferGeometry();
  if (!hasLand) {
    // Retain the bounds for refinement, but let the ocean mesh draw the water.
    geometry.setAttribute("position", new T.BufferAttribute(positions.subarray(0, INNER * 3), 3));
    geometry.setIndex(emptyIndex);
    return new T.Mesh(geometry, material);
  }
  const colors = new Float32Array(positions.length);
  const normals = new Float32Array(positions.length);
  const horizontal = margin * 3, vertical = horizontal * sampleRow;
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
    const vertex = j * ROW + i;
    const at = ((j + margin) * sampleRow + i + margin) * 3;
    const p = vertex * 3;
    tangent.set(samples[at + horizontal] - samples[at - horizontal],
      samples[at + horizontal + 1] - samples[at - horizontal + 1],
      samples[at + horizontal + 2] - samples[at - horizontal + 2]);
    bitangent.set(samples[at + vertical] - samples[at - vertical],
      samples[at + vertical + 1] - samples[at - vertical + 1],
      samples[at + vertical + 2] - samples[at - vertical + 2]);
    tangent.cross(bitangent).normalize().toArray(normals, p);
    const incline = 1 - (positions[p] * tangent.x + positions[p + 1] * tangent.y +
      positions[p + 2] * tangent.z) / atlasRadius(heights[vertex]);
    const metres = heights[vertex], local = lowland[vertex];
    const rock = Math.max(blend(metres, lerp(610, 85, local), lerp(1080, 280, local)),
      0.78 * blend(incline, 0.1, 0.48) * blend(metres, 18, 125));
    paint.copy(shore).lerp(meadow, blend(metres, 3, lerp(135, 23, local)))
      .lerp(woodland, 0.86 * blend(metres, lerp(82, 19, local), lerp(415, 95, local)))
      .lerp(denseWood, forest[vertex] * (1 - rock * 0.72))
      .lerp(stone, rock)
      .lerp(aridSand, desert[vertex] * (1 - rock * 0.77))
      .lerp(aridRock, desert[vertex] * rock * 0.71)
      .lerp(snow, frost[vertex] * (1 - 0.47 * blend(incline, 0.15, 0.55)))
      .toArray(colors, p);
  }
  for (let i = 0; i < MARGIN; i++) {
    const from = outline[i] * 3, to = (INNER + i) * 3;
    const ratio = 1 - skirt;
    heights[INNER + i] = heights[outline[i]] - skirt * RADIUS;
    hasWater ||= heights[INNER + i] < 0;
    for (let k = 0; k < 3; k++) {
      positions[to + k] = positions[from + k] * ratio;
      colors[to + k] = colors[from + k];
      normals[to + k] = normals[from + k];
    }
  }
  if (hasWater) {
    // Discard in the shader only on triangles that cross the shoreline. At
    // multisampled skirt edges, uncovered samples can extrapolate past it.
    const visible = [];
    for (let i = 0; i < tris.length; i += 3) {
      const a = tris[i], b = tris[i + 1], c = tris[i + 2];
      if (heights[a] >= 0 || heights[b] >= 0 || heights[c] >= 0) visible.push(a, b, c);
    }
    geometry.setIndex(new T.BufferAttribute(Uint16Array.from(visible), 1));
  } else {
    geometry.setIndex(index);
  }
  geometry.setAttribute("position", new T.BufferAttribute(positions, 3));
  geometry.setAttribute("color", new T.BufferAttribute(colors, 3));
  geometry.setAttribute("normal", new T.BufferAttribute(normals, 3));
  geometry.setAttribute("landHeight", new T.BufferAttribute(heights, 1));
  return new T.Mesh(geometry, material);
}

function newTile(face, level = 0, x = 0, y = 0) {
  const n = 2 ** level;
  const unit = surfacePoint([0, 0, 0], face, (x + 0.5) / n, (y + 0.5) / n);
  const extent = 1.2 / n;
  return { face, level, x, y, unit: new T.Vector3(...unit), extent,
    mesh: null, children: null, last: 0, split: false };
}

function riverOverlay(material) {
  const layer = new T.Group();
  for (const { pts } of RIVERS) {
    const positions = pts.flatMap(([x, z]) => toSphere(chartEast(x), chartNorth(z)));
    layer.add(new Line2(new LineGeometry().setPositions(positions), material));
  }
  return layer;
}

export class PlanetTerrain {
  constructor(scene) {
    this.scene = scene;
    this.material = createAtlasSurfaceMaterial();
    // The authored channels can be narrower than a terrain triangle.
    this.riverMaterial = new LineMaterial({ color: "#32636c", linewidth: 2.4, transparent: true,
      depthTest: false, depthWrite: false });
    this.rivers = riverOverlay(this.riverMaterial);
    this.rivers.visible = false;
    this.scene.add(this.rivers);
    this.roots = Array.from({ length: 6 }, (_, face) => newTile(face));
    this.active = new Set();
    this.next = new Set();
    this.cache = new Set();
    this.candidates = [];
    this.frustum = new T.Frustum();
    this.matrix = new T.Matrix4();
    this.bounds = new T.Sphere();
    this.frame = 0;
    for (const tile of this.roots) this.build(tile);
  }

  build(tile) {
    if (tile.mesh) return;
    tile.mesh = makeMesh(tile, this.material);
    tile.last = this.frame;
    tile.mesh.visible = false;
    if (tile.mesh.geometry.index !== emptyIndex) this.scene.add(tile.mesh);
    this.cache.add(tile);
  }

  update(camera, pixelsHigh, orbitDistance) {
    this.frame++;
    this.maxLevel = 0;
    this.candidates.length = 0;
    this.position = camera.position;
    this.eye = this.position.length();
    this.pixels = pixelsHigh * camera.zoom / (2 * Math.tan(T.MathUtils.degToRad(camera.fov * 0.5)));
    const viewMetres = (orbitDistance - 1) * RADIUS * pixelsHigh / this.pixels;
    this.closeDetail = viewMetres < 10_000;
    this.riverMaterial.opacity = 1 - blend(viewMetres, 2400, 6200);
    this.rivers.visible = this.riverMaterial.opacity > 0 && riverHemisphere.dot(this.position) > 1;
    this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.matrix);
    this.next.clear();
    for (const tile of this.roots) this.visit(tile);
    this.candidates.sort((a, b) => a.level - b.level || b.priority - a.priority);
    const buildUntil = performance.now() + 5;
    for (let i = 0; i < Math.min(6, this.candidates.length); i++) {
      for (const child of this.candidates[i].children) this.build(child);
      if (performance.now() >= buildUntil) break;
    }
    for (const tile of this.active) if (!this.next.has(tile)) tile.mesh.visible = false;
    for (const tile of this.next) tile.mesh.visible = true;
    const previous = this.active;
    this.active = this.next;
    this.next = previous;
    if (this.cache.size > MAX_CACHE) this.trim();
  }

  visit(tile) {
    const { unit, extent, level } = tile;
    const containsLand = unit.x + extent >= CONTINENT_QUERY_DOT;
    const padding = extent + (containsLand ? RELIEF_BOUND : 0.015);
    const horizon = containsLand ? 1 / (1 + RELIEF_BOUND) : 0.985;
    if (unit.dot(this.position) + padding * this.eye < horizon) return;
    const regional = this.closeDetail && level >= 6;
    if (regional) {
      const geometry = tile.mesh.geometry;
      if (!geometry.boundingSphere) geometry.computeBoundingSphere();
      this.bounds.copy(geometry.boundingSphere);
      // Keep room for peaks and shoreline bends in the next level.
      this.bounds.radius += extent * 0.42;
    } else {
      this.bounds.set(unit, padding);
    }
    if (!this.frustum.intersectsSphere(this.bounds)) return;
    tile.last = this.frame;
    const distance = regional ? this.bounds.distanceToPoint(this.position)
      : unit.distanceTo(this.position) - extent * 0.45;
    const diameter = regional ? (Math.PI / 2) / 2 ** level : extent * 1.6;
    const size = this.pixels * diameter / Math.max(0.001, distance);
    const limit = regional ? DETAIL_LEVEL : TILE_LEVEL;
    const threshold = regional ? (tile.split ? 76 : 105)
      : containsLand && level < 5 ? (tile.split ? 72 : 106) : (tile.split ? 160 : 225);
    tile.split = level < limit && size > threshold;
    if (tile.split) {
      tile.children ??= [[0, 0], [1, 0], [0, 1], [1, 1]].map(([i, j]) =>
        newTile(tile.face, level + 1, 2 * tile.x + i, 2 * tile.y + j));
      if (tile.children.every((child) => child.mesh)) {
        for (const child of tile.children) {
          child.last = this.frame;
          this.visit(child);
        }
        return;
      }
      tile.priority = size;
      this.candidates.push(tile);
    }
    this.next.add(tile);
    this.maxLevel = Math.max(this.maxLevel, level);
  }

  trim() {
    for (const tile of this.cache) {
      if (!tile.level || this.frame - tile.last < 12) continue;
      this.scene.remove(tile.mesh);
      tile.mesh.geometry.dispose();
      tile.mesh = null;
      this.cache.delete(tile);
      if (this.cache.size <= MAX_CACHE) break;
    }
  }

  stats() { return { visible: this.active.size, resident: this.cache.size, level: this.maxLevel }; }

  get pending() { return this.candidates.length > 0; }
}
