import {
  AmbientLight, Box3, BoxGeometry, CanvasTexture, Color, DirectionalLight, GridHelper, HemisphereLight,
  InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry,
  PMREMGenerator, Raycaster, Scene, Vector2, Vector3, WebGLRenderer,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { ResourceScope } from "@worldforge/web";
import { checked, defaults, type Exhibit, type MountContext, type Sample, type Specimen, type Values } from "./contracts";

type Stall<Shared> = {
  definition: Exhibit<Shared>;
  instance?: Specimen;
  values: Values;
  bounds: Box3;
  x: number;
  z: number;
  label: HTMLSpanElement;
  index: number;
};

const pitch = 48, galleryColumns = 5, gallerySlab = 42;
const neutral = new Color("#536b62"), active = new Color("#877450");
const perspective = new Vector3(0.35, 0.83, 1).normalize();
const right = new Vector3(0, 1, 0).cross(perspective).normalize();
const up = new Vector3().crossVectors(perspective, right);

function contactTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 32;
  const g = canvas.getContext("2d")!;
  const ink = g.createRadialGradient(16, 16, 0, 16, 16, 15);
  ink.addColorStop(0, "rgba(12,28,26,.52)");
  ink.addColorStop(0.45, "rgba(12,28,26,.32)");
  ink.addColorStop(1, "rgba(12,28,26,0)");
  g.fillStyle = ink;
  g.fillRect(0, 0, 32, 32);
  return new CanvasTexture(canvas);
}

export class Gallery<Shared> {
  private readonly scope = new ResourceScope();
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(41, 0.8, 0.45, 1700);
  private readonly gl: WebGLRenderer;
  private readonly orbit: OrbitControls;
  private readonly viewDirection = new Vector3();
  private readonly platforms: InstancedMesh;
  private readonly samples: Stall<Shared>[] = [];
  private readonly registry = new Map<string, Stall<Shared>>();
  private readonly beforeDraw: ((camera: PerspectiveCamera) => void)[] = [];
  private readonly updateShared: (seconds: number) => void;
  private readonly ray = new Raycaster();
  private readonly projected = new Vector3();
  private readonly nudc = new Vector2();
  private readonly taps = new Set<number>();
  private readonly observer: ResizeObserver;
  private startX = 0;
  private startY = 0;
  private maybeTap = false;
  private needsDraw = true;
  private labelsDirty = true;
  private width = 1;
  private height = 1;
  private readonly columns: number;
  private readonly slab: number;
  private overviewActive = true;
  private readonly studio: boolean;
  private spanX = 1;
  private spanZ = 1;
  private selected?: Stall<Shared>;
  private readonly stopListeners = new AbortController();

  constructor(
    readonly canvas: HTMLCanvasElement, context: WebGL2RenderingContext,
    labels: HTMLElement, definitions: readonly Exhibit<Shared>[],
    makeShared: (scope: ResourceScope) => Shared,
    finalize: (context: MountContext<Shared>) => (seconds: number) => void,
    onTap: (id: string) => void,
    background = "#293c35",
  ) {
    const scope = this.scope;
    this.studio = definitions.length === 1;
    this.columns = this.studio ? 1 : galleryColumns;
    this.slab = definitions.length === 1 ? 18 : gallerySlab;
    this.gl = scope.own(new WebGLRenderer({ canvas, context, antialias: true }));
    this.scene.background = new Color(background);
    this.scene.add(new AmbientLight("#c9dacc", 0.36), new HemisphereLight("#f2f9ee", "#3a5c58", 1.1));
    const key = new DirectionalLight("#ffe2ab", 2.15);
    key.position.set(-75, 130, 53);
    this.scene.add(key);
    const studio = new RoomEnvironment(), pmrem = new PMREMGenerator(this.gl);
    try {
      this.scene.environment = scope.own(pmrem.fromScene(studio, 0.035)).texture;
    } finally {
      pmrem.dispose();
      studio.dispose();
    }

    const rows = Math.ceil(definitions.length / this.columns);
    this.spanX = (this.columns - 1) * pitch + this.slab;
    this.spanZ = (rows - 1) * pitch + this.slab;
    const floor = new Mesh(
      scope.own(new PlaneGeometry(2400, 2400)),
      scope.own(this.studio
        ? new MeshBasicMaterial({ color: background })
        : new MeshStandardMaterial({ color: "#263c34", roughness: 0.98, envMapIntensity: 0.16 })),
    );
    floor.position.y = -1.65;
    floor.rotation.x = -Math.PI / 2;
    const grid = new GridHelper(pitch * 16, 16, "#4d6358", "#3a544a");
    grid.position.y = -1.6;
    scope.own(grid);
    this.scene.add(floor);
    if (!this.studio) this.scene.add(grid);
    this.platforms = scope.own(new InstancedMesh(
      scope.own(new BoxGeometry(this.slab, 1.6, this.slab)),
      scope.own(new MeshStandardMaterial({ color: "#b4c1b3", roughness: 0.84, envMapIntensity: 0.35 })),
      definitions.length,
    ));
    const contacts = scope.own(new InstancedMesh(
      scope.own(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2)),
      scope.own(new MeshBasicMaterial({ map: scope.own(contactTexture()), transparent: true, depthWrite: false })),
      definitions.length,
    ));
    contacts.renderOrder = 1;
    if (!this.studio) this.scene.add(this.platforms, contacts);

