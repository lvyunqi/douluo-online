import { readFile, writeFile } from "node:fs/promises";
import { destinations, GATE_ROAD_JOIN, outerGround, ORIGIN_Z } from "../src/world/planet/ground-chart.js";

const links = [
  ["shrek", "forest"], ["forest", "xingluo"], ["xingluo", "white-tiger"],
  ["forest", "lingdou"], ["lingdou", "dragon"], ["dragon", "tiandou"],
  ["tiandou", "haotian"], ["tiandou", "dongyang"], ["dongyang", "oak"],
  ["oak", "mingdu"], ["dragon", "far-north"],
];
const STEP = 128;
const PADDING = 25_600;
const destinationsOnChart = [...destinations.values()];
const eastings = destinationsOnChart.map(({ x }) => x);
const southings = destinationsOnChart.map(({ z }) => z);
const MIN_X = Math.floor((Math.min(...eastings) - PADDING) / STEP) * STEP;
const MAX_X = Math.ceil((Math.max(...eastings) + PADDING) / STEP) * STEP;
const MIN_Z = Math.floor((Math.min(...southings) - PADDING) / STEP) * STEP;
const MAX_Z = Math.ceil((Math.max(...southings) + PADDING) / STEP) * STEP;
const COLS = (MAX_X - MIN_X) / STEP + 1;
const ROWS = (MAX_Z - MIN_Z) / STEP + 1;
const heights = new Float32Array(COLS * ROWS).fill(NaN);
const neighbours = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1]];
const xAt = (index) => MIN_X + (index % COLS) * STEP;
const zAt = (index) => MIN_Z + Math.floor(index / COLS) * STEP;
const indexAt = ([x, z]) => Math.round((x - MIN_X) / STEP) + COLS * Math.round((z - MIN_Z) / STEP);
function height(index) {
  if (Number.isNaN(heights[index])) heights[index] = outerGround(xAt(index), zAt(index));
  return heights[index];
}

class Queue {
  items = [];
  push(index, rank) {
    const heap = this.items;
    let child = heap.length;
    while (child > 0) {
      const parent = (child - 1) >> 1;
      if (heap[parent][1] <= rank) break;
      heap[child] = heap[parent];
      child = parent;
    }
    heap[child] = [index, rank];
  }
  pop() {
    const heap = this.items;
    const first = heap[0], last = heap.pop();
    if (!first || !heap.length) return first;
    let parent = 0;
    for (let child = 1; child < heap.length; child = parent * 2 + 1) {
      if (child + 1 < heap.length && heap[child + 1][1] < heap[child][1]) child++;
      if (last[1] <= heap[child][1]) break;
      heap[parent] = heap[child];
      parent = child;
    }
    heap[parent] = last;
    return first;
  }
}

function gridPath(start, end) {
  const origin = indexAt(start), goal = indexAt(end);
  const gx = xAt(goal), gz = zAt(goal);
  const remaining = (index) => Math.hypot(xAt(index) - gx, zAt(index) - gz);
  const open = new Queue();
  const cost = new Float64Array(heights.length).fill(Infinity);
  const parent = new Int32Array(heights.length).fill(-1);
  cost[origin] = 0;
  open.push(origin, remaining(origin));
  for (let item; (item = open.pop());) {
    const [index, rank] = item;
    if (rank > cost[index] + remaining(index)) continue;
    if (index === goal) {
      const path = [];
      for (let at = goal; at !== -1; at = parent[at]) path.push([xAt(at), zAt(at)]);
      return [start, ...path.reverse(), end];
    }
    const col = index % COLS, row = Math.floor(index / COLS);
    const from = height(index);
    for (const [dx, dz] of neighbours) {
      if (col + dx < 0 || col + dx >= COLS || row + dz < 0 || row + dz >= ROWS) continue;
      const next = index + dx + dz * COLS;
      const to = height(next);
      if (to < 8) continue;
      const length = dx && dz ? STEP * Math.SQRT2 : STEP;
      const grade = Math.abs(from - to) / length;
      if (grade > 0.36) continue;
      const edge = length * (1 + 18 * grade * grade + Math.max(0, (48 - to) / 48) * 2);
      const score = cost[index] + edge;
      if (score >= cost[next]) continue;
      const midpoint = outerGround(xAt(index) + dx * STEP / 2, zAt(index) + dz * STEP / 2);
      if (midpoint < 8 || Math.abs(midpoint - (from + to) / 2) > 14) continue;
      parent[next] = index;
      cost[next] = score;
      open.push(next, score + remaining(next));
    }
  }
  throw new Error(`No dry road between ${start} and ${end}`);
}

function withGrades(path) {
  path = path.map(([x, z]) => [x, z, outerGround(x, z)]);
  const points = [path[0]];
  for (let i = 1; i < path.length - 1; i++) {
    const [x, z, y] = path[i], [beforeX, beforeZ, beforeY] = path[i - 1], [afterX, afterZ, afterY] = path[i + 1];
    if ((x - beforeX) * (afterZ - z) === (z - beforeZ) * (afterX - x)) {
      points.push(path[i]);
      continue;
    }
    const before = [x + (beforeX - x) * 0.21, z + (beforeZ - z) * 0.21, y + (beforeY - y) * 0.21];
    const after = [x + (afterX - x) * 0.21, z + (afterZ - z) * 0.21, y + (afterY - y) * 0.21];
    const mid = outerGround((before[0] + after[0]) / 2, (before[1] + after[1]) / 2);
    const grade = Math.abs(before[2] - after[2]) / Math.hypot(before[0] - after[0], before[1] - after[1]);
    if (mid >= 8 && grade < 0.36 && Math.abs(mid - (before[2] + after[2]) / 2) <= 12)
      points.push(before, after);
    else points.push(path[i]);
  }
  points.push(path.at(-1));
  return points.map(([x, z, y]) => [Math.round(x), Math.round(z), Math.round(y * 10)])
    .filter(([x, z], i, points) => i === 0 || x !== points[i - 1][0] || z !== points[i - 1][1]);
}

function entry(id) {
  if (id === "shrek") return [GATE_ROAD_JOIN, ORIGIN_Z];
  const { x, z } = destinations.get(id);
  return [x, z];
}

const roads = links.map(([from, to]) => {
  const points = withGrades(gridPath(entry(from), entry(to)));
  let length = 0;
  for (let i = 1; i < points.length; i++) {
    const [x, z, y] = points[i], [ax, az, ay] = points[i - 1];
    const dx = x - ax, dz = z - az;
    const distance = Math.hypot(dx, dz);
    const unsafe = () => new Error(`Unsafe road between ${from} and ${to} at ${ax}, ${az} -> ${x}, ${z}`);
    if (Math.abs(y - ay) > distance * 4.2) throw unsafe();
    length += distance;
    const samples = Math.ceil(distance / 16);
    for (let step = 0; step <= samples; step++) {
      const t = step / samples;
      const natural = outerGround(ax + dx * t, az + dz * t);
      if (natural < 4 || Math.abs(natural - (ay + (y - ay) * t) / 10) > 21) throw unsafe();
    }
  }
  return { from, to, metres: Math.round(length), points };
});
const target = new URL("../src/world/planet/roads.json", import.meta.url);
const encoded = JSON.stringify(roads) + "\n";
if (process.argv.includes("--check")) {
  if (await readFile(target, "utf8") !== encoded) throw new Error("Stale continent roads");
} else {
  await writeFile(target, encoded);
}
console.log(`${roads.length} roads, ${roads.reduce((sum, road) => sum + road.metres, 0)} metres, ${encoded.length} bytes`);
