import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { installStyle, applyScale } from "../../reference/majo-world/ui/style.js";
import "../map-hud.js";
import { CIRCUMFERENCE, CONTINENT_SCALE, RADIUS, places, toSphere, tileAddress } from "./coordinates.js";
import { continentalHeight } from "./continent.js";
import { PlanetTerrain } from "./terrain.js";
import { chartLocation, destinations } from "./ground-chart.js";
import { roads } from "./roads.js";

const el = (id) => document.getElementById(id);
const root = el("atlas"), canvas = el("planet");
const params = new URLSearchParams(location.search);
const embedded = window.parent !== window && params.get("embedded") === "1";
const travelStatus = el("travel-status");
const entry = travelControl("enter-region");
const harborEntry = travelControl("enter-harbor", "dongyang-harbor");
const fallsEntry = travelControl("enter-falls", "haotian-falls");
const travelControls = [entry, harborEntry, fallsEntry];
let traveling = false;

function travelControl(id, destination = "") {
  const link = el(id);
  if (!embedded) return link;
  const button = document.createElement("button");
  button.id = id;
  button.type = "button";
  button.hidden = true;
  button.textContent = link.textContent;
  button.dataset.destination = destination;
  link.replaceWith(button);
  return button;
}

function setTravelStatus(pending, message) {
  traveling = pending;
  for (const button of travelControls) button.disabled = pending;
  travelStatus.textContent = message;
}

if (embedded) {
  root.classList.add("atlas-embedded");
  for (const button of travelControls) {
    button.addEventListener("click", () => {
      const destination = button.dataset.destination;
      if (traveling || !destinations.has(destination)) return;
      setTravelStatus(true, "正在传送…");
      window.parent.postMessage({ type: "atlas-travel", destination }, location.origin);
    });
  }
  addEventListener("message", ({ data, origin, source }) => {
    if (source === window.parent && origin === location.origin && data?.type === "atlas-travel-failed") {
      setTravelStatus(false, data.message || "暂时无法传送，请重试。");
    }
  });
}
const camera = new T.PerspectiveCamera(43, 1, 0.0003, 12);
const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
const scene = new T.Scene();
scene.background = new T.Color("#182940");
const terrain = new PlanetTerrain(scene);
const sea = new T.Mesh(new T.SphereGeometry(1, 192, 96), new T.MeshPhongMaterial({
  color: "#488993", shininess: 30, specular: "#77aeb4",
}));
scene.add(sea);
const routes = new Float32Array(roads.reduce((count, { points }) => count + (points.length - 1) * 6, 0));
let routeVertex = 0;
function appendRoutePoint([x, z, y]) {
  const { east, north } = chartLocation(x, z);
  const radius = 1 + (y / 10 + 110) / RADIUS;
  for (const axis of toSphere(east, north)) routes[routeVertex++] = axis * radius;
}
for (const { points } of roads) for (let i = 1; i < points.length; i++) {
  appendRoutePoint(points[i - 1]);
  appendRoutePoint(points[i]);
}
const routeGeometry = new T.BufferGeometry();
routeGeometry.setAttribute("position", new T.BufferAttribute(routes, 3));
const roadLines = new T.LineSegments(routeGeometry, new T.LineBasicMaterial({
  color: "#ffe8aa", transparent: true, opacity: 0.7,
}));
scene.add(roadLines);
const haze = new T.Mesh(sea.geometry, new T.ShaderMaterial({
  transparent: true, depthWrite: false, side: T.BackSide,
  vertexShader: `
    varying vec3 direction;
    varying vec3 view;
    void main() {
      direction = normalize(position);
      view = cameraPosition - position;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    varying vec3 direction;
    varying vec3 view;
    void main() {
      float edge = pow(1.0 - abs(dot(normalize(direction), normalize(view))), 8.0);
      gl_FragColor = vec4(0.45, 0.74, 0.83, edge * 0.55);
    }
  `,
}));
haze.scale.setScalar(1.014);
scene.add(haze);
const sun = new T.DirectionalLight("#fff5d7", 2);
sun.position.set(2, 3, 1);
scene.add(sun, new T.HemisphereLight("#c7dff2", "#354b63", 1.2));

const controls = new OrbitControls(camera, canvas);
controls.enablePan = false;
controls.enableDamping = true;
controls.minDistance = 1.013;
controls.maxDistance = 7;
controls.rotateSpeed = 0.39;
controls.zoomSpeed = 0.63;

const markers = places.map((place) => {
  const unit = new T.Vector3(...toSphere(place.east, place.north));
  const altitude = Math.max(0, continentalHeight(place.east, place.north));
  const node = document.createElement("button");
  node.className = "atlas-marker";
  node.type = "button";
  node.textContent = place.name;
  node.addEventListener("click", () => select(place.id));
  el("city-markers").append(node);
  return { ...place, node, unit, point: unit.clone().multiplyScalar(1 + (altitude + 85) / RADIUS) };
});

let selected = "continent", width = 0, height = 0, motion = null;
let ready = false, playing = true, frameId = 0;
const projected = new T.Vector3(), viewFrom = new T.Vector3(), viewTo = new T.Vector3();
const rotation = new T.Quaternion(), currentRotation = new T.Quaternion();
const center = new T.Vector3(1, 0, 0);

function overviewZoom(distance) {
  const radius = 1.014;
  const angularSlope = radius / Math.sqrt(distance * distance - radius * radius);
  return 0.79 * Math.min(1, camera.aspect) * Math.tan(T.MathUtils.degToRad(camera.fov * 0.5)) / angularSlope;
}