    const common: MountContext<Shared> = {
      shared: makeShared(scope), scope, scene: this.scene,
      beforeDraw: (callback) => this.beforeDraw.push(callback),
      redraw: () => { this.needsDraw = true; },
    };
    const position = new Matrix4(), size = new Vector3();
    const labelList = document.createDocumentFragment();
    for (const [index, definition] of definitions.entries()) {
      if (this.registry.has(definition.id)) throw new Error(`Duplicate exhibit: ${definition.id}`);
      const x = (index % this.columns - (this.columns - 1) / 2) * pitch;
      const z = ((rows - 1) / 2 - Math.floor(index / this.columns)) * pitch;
      const label = document.createElement("span");
      label.textContent = definition.name;
      labelList.append(label);
      const half = (definition.width ?? 28) * 0.5;
      const stall = {
        definition, index, x, z, label, values: defaults(definition.controls),
        bounds: new Box3(new Vector3(x - half, 0, z - half), new Vector3(x + half, definition.height, z + half)),
        instance: definition.mount(common, x, z) ?? undefined,
      };
      this.platforms.setMatrixAt(index, position.makeTranslation(x, -0.8, z));
      this.platforms.setColorAt(index, neutral);
      const anchor = stall.instance?.contactAnchor;
      if (anchor) {
        const previous = new Vector3(Infinity, Infinity, Infinity);
        let visible = false;
        common.beforeDraw(() => {
          if (visible === anchor.visible && previous.equals(anchor.position)) return;
          visible = anchor.visible;
          previous.copy(anchor.position);
          position.makeScale(visible ? half * .85 : 0, 1, visible ? half * .62 : 0);
          contacts.setMatrixAt(index, position.setPosition(previous.x, previous.y + .05, previous.z));
          contacts.instanceMatrix.addUpdateRange(index * 16, 16);
          contacts.instanceMatrix.needsUpdate = true;
        });
        contacts.setMatrixAt(index, position.makeScale(0, 1, 0).setPosition(x, .05, z));
      } else {
        size.set(Math.min(31, half * 1.65), 1, Math.min(23, half * 1.28));
        contacts.setMatrixAt(index, position.makeScale(size.x, size.y, size.z).setPosition(x, .05, z));
      }
      stall.instance?.apply?.(stall.values, stall.values);
      this.samples.push(stall);
      this.registry.set(definition.id, stall);
    }
    labels.append(labelList);
    scope.defer(() => labels.replaceChildren());
    this.updateShared = finalize(common);
    this.orbit = scope.own(new OrbitControls(this.camera, canvas));
    this.orbit.enableDamping = true;
    this.orbit.dampingFactor = 0.16;
    this.orbit.rotateSpeed = 0.68;
    this.orbit.minPolarAngle = 0.19;
    this.orbit.maxPolarAngle = 1.48;
    this.orbit.minDistance = 11;
    this.orbit.maxDistance = 1020;
    this.orbit.addEventListener("start", () => { this.overviewActive = false; });

