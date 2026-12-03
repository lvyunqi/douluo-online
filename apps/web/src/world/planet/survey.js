import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import { LineSegments2 } from "three/addons/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";
import { mulberry32 } from "../../reference/majo-world/core/util.js";
import { CIRCUMFERENCE, CONTINENT_SCALE, RADIUS, chartEast, chartNorth, places, toContinent, toSphere, tileAddress } from "./coordinates.js";
import { PlanetTerrain, RELIEF_BOUND, atlasRadius, sampleAtlasHeight } from "./terrain.js";
import { createAtlasClouds } from "./clouds.js";
import { createExplorationJournal, explorationDestinations as destinations, explorationPlaces, isSettlement } from "./exploration-map.js";
import { roads } from "./roads.js";
import { biomePlaces } from "./biome-places.js";

const el = (id) => document.getElementById(id);
const root = el("atlas"), canvas = el("planet");
const stars = el("atlas-stars").getContext("2d");
const params = new URLSearchParams(location.search);
const embedded = window.parent !== window && params.get("embedded") === "1";
const player = embedded ? window.frameElement?.atlasPlayer : null;
const playerMarker = el("atlas-player");
const markerLayer = el("city-markers");
// Present mobile iframe frames through 2D so a rotated iframe does not clip the WebGL layer.
const presenter = embedded && (matchMedia("(pointer: coarse)").matches || navigator.maxTouchPoints > 0)
  ? canvas.getContext("2d") : null;