function select(id, animate = true) {
  const marker = markers.find((place) => place.id === id);
  if (!marker && id !== "continent" && id !== "globe") throw new RangeError("Unknown planet location");
  selected = id;
  for (const place of markers) place.node.toggleAttribute("aria-current", place.id === id);
  el("city-name").textContent = marker?.name ?? (id === "globe" ? "斗罗星" : "斗罗大陆");
  el("city-area").textContent = marker?.detail ?? (id === "globe" ? "周长 1,048.576 千米" : "天魂、斗灵、星罗、日月");
  const destination = destinations.get(id);
  if (embedded) {
    entry.dataset.destination = destination?.id ?? "";
    if (!traveling) travelStatus.textContent = "";
  } else {
    entry.href = destination ? `./?region=${id}` : "./";
  }
  entry.textContent = destination ? `前往${destination.name}` : "继续旅程";
  entry.hidden = embedded && !destination;
  harborEntry.hidden = id !== "dongyang";
  fallsEntry.hidden = id !== "haotian";
  viewTo.copy(marker?.unit ?? center);
  const distance = id === "globe" ? 3.35 : marker ? 1.062 : 6.7;
  const zoom = marker ? 1 : overviewZoom(distance);
  if (animate) {
    viewFrom.copy(camera.position).normalize();
    rotation.setFromUnitVectors(viewFrom, viewTo);
    motion = { start: performance.now(), from: camera.position.length(), distance, fromZoom: camera.zoom, zoom };
  } else {
    motion = null;
    camera.position.copy(viewTo).multiplyScalar(distance);
    camera.zoom = zoom;
    camera.updateProjectionMatrix();
    controls.update();
  }
  requestDraw();
}

function resize() {
  width = canvas.clientWidth;
  height = canvas.clientHeight;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.setSize(width, height, false);
  camera.aspect = width / Math.max(1, height);
  if (!motion && (selected === "globe" || selected === "continent") && camera.position.length() >= 1.5)
    camera.zoom = overviewZoom(camera.position.length());
  camera.updateProjectionMatrix();
  applyScale(root);
  if (playing) requestDraw();
  else draw(performance.now());
}

function draw(now) {
  if (motion) {
    const t = T.MathUtils.smoothstep(now - motion.start, 0, 500);
    currentRotation.identity().slerp(rotation, t);
    camera.position.copy(viewFrom).applyQuaternion(currentRotation).multiplyScalar(T.MathUtils.lerp(motion.from, motion.distance, t));
    camera.zoom = T.MathUtils.lerp(motion.fromZoom, motion.zoom, t);
    camera.updateProjectionMatrix();
    if (t >= 1) motion = null;
  }
  controls.update();
  const near = Math.max(0.002, (camera.position.length() - 1.012) * 0.26);
  if (Math.abs(camera.near - near) > 0.00001) {
    camera.near = near;
    camera.updateProjectionMatrix();
  }
  haze.visible = camera.position.length() > 1.4;
  roadLines.visible = selected !== "globe";
  camera.updateMatrixWorld();
  terrain.update(camera, height);
  const placed = [];
  for (const { id, node, point, unit, name } of markers) {
    projected.copy(point).project(camera);
    const x = (projected.x + 1) * width * 0.5;
    const y = (1 - projected.y) * height * 0.5;
    const end = x + name.length * 15 + 10;
    const overlaps = placed.some(([left, right, row]) => x - 8 < right && end > left && Math.abs(y - row) < 24);
    node.hidden = selected === "globe" || unit.dot(camera.position) < 1 ||
      x < 15 || end > width - 12 || y < 54 || y > height - 60 || (id !== selected && overlaps);
    if (!node.hidden) {
      placed.push([x - 8, end, y]);
      node.style.transform = `translate3d(${Math.round(x - 7)}px,${Math.round(y - 18)}px,0)`;
    }
  }
  renderer.render(scene, camera);
  ready = true;
}

function requestDraw() {
  if (!playing || frameId) return;
  frameId = requestAnimationFrame((now) => {
    frameId = 0;
    if (!playing) return;
    draw(now);
    if (motion || terrain.pending) requestDraw();
  });
}

controls.addEventListener("start", () => { motion = null; });
controls.addEventListener("change", requestDraw);
el("globe").onclick = () => select("globe");
el("continent").onclick = () => select("continent");
addEventListener("resize", resize);
installStyle(root);
resize();
const initialPlace = params.get("place");
select(places.some(({ id }) => id === initialPlace) ? initialPlace : "continent", false);
void import("../../ui-fonts.css");

function snapshot() {
  return { ready, selected, radius: RADIUS, circumference: CIRCUMFERENCE, continentScale: CONTINENT_SCALE,
    camera: camera.position.toArray(), tiles: terrain.stats(), roads: roads.length };
}

window.planetLab = {
  list: () => places.map(({ id, name, east, north }) => ({ id, name, east, north })),
  select: (id) => select(id, false),
  sample(east, north) {
    if (!Number.isFinite(east) || !Number.isFinite(north) || Math.hypot(east, north) > CIRCUMFERENCE / (2 * CONTINENT_SCALE))
      throw new RangeError("Map coordinates are outside the antipode");
    const point = toSphere(east, north);
    return { point, tile: tileAddress(point), height: continentalHeight(east, north) };
  },
  setPlaying: (value) => {
    playing = Boolean(value);
    requestDraw();
  },
  step(frames = 1) {
    for (let frame = 0; frame < Math.min(90, Math.max(1, frames | 0)); frame++) draw(performance.now());
    return snapshot();
  },
  snapshot,
  capture() { draw(performance.now()); return canvas.toDataURL(); },
};

requestDraw();