    const event = { signal: this.stopListeners.signal };
    canvas.addEventListener("pointerdown", (e) => {
      this.taps.add(e.pointerId);
      this.maybeTap = e.button === 0 && this.taps.size === 1;
      this.startX = e.clientX;
      this.startY = e.clientY;
    }, event);
    canvas.addEventListener("pointermove", (e) => {
      if (this.maybeTap && Math.hypot(e.clientX - this.startX, e.clientY - this.startY) > 8) this.maybeTap = false;
    }, event);
    canvas.addEventListener("pointerup", (e) => {
      if (this.maybeTap && this.taps.size === 1 && this.taps.has(e.pointerId)) {
        const hit = this.pick(e.clientX, e.clientY);
        if (hit) onTap(hit.definition.id);
      }
      this.taps.delete(e.pointerId);
      this.maybeTap = false;
    }, event);
    const cancel = (e: PointerEvent) => { this.taps.delete(e.pointerId); this.maybeTap = false; };
    canvas.addEventListener("pointercancel", cancel, event);
    canvas.addEventListener("lostpointercapture", cancel, event);
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(canvas);
    this.resize();
    this.overview();
  }

  private resize() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h || (w === this.width && h === this.height)) return;
    this.width = w;
    this.height = h;
    const ratio = Math.min(devicePixelRatio || 1, 1.7, 1800 / w, 1080 / h);
    this.gl.setDrawingBufferSize(w, h, ratio);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.overviewActive) this.overview();
    this.labelsDirty = true;
    this.needsDraw = true;
  }

  private pick(x: number, y: number) {
    const r = this.canvas.getBoundingClientRect();
    if (x < r.left || x > r.right || y < r.top || y > r.bottom) return;
    this.nudc.set((x - r.left) / r.width * 2 - 1, 1 - (y - r.top) / r.height * 2);
    this.ray.setFromCamera(this.nudc, this.camera);
    let match: Stall<Shared> | undefined, best = Infinity;
    for (const item of this.samples) {
      const hit = this.ray.ray.intersectBox(item.bounds, this.projected);
      if (hit) {
        const distance = hit.distanceToSquared(this.ray.ray.origin);
        if (distance < best) { best = distance; match = item; }
      }
    }
    if (match) return match;
    const ray = this.ray.ray;
    if (ray.direction.y >= 0) return;
    ray.at(-ray.origin.y / ray.direction.y, this.projected);
    return this.samples.find(({ x, z }) => Math.abs(x - this.projected.x) < this.slab * 0.5 && Math.abs(z - this.projected.z) < this.slab * 0.5);
  }

  private item(id: string) {
    const item = this.registry.get(id);
    if (!item) throw new RangeError(`Unknown exhibit: ${id}`);
    return item;
  }

  select(id: string) {
    const item = this.item(id);
    if (this.selected === item) return;
    if (this.selected) {
      this.selected.instance?.deselect?.();
      this.selected.label.classList.remove("current");
      this.platforms.setColorAt(this.selected.index, neutral);
    }
    this.selected = item;
    item.instance?.select?.();
    item.label.classList.add("current");
    this.labelsDirty = true;
    this.platforms.setColorAt(item.index, active);
    this.platforms.instanceColor!.needsUpdate = true;
    this.needsDraw = true;
  }

  overview() {
    this.overviewActive = true;
    const tan = Math.tan(this.camera.fov * Math.PI / 360), centerY = 9;
    let radius = 0;
    for (const x of [-this.spanX / 2, this.spanX / 2])
      for (const z of [-this.spanZ / 2, this.spanZ / 2])
        for (const y of [-centerY, 32 - centerY]) {
          const p = this.projected.set(x, y, z);
          const projected = Math.max(Math.abs(p.dot(right)) / this.camera.aspect, Math.abs(p.dot(up)));
          radius = Math.max(radius, p.dot(perspective) + projected / (tan * 0.88));
        }
    this.point(0, centerY, 0, radius);
  }

  focus(id: string, framing: "full" | "portrait" = "full") {
    const { x, z, definition, values } = this.item(id);
    this.overviewActive = false;
    const height = definition.height;
    if (framing === "portrait") {
      this.point(x, definition.portraitHeight ?? height * .74, z, 14.5 / Math.min(1, this.camera.aspect),
        this.viewDirection.set(.18, .13, 1).normalize());
      return;
    }
    const bounds = definition.viewFraming?.(values);
    const subject = Math.max(height * (this.studio ? 1.06 : 1.17), (bounds?.width ?? definition.viewWidth ?? definition.width ?? 25) * 1.02);
    const elevation = definition.viewElevation;
    const direction = this.studio ? this.viewDirection.set(0, 0.035, 1).normalize()
      : elevation === undefined ? perspective : this.viewDirection.set(0.27, Math.hypot(0.27, 1) * Math.tan(elevation * Math.PI / 180), 1).normalize();
    this.point(x + (bounds?.offsetX ?? 0), height * (this.studio ? 0.36 : elevation === undefined ? 0.43 : 0.46), z + (bounds?.offsetZ ?? 0),
      Math.max(this.studio ? 20 : 34, subject * (this.studio ? 1.35 : 1.7) / Math.min(1, this.camera.aspect)), direction);
  }

  viewFrom(id: string, view: "front" | "side" | "back") {
    if (!this.studio) throw new Error("Fixed views are available in the isolated modeling workspace.");
    const { x, z, definition } = this.item(id);
    const subject = Math.max(definition.height * 1.06, (definition.viewWidth ?? definition.width ?? 25) * 1.02);
    const angle = view === "front" ? 0 : view === "side" ? Math.PI / 2 : Math.PI;
    const direction = this.viewDirection.set(Math.sin(angle), 0.035, Math.cos(angle)).normalize();
    this.point(x, definition.height * 0.36, z,
      Math.max(20, subject * 1.35 / Math.min(1, this.camera.aspect)), direction);
  }

  private point(x: number, y: number, z: number, radius: number, direction = perspective) {
    this.orbit.target.set(x, y, z);
    this.camera.position.copy(direction).multiplyScalar(radius).add(this.orbit.target);
    this.orbit.update();
    this.camera.updateMatrixWorld();
    this.labelsDirty = true;
    this.needsDraw = true;
  }

  info(id: string) {
    const item = this.item(id);
    return { values: { ...item.values }, metrics: item.instance?.inspect?.() ?? {} };
  }

  importModel(id: string, file: Blob) {
    const specimen = this.item(id).instance;
    if (!specimen?.importModel) throw new RangeError(`Exhibit does not support a local model: ${id}`);
    if (!(file instanceof Blob)) throw new TypeError("请选择本地 GLB 模型");
    return specimen.importModel(file);
  }

  replaceAtlas(id: string, atlas: string, image: Blob | null) {
    const specimen = this.item(id).instance;
    if (!specimen?.replaceAtlas) throw new RangeError(`Exhibit does not support an atlas: ${id}`);
    return specimen.replaceAtlas(atlas, image);
  }

  configure(id: string, patch: Values, seconds: number, playing: boolean, materialOnly = false) {
    const item = this.item(id);
    if (materialOnly && !item.definition.material) throw new RangeError(`Exhibit has no editable material: ${id}`);
    const clean = checked(item.definition.controls ?? [], patch);
    Object.assign(item.values, clean);
    item.instance?.apply?.(item.values, clean);
    item.instance?.sample?.({ seconds, dt: 0, reset: !item.definition.liveControls, paused: !playing });
    this.needsDraw = true;
  }

  reset() {
    for (const item of this.samples) {
      item.values = defaults(item.definition.controls);
      item.instance?.apply?.(item.values, item.values);
    }
    this.overview();
  }

  project(id: string) {
    const { x, z, definition } = this.item(id);
    const box = this.canvas.getBoundingClientRect();
    this.projected.set(x, definition.height * 0.5, z).project(this.camera);
    const v = this.projected;
    return {
      x: box.left + (v.x + 1) * box.width * 0.5,
      y: box.top + (1 - v.y) * box.height * 0.5,
      visible: box.width > 0 && box.height > 0 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1 && Math.abs(v.z) < 1,
    };
  }

  advance(sample: Sample) {
    this.updateShared(sample.seconds);
    for (const { instance } of this.samples) instance?.sample?.(sample);
  }

  draw(sample: Sample, force = false) {
    const moved = this.orbit.update();
    if (!force && !this.needsDraw && !moved && sample.dt === 0 && !sample.reset) return false;
    this.needsDraw = false;
    this.camera.updateMatrixWorld();
    if (sample.dt > 0 || sample.reset) this.advance(sample);
    for (const callback of this.beforeDraw) callback(this.camera);
    this.gl.render(this.scene, this.camera);
    if (moved || this.labelsDirty) {
      this.positionLabels();
      this.labelsDirty = false;
    }
    return true;
  }

  private positionLabels() {
    for (const { x, z, label } of this.samples) {
      const p = this.projected.set(x, 0.2, z + this.slab * 0.41).project(this.camera);
      const visible = Math.abs(p.z) < 1 && Math.abs(p.x) < 1.03 && Math.abs(p.y) < 1;
      label.hidden = !visible || (!this.overviewActive && label !== this.selected?.label);
      if (visible) label.style.transform = `translate(${Math.round((p.x + 1) * this.width / 2)}px,${Math.round((1 - p.y) * this.height / 2)}px) translate(-50%,-50%)`;
    }
  }

  stats() {
    const { memory, render, programs } = this.gl.info;
    return {
      drawCalls: render.calls, triangles: render.triangles, geometries: memory.geometries,
      textures: memory.textures, programs: programs?.length ?? 0, width: this.canvas.width, height: this.canvas.height,
    };
  }

  dispose() {
    this.observer.disconnect();
    this.stopListeners.abort();
    this.scope.dispose();
  }
}
