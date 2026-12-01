import * as T from "three";
import { Line2 } from "three/addons/lines/Line2.js";
import { LineGeometry } from "three/addons/lines/LineGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import { RIVERS } from "../../reference/majo-world/data/world.js";
import { baseHeightAt } from "../../reference/majo-world/world/ground.js";
import { floodedTrialHeight, trialViewHeight } from "../../reference/majo-world/world/trial-lake.js";
import { CONTINENT_QUERY_ANGLE, MAP_ORIGIN_EAST, MAP_ORIGIN_NORTH, RADIUS, TILE_LEVEL,
  chartEast, chartNorth, chartPosition, surfacePoint, toContinent, toSphere } from "./coordinates.js";
import { snowLine } from "./biome.js";

const N = 16;
const ROW = N + 1;
const INNER = ROW * ROW;
const MARGIN = 4 * N;
const DETAIL_LEVEL = 11;
const MAX_CACHE = 420;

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
const blue = new T.Color("#5aa7b1");
const beach = new T.Color("#d6c5a2");
const meadow = new T.Color("#a6ba78");
const woodland = new T.Color("#608457");
const stone = new T.Color("#a5a292");
const snow = new T.Color("#e3ebee");
const paint = new T.Color();
const direction = [0, 0, 0];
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

function makeMesh(tile, material) {
  const { face, level, x, y } = tile;
  const margin = Math.max(1, 2 ** (level - 9));
  const sampleRow = ROW + 2 * margin;
  const positions = new Float32Array((INNER + MARGIN) * 3);
  const colors = new Float32Array(positions.length);
  const heights = new Float32Array(INNER + MARGIN);
  const samples = new Float32Array(sampleRow * sampleRow);
  const lowland = new Float32Array(INNER);
  const frost = new Float32Array(INNER);
  const count = 2 ** level;
  const skirt = 0.07 / count + 0.00012;
  for (let j = -margin; j <= N + margin; j++) for (let i = -margin; i <= N + margin; i++) {
    surfacePoint(direction, face, (x + i / N) / count, (y + j / N) / count);
    let metres = -210;
    const interior = i >= 0 && i <= N && j >= 0 && j <= N;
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
      }
    }
    samples[(j + margin) * sampleRow + i + margin] = metres;
    if (!interior) continue;
    const radius = 1 + metres / RADIUS;
    heights[vertex] = metres;
    for (let k = 0; k < 3; k++) positions[vertex * 3 + k] = direction[k] * radius;
  }
  // Keep the light sampling distance stable when the mesh refines, so ridges stay clear.
  const diagonal = margin * Math.SQRT2 * Math.PI * RADIUS / (N * count);
  const lightOffset = margin * (sampleRow - 1);
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
    const vertex = j * ROW + i;
    const at = (j + margin) * sampleRow + i + margin;
    const rise = samples[at + lightOffset] - samples[at - lightOffset];
    const slope = rise / diagonal;
    const shade = T.MathUtils.clamp(1 - slope * 1.4, 0.46, 1.24);
    const metres = heights[vertex], local = lowland[vertex];
    paint.copy(blue).lerp(beach, blend(metres, -30, 12))
      .lerp(meadow, blend(metres, 8, lerp(190, 37, local)))
      .lerp(woodland, blend(metres, lerp(175, 31, local), lerp(520, 102, local)))
      .lerp(stone, blend(metres, lerp(525, 82, local), lerp(1110, 256, local)))
      .lerp(snow, frost[vertex] * (1 - 0.3 * blend(Math.abs(slope), 0.19, 0.62)))
      .multiplyScalar(shade)
      .toArray(colors, vertex * 3);
  }
  for (let i = 0; i < MARGIN; i++) {
    const from = outline[i] * 3, to = (INNER + i) * 3;
    const ratio = 1 - skirt;
    heights[INNER + i] = heights[outline[i]] - skirt * RADIUS;
    for (let k = 0; k < 3; k++) {
      positions[to + k] = positions[from + k] * ratio;
      colors[to + k] = colors[from + k];
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setIndex(index);
  geometry.setAttribute("position", new T.BufferAttribute(positions, 3));
  geometry.setAttribute("color", new T.BufferAttribute(colors, 3));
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
    this.material = new T.MeshBasicMaterial({ vertexColors: true });
    this.contourDetail = { value: new T.Vector2() };
    this.material.onBeforeCompile = (shader) => {
      shader.uniforms.atlasContourDetail = this.contourDetail;
      shader.vertexShader = "attribute float landHeight; varying float vLandHeight;\n" +
        shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvLandHeight = landHeight;");
      shader.fragmentShader = `
        varying float vLandHeight;
        uniform vec2 atlasContourDetail;
        float atlasContour(float interval) {
          float elevation = vLandHeight / interval;
          float gradient = fwidth(elevation);
          float distanceToLine = abs(fract(elevation + 0.5) - 0.5);
          float line = 1.0 - smoothstep(0.22, 1.05, distanceToLine / max(0.0001, gradient));
          return line * smoothstep(0.0004, 0.002, gradient) * (1.0 - smoothstep(0.2, 0.45, gradient));
        }
      ` + shader.fragmentShader
        .replace("#include <clipping_planes_fragment>", "#include <clipping_planes_fragment>\nif (vLandHeight < 0.0) discard;")
        .replace("#include <color_fragment>", `
          #include <color_fragment>
          if (atlasContourDetail.x > 0.0) {
            float land = smoothstep(0.0, 11.0, vLandHeight);
            float lines = max(0.3 * atlasContour(100.0), 0.21 * atlasContourDetail.y * atlasContour(25.0));
            diffuseColor.rgb *= 1.0 - lines * atlasContourDetail.x * land;
          }
        `);
    };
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
    this.scene.add(tile.mesh);
    this.cache.add(tile);
  }

  update(camera, pixelsHigh) {
    this.frame++;
    this.maxLevel = 0;
    this.candidates.length = 0;
    this.position = camera.position;
    this.eye = this.position.length();
    this.pixels = pixelsHigh * camera.zoom / (2 * Math.tan(T.MathUtils.degToRad(camera.fov * 0.5)));
    const viewMetres = Math.max(0, this.eye - 1) * RADIUS * pixelsHigh / this.pixels;
    this.closeDetail = viewMetres < 2950;
    this.contourDetail.value.set(1 - blend(viewMetres, 3200, 13_000), 1 - blend(viewMetres, 2400, 6500));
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
    const padding = extent + 0.015;
    if (unit.dot(this.position) + padding * this.eye < 0.985) return;
    const regional = this.closeDetail && level >= 7;
    if (regional) {
      const geometry = tile.mesh.geometry;
      if (!geometry.boundingSphere) geometry.computeBoundingSphere();
      this.bounds.copy(geometry.boundingSphere);
      // Keep room for peaks and shoreline bends in the next level.
      this.bounds.radius += 0.00065;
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
    const threshold = regional ? (tile.split ? 62 : 88) : (tile.split ? 160 : 225);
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
