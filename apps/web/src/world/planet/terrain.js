import * as T from "three";
import { CONTINENT_QUERY_ANGLE, CONTINENT_SCALE, RADIUS, TILE_LEVEL, surfacePoint, toContinent } from "./coordinates.js";
import { continentalHeight } from "./continent.js";
import { snowLine } from "./biome.js";

const N = 16;
const ROW = N + 1;
const INNER = ROW * ROW;
const MARGIN = 4 * N;
const MAX_CACHE = 300;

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
const blue = new T.Color("#529ca2");
const beach = new T.Color("#c8c398");
const meadow = new T.Color("#94a854");
const woodland = new T.Color("#426c40");
const stone = new T.Color("#90948c");
const snow = new T.Color("#e8ecdc");
const paint = new T.Color();
const direction = [0, 0, 0];
const CONTINENT_QUERY_DOT = Math.cos(CONTINENT_QUERY_ANGLE);
const blend = T.MathUtils.smoothstep;

function makeMesh(tile, material) {
  const positions = new Float32Array((INNER + MARGIN) * 3);
  const colors = new Float32Array(positions.length);
  const heights = new Float32Array(INNER + MARGIN);
  const { face, level, x, y } = tile;
  const count = 2 ** level;
  const skirt = 0.07 / count + 0.00012;
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
    surfacePoint(direction, face, (x + i / N) / count, (y + j / N) / count);
    let metres = -210;
    let shade = 1;
    let frost = 0;
    if (direction[0] >= CONTINENT_QUERY_DOT) {
      const [east, north] = toContinent(...direction);
      metres = continentalHeight(east, north);
      const line = snowLine(north);
      frost = blend(metres, line - 40, line + 220);
      if (metres > -60) {
        const sample = 220 / CONTINENT_SCALE;
        const rise = continentalHeight(east - sample, north + sample) - continentalHeight(east + sample, north - sample);
        shade = T.MathUtils.clamp(1 - rise / 590, 0.57, 1.18);
      }
    }
    paint.copy(blue).lerp(beach, blend(metres, -90, 25))
      .lerp(meadow, blend(metres, 20, 210))
      .lerp(woodland, blend(metres, 200, 550))
      .lerp(stone, blend(metres, 550, 1050))
      .lerp(snow, frost)
      .multiplyScalar(shade);
    const p = (j * ROW + i) * 3;
    const radius = 1 + metres / RADIUS;
    heights[j * ROW + i] = metres;
    for (let k = 0; k < 3; k++) positions[p + k] = direction[k] * radius;
    paint.toArray(colors, p);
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
  const padding = 1.2 / n + 0.015;
  return { face, level, x, y, unit: new T.Vector3(...unit), padding,
    mesh: null, children: null, last: 0, split: false };
}

export class PlanetTerrain {
  constructor(scene) {
    this.scene = scene;
    this.material = new T.MeshBasicMaterial({ vertexColors: true });
    this.material.onBeforeCompile = (shader) => {
      shader.vertexShader = "attribute float landHeight; varying float vLandHeight;\n" +
        shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvLandHeight = landHeight;");
      shader.fragmentShader = "varying float vLandHeight;\n" +
        shader.fragmentShader.replace("#include <clipping_planes_fragment>", "#include <clipping_planes_fragment>\nif (vLandHeight < 0.0) discard;");
    };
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
    this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.matrix);
    this.next.clear();
    for (const tile of this.roots) this.visit(tile);
    this.candidates.sort((a, b) => a.level - b.level || b.priority - a.priority);
    for (let i = 0; i < Math.min(6, this.candidates.length); i++)
      for (const child of this.candidates[i].children) this.build(child);
    for (const tile of this.active) if (!this.next.has(tile)) tile.mesh.visible = false;
    for (const tile of this.next) tile.mesh.visible = true;
    const previous = this.active;
    this.active = this.next;
    this.next = previous;
    if (this.cache.size > MAX_CACHE) this.trim();
  }

  visit(tile) {
    const { unit, padding, level } = tile;
    if (unit.dot(this.position) + padding * this.eye < 0.985) return;
    this.bounds.set(unit, padding);
    if (!this.frustum.intersectsSphere(this.bounds)) return;
    tile.last = this.frame;
    const distance = Math.max(0.001, unit.distanceTo(this.position) - padding * 0.45);
    const size = this.pixels * padding * 1.6 / distance;
    tile.split = level < TILE_LEVEL && size > (tile.split ? 160 : 225);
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