const renderCanvas = presenter ? document.createElement("canvas") : canvas;
const travelStatus = el("travel-status");
const settlementPicker = el("atlas-settlement");
const globeButton = el("globe"), continentButton = el("continent");
const entry = travelControl("enter-region");
const harborEntry = travelControl("enter-harbor", "dongyang-harbor");
const fallsEntry = travelControl("enter-falls", "haotian-falls");
const meadowEntry = travelControl("enter-meadow", "meadow");
const wolfEntry = travelControl("enter-wolf-trial", "shrek-wolf-trial");
const travelControls = [entry, harborEntry, fallsEntry, meadowEntry, wolfEntry];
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
  viewDirty = true;
  requestDraw();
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
const viewCamera = camera.clone();
const renderer = new T.WebGLRenderer({ canvas: renderCanvas, alpha: true, antialias: true, powerPreference: "high-performance" });
const scene = new T.Scene();
const terrain = new PlanetTerrain(scene);
const clouds = createAtlasClouds();
clouds.mesh.renderOrder = 3;
scene.add(clouds.mesh);
const sea = new T.Mesh(new T.SphereGeometry(1, 192, 96), new T.MeshPhongMaterial({
  color: "#33788e", shininess: 32, specular: "#578696",
}));
scene.add(sea);
const routes = new Float32Array(roads.reduce((count, { points }) => count + (points.length - 1) * 6, 0));
let routeVertex = 0;
function routePoint([x, z, y]) {
  const east = chartEast(x), north = chartNorth(z);
  const radius = atlasRadius(Math.max(y / 10, sampleAtlasHeight(east, north), 0)) + 72 / RADIUS;
  return toSphere(east, north).map((axis) => axis * radius);
}
for (const { points } of roads) {
  let previous = routePoint(points[0]);
  for (let i = 1; i < points.length; i++) {
    const current = routePoint(points[i]);
    routes.set(previous, routeVertex);
    routes.set(current, routeVertex + 3);
    routeVertex += 6;
    previous = current;
  }
}
const routeGeometry = new LineSegmentsGeometry().setPositions(routes);
const routeEdge = new LineSegments2(routeGeometry, new LineMaterial({
  color: "#23434a", linewidth: 2.7, opacity: 0.76, transparent: true, depthWrite: false, alphaToCoverage: true,
}));
const routeLine = new LineSegments2(routeGeometry, new LineMaterial({
  color: "#d8f2f4", linewidth: 1.45, opacity: 0.91, transparent: true, depthWrite: false, alphaToCoverage: true,
}));
routeEdge.renderOrder = 1;
routeLine.renderOrder = 2;
scene.add(routeEdge, routeLine);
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
      float cosine = abs(dot(normalize(direction), normalize(view)));
      float edge = smoothstep(0.0, 0.18, cosine) * pow(1.0 - cosine, 7.0);
      gl_FragColor = vec4(0.37, 0.65, 0.83, edge * 0.48);
    }
  `,
}));
haze.scale.setScalar(1.014);
scene.add(haze);
const sun = new T.DirectionalLight("#fff5d7", 2);
sun.position.set(2, 3, 1);
scene.add(sun, new T.HemisphereLight("#c7dff2", "#354b63", 1.2));

const controls = new OrbitControls(camera, root);
const dock = root.querySelector(".atlas-dock");
const pinnedPanels = root.querySelectorAll(".atlas-title, .atlas-actions, .atlas-place");
for (const type of ["pointerdown", "wheel"]) {
  dock.addEventListener(type, (event) => event.stopPropagation());
}
root.addEventListener("pointerdown", (event) => {
  // OrbitControls captures the first pointer on the map root. Keep city taps on their buttons.
  event.target.closest(".atlas-marker")?.setPointerCapture(event.pointerId);
});
controls.enablePan = false;
controls.enableDamping = true;
controls.minDistance = 1.013;
controls.maxDistance = 7;
controls.zoomSpeed = 1.05;

const journal = createExplorationJournal();
const visiblePlaces = [...places, ...biomePlaces, ...explorationPlaces.filter((place) => isSettlement(place) || journal.has(place.id))];
const regions = new Map();
for (const place of visiblePlaces) {
  if (!place.kind) continue;
  let group = regions.get(place.region);
  if (!group) {
    group = document.createElement("optgroup");
    group.label = place.region;
    regions.set(place.region, group);
    settlementPicker.append(group);
  }
  group.append(new Option(place.name, place.id));
}
settlementPicker.addEventListener("change", () => select(settlementPicker.value));
const markers = visiblePlaces.map((place) => {
  const unit = new T.Vector3(...toSphere(place.east, place.north));
  const altitude = Math.max(0, sampleAtlasHeight(place.east, place.north));
  const node = document.createElement("button");
  node.className = "atlas-marker";
  if (place.kind) node.dataset.kind = place.kind === "town" || place.kind === "biome" ? place.kind :
    isSettlement(place) ? "village" : "discovery";
  node.type = "button";
  node.textContent = place.name;
  node.addEventListener("click", () => select(place.id));
  markerLayer.append(node);
  return { ...place, node, unit, point: unit.clone().multiplyScalar(atlasRadius(altitude) + 38 / RADIUS) };
});

let selected = "continent", width = 0, height = 0, pixelRatio = 0, motion = null;
let ready = false, playing = true, frameId = 0, cloudTimer = 0, cloudSeconds = 0, cloudClock;
let viewDirty = true, viewZoom = 1;
const renderedPosition = new T.Vector3();
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
const projected = new T.Vector3(), viewFrom = new T.Vector3(), viewTo = new T.Vector3();
const rotation = new T.Quaternion(), currentRotation = new T.Quaternion();
const center = new T.Vector3(1, 0, 0);
const north = new T.Vector3(0, 1, 0);
const radial = new T.Vector3(), target = new T.Vector3(), tangentNorth = new T.Vector3();
const eyeUnit = new T.Vector3();
const playerProjection = new T.Vector3(), facingProjection = new T.Vector3();
const localPlayer = player ? globePlayer(player) : null;

function globePlayer({ x, z, yaw }) {
  const east = chartEast(x), north = chartNorth(z);
  const unit = new T.Vector3(...toSphere(east, north));
  const radius = atlasRadius(Math.max(0, sampleAtlasHeight(east, north))) + 58 / RADIUS;
  return {
    unit, point: unit.clone().multiplyScalar(radius),
    facing: new T.Vector3(...toSphere(east - 60 * Math.sin(yaw), north + 60 * Math.cos(yaw))).multiplyScalar(radius),
  };
}

function overviewZoom(distance) {
  const radius = 1 + RELIEF_BOUND;
  const angularSlope = radius / Math.sqrt(distance * distance - radius * radius);
  return 0.79 * Math.min(1, camera.aspect) * Math.tan(T.MathUtils.degToRad(camera.fov * 0.5)) / angularSlope;
}

function select(id, animate = true, initialCenter) {
  const marker = markers.find((place) => place.id === id);
  if (!marker && id !== "continent" && id !== "globe") throw new RangeError("Unknown planet location");
  selected = id;
  viewDirty = true;
  settlementPicker.value = marker?.kind ? id : "";
  globeButton.setAttribute("aria-pressed", String(id === "globe"));
  continentButton.setAttribute("aria-pressed", String(id === "continent"));
  for (const place of markers) {
    if (place.id === id) place.node.setAttribute("aria-current", "location");
    else place.node.removeAttribute("aria-current");
  }
  el("city-name").textContent = marker?.name ?? (id === "globe" ? "斗罗星" : "斗罗大陆");
  el("city-area").textContent = marker?.detail ?? (id === "globe" ? "周长 1,048.576 千米" : "天魂、斗灵、星罗、日月");
  const hiddenSites = explorationPlaces.filter((place) => !isSettlement(place));
  const rumor = hiddenSites.find((place) => place.near === id && !journal.has(place.id));
  el("exploration-note").textContent = marker?.kind && (isSettlement(marker) || journal.has(id)) ? marker.description : "";
  el("exploration-clue").textContent = rumor ? `附近线索 · ${rumor.hint}`
    : id === "continent" ? `踏查地点 ${hiddenSites.filter((place) => journal.has(place.id)).length} / ${hiddenSites.length}`
    : marker && isSettlement(marker) ? marker.hint : "";
  const destination = destinations.get(id);
  if (embedded) {
    entry.dataset.destination = destination?.id ?? "";
    if (!traveling) travelStatus.textContent = "";
  } else {
    entry.href = destination ? `/?account=1&region=${id}` : "/?account=1";
  }
  entry.textContent = destination ? `前往${destination.name}` : "继续旅程";
  entry.hidden = !destination && (embedded || Boolean(marker?.kind));
  harborEntry.hidden = id !== "dongyang";
  fallsEntry.hidden = id !== "haotian";
  meadowEntry.hidden = wolfEntry.hidden = id !== "shrek";
  viewTo.copy(initialCenter ?? marker?.unit ?? center);
  const close = initialCenter || marker;
  const distance = close ? 1.062 : id === "globe" ? 3.35 : 6.7;
  const zoom = close ? 1 : overviewZoom(distance);
  if (animate) {
    viewFrom.copy(camera.position).normalize();
    rotation.setFromUnitVectors(viewFrom, viewTo);
    motion = { start: performance.now(), from: camera.position.length(), distance, fromZoom: viewZoom, zoom };
  } else {
    motion = null;
    camera.position.copy(viewTo).multiplyScalar(distance);
    viewZoom = zoom;
    controls.update();
  }
  requestDraw();
}

function resize() {
  const nextWidth = root.clientWidth, nextHeight = root.clientHeight;
  const nextRatio = Math.min(devicePixelRatio, 1.5);
  if (!nextWidth || !nextHeight || (nextWidth === width && nextHeight === height && nextRatio === pixelRatio)) return;
  width = nextWidth;
  height = nextHeight;
  pixelRatio = nextRatio;
  viewDirty = true;
  renderer.setDrawingBufferSize(width, height, pixelRatio);
  paintStars();
  if (presenter) {
    canvas.width = renderCanvas.width;
    canvas.height = renderCanvas.height;
    presenter.globalCompositeOperation = "copy";
  }
  camera.aspect = width / height;
  if (selected === "globe" || selected === "continent") {
    if (motion) motion.zoom = overviewZoom(motion.distance);
    else if (camera.position.length() >= 1.5) viewZoom = overviewZoom(camera.position.length());
  }
  camera.updateProjectionMatrix();
  if (playing) requestDraw();
  else draw(performance.now());
}

function paintStars() {
  if (!stars) return;
  stars.canvas.width = renderCanvas.width;
  stars.canvas.height = renderCanvas.height;
  stars.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  const random = mulberry32(140421);
  const count = Math.min(500, Math.round(Math.sqrt(width * height) * 0.26));
  for (let index = 0; index < count; index++) {
    const x = random() * width, y = random() * height;
    const strength = random();
    const hue = random();
    const color = hue < 0.2 ? "#ddedff" : hue < 0.3 ? "#fff0dc" : "#f5f9ff";
    const radius = 0.45 + strength ** 3 * 0.95;
    stars.fillStyle = color;
    if (strength > 0.95) {
      stars.globalAlpha = 0.12;
      stars.beginPath();
      stars.arc(x, y, radius * 2, 0, Math.PI * 2);
      stars.fill();
    }
    stars.globalAlpha = 0.22 + strength ** 2 * 0.61;
    stars.beginPath();
    stars.arc(x, y, radius, 0, Math.PI * 2);
    stars.fill();
  }
}

function draw(now) {
  if (motion) {
    const t = T.MathUtils.smoothstep(now - motion.start, 0, 500);
    currentRotation.identity().slerp(rotation, t);
    camera.position.copy(viewFrom).applyQuaternion(currentRotation).multiplyScalar(T.MathUtils.lerp(motion.from, motion.distance, t));
    viewZoom = T.MathUtils.lerp(motion.fromZoom, motion.zoom, t);
    if (t >= 1) motion = null;
  }
  controls.update();
  const distance = camera.position.length();
  // Narrow the lens at the closest distances to keep clearance over the high peaks.
  const zoom = viewZoom * (1 + 0.36 * (1 - T.MathUtils.smoothstep(distance, controls.minDistance, 1.048)));
  const viewMoved = viewDirty || renderedPosition.distanceToSquared(camera.position) > 1e-12 ||
    Math.abs(camera.zoom - zoom) > 1e-8;
  if (viewMoved) {
    updateView(distance, zoom);
    viewDirty = false;
    renderedPosition.copy(camera.position);
  }
  if (viewMoved || terrain.pending) terrain.update(viewCamera, height, distance);
  if (playing && !reduceMotion.matches) {
    cloudSeconds += Math.min(0.15, (now - (cloudClock ?? now)) / 1000);
    cloudClock = now;
  }
  clouds.update(cloudSeconds, viewCamera, distance);
  renderer.render(scene, viewCamera);
  presenter?.drawImage(renderCanvas, 0, 0);
  ready = true;
}

function updateView(distance, zoom) {
  // Drag across the current view at a similar pace at city and globe scale.
  const visibleArc = 2 * (distance - 1) * Math.tan(T.MathUtils.degToRad(camera.fov / 2)) / zoom;
  controls.rotateSpeed = Math.min(0.39, visibleArc * 0.2);
  camera.zoom = viewCamera.zoom = zoom;
  viewCamera.aspect = camera.aspect;
  viewCamera.near = Math.max(0.0004, (distance - 1.07) * 0.23);
  viewCamera.position.copy(camera.position);
  target.set(0, 0, 0);
  const regional = 1 - T.MathUtils.smoothstep(distance, 1.085, 1.32);
  if (regional > 0) {
    radial.copy(camera.position).normalize();
    tangentNorth.copy(north).addScaledVector(radial, -radial.y).normalize();
    const elevation = atlasRadius(Math.max(0, sampleAtlasHeight(...toContinent(radial.x, radial.y, radial.z))));
    const tilt = T.MathUtils.degToRad(27) * regional;
    const clearance = distance - 1;
    target.copy(radial).multiplyScalar(regional * elevation);
    viewCamera.position.copy(radial).multiplyScalar(1 + (elevation - 1) * regional + clearance * Math.cos(tilt))
      .addScaledVector(tangentNorth, -clearance * Math.sin(tilt));
    eyeUnit.copy(viewCamera.position).normalize();
    const floor = atlasRadius(Math.max(0, sampleAtlasHeight(...toContinent(eyeUnit.x, eyeUnit.y, eyeUnit.z))));
    if (viewCamera.position.length() < floor + 0.0035) viewCamera.position.copy(eyeUnit).multiplyScalar(floor + 0.0035);
  }
  viewCamera.lookAt(target);
  viewCamera.updateMatrixWorld();
  viewCamera.updateProjectionMatrix();
  haze.visible = distance > 1.4;
  routeLine.material.linewidth = T.MathUtils.lerp(2.1, 1.45, T.MathUtils.smoothstep(distance, 1.12, 2.3));
  routeEdge.material.linewidth = routeLine.material.linewidth + 1.25;
  const eyeDistance = viewCamera.position.length();
  eyeUnit.copy(viewCamera.position).divideScalar(eyeDistance);
  const horizon = Math.acos(1 / eyeDistance);
  const panels = Array.from(pinnedPanels, (panel) => panel.getBoundingClientRect());
  const markerSize = T.MathUtils.clamp(Math.min(width, height) * 0.028, 12, 15);
  const ordered = [...markers];
  const selectedIndex = ordered.findIndex(({ id }) => id === selected);
  if (selectedIndex > 0) ordered.unshift(...ordered.splice(selectedIndex, 1));
  const placed = [];
  for (const { id, node, point, unit, name, kind } of ordered) {
    if (kind && kind !== "town" && distance > 1.48 && id !== selected) {
      node.hidden = true;
      continue;
    }
    projected.copy(point).project(viewCamera);
    const x = (projected.x + 1) * width * 0.5;
    const y = (1 - projected.y) * height * 0.5;
    const end = x + name.length * markerSize + 16;
    const overlaps = placed.some(([left, right, row]) => x - 8 < right && end > left && Math.abs(y - row) < 24);
    const underPanel = panels.some(({ left, right, top, bottom }) =>
      x - 10 < right + 5 && end > left - 5 && y + 12 > top && y - 12 < bottom);
    node.hidden = unit.dot(eyeUnit) < Math.cos(horizon + Math.acos(1 / point.length())) ||
      Math.abs(projected.z) > 1 || x < 15 || end > width - 12 || y < 18 || y > height - 18 || overlaps || underPanel;
    if (!node.hidden) {
      placed.push([x - 8, end, y]);
      node.style.transform = `translate3d(${Math.round(x - 10)}px,${Math.round(y - 22)}px,0)`;
    }
  }
  if (localPlayer) {
    playerProjection.copy(localPlayer.point).project(viewCamera);
    const { x, y, z } = playerProjection;
    playerMarker.hidden = localPlayer.unit.dot(eyeUnit) < Math.cos(horizon + Math.acos(1 / localPlayer.point.length())) ||
      Math.abs(x) > 1 || Math.abs(y) > 1 || Math.abs(z) > 1;
    if (!playerMarker.hidden) {
      facingProjection.copy(localPlayer.facing).project(viewCamera);
      const angle = Math.atan2((facingProjection.x - x) * width, (facingProjection.y - y) * height);
      playerMarker.style.transform = `translate3d(${(x + 1) * width / 2}px,${(1 - y) * height / 2}px,0) translate(-50%,-50%) rotate(${angle}rad)`;
    }
  }
}

function cancelDraw() {
  cancelAnimationFrame(frameId);
  clearTimeout(cloudTimer);
  frameId = cloudTimer = 0;
  cloudClock = undefined;
}

function requestDraw() {
  if (!playing || document.hidden || frameId) return;
  clearTimeout(cloudTimer);
  cloudTimer = 0;
  frameId = requestAnimationFrame((now) => {
    frameId = 0;
    if (!playing || document.hidden) return;
    draw(now);
    if (motion || terrain.pending) requestDraw();
    else if (!frameId && clouds.mesh.visible && !reduceMotion.matches) cloudTimer = setTimeout(requestDraw, 65);
  });
}

controls.addEventListener("start", () => { motion = null; });
controls.addEventListener("change", requestDraw);
globeButton.onclick = () => select("globe");
continentButton.onclick = () => select("continent");
addEventListener("resize", resize);
reduceMotion.addEventListener("change", requestDraw);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) cancelDraw();
  else requestDraw();
});
new ResizeObserver(resize).observe(root);
const initialPlace = params.get("place");
resize();
select(visiblePlaces.some(({ id }) => id === initialPlace) ? initialPlace : "continent", false, localPlayer?.unit);

function snapshot() {
  return { ready, selected, player, radius: RADIUS, circumference: CIRCUMFERENCE, continentScale: CONTINENT_SCALE,
    camera: camera.position.toArray(), zoom: camera.zoom, refining: terrain.pending, tiles: terrain.stats(), roads: roads.length };
}

window.planetLab = {
  list: () => visiblePlaces.map(({ id, name, east, north, kind }) => ({ id, name, east, north, kind })),
  select: (id) => select(id, false),
  sample(east, north) {
    if (!Number.isFinite(east) || !Number.isFinite(north) || Math.hypot(east, north) > CIRCUMFERENCE / (2 * CONTINENT_SCALE))
      throw new RangeError("Map coordinates are outside the antipode");
    const point = toSphere(east, north);
    return { point, tile: tileAddress(point), height: sampleAtlasHeight(east, north) };
  },
  setPlaying: (value) => {
    playing = Boolean(value);
    if (playing) requestDraw();
    else cancelDraw();
  },
  step(frames = 1) {
    for (let frame = 0; frame < Math.min(90, Math.max(1, frames | 0)); frame++) draw(performance.now());
    return snapshot();
  },
  snapshot,
  capture() { draw(performance.now()); return canvas.toDataURL(); },
};

requestDraw();
