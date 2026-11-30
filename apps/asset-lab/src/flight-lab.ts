import {
  AmbientLight, DirectionalLight, Euler, Group, PerspectiveCamera, Scene, Vector3, WebGLRenderer,
} from "three";
import {
  AdaptiveResolution, angleDelta, ChaseCamera, createFlightPose, DampedSpring, FixedStepAccumulator, FLIGHT_STEP_MS,
  FlightRuntime, radialStick, ResourceCache, ResourceScope, smoothstep, WakeTrail, type FlightInput,
} from "@game-engine/web";
import { LayeredRenderer } from "@game-engine/web/three";
import { WorldClock } from "../../web/src/world-clock";
import { boxes, cameraFit, createFlightWorld, createGlider, field, FlightSurfaceParticles, floor, pad, start } from "./flight-world";

const moduleCache = new ResourceCache(async (url: string) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error("飞行内核加载失败，HTTP " + response.status);
  return response.headers.get("Content-Type")?.startsWith("application/wasm")
    ? WebAssembly.compileStreaming(response)
    : WebAssembly.compile(await response.arrayBuffer());
});
const dt = FLIGHT_STEP_MS / 1000;
const inputKeys = new Set(["KeyW", "KeyS", "KeyA", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight",
  "Space", "ShiftLeft", "ShiftRight", "KeyE"]);

export interface FlightOptions {
  assist?: boolean;
  motion?: boolean;
  effects?: boolean;
  blur?: boolean;
  autoScale?: boolean;
  hour?: number;
  targetHz?: number;
}

export class FlightLab {
  static async create(host: HTMLElement) {
    const url = new URL("engine-flight.wasm", document.baseURI).href;
    const module = await moduleCache.get(url);
    const simulation = await FlightRuntime.create(module, { ...field, water: 0, boxes });
    const scope = new ResourceScope();
    try {
      return new FlightLab(host, simulation, scope);
    } catch (error) {
      scope.dispose();
      throw error;
    }
  }

  readonly canvas = document.createElement("canvas");
  private readonly clock = new FixedStepAccumulator(FLIGHT_STEP_MS, 6);
  private readonly frame = { steps: 0, alpha: 0, droppedSteps: 0 };
  private readonly pose = createFlightPose();
  private readonly before = createFlightPose();
  private readonly renderPose = createFlightPose();
  private readonly chase = new ChaseCamera({ distance: 6.2, height: 2.8, cruise: 16, fov: 53, fit: cameraFit });
  private readonly landingSpring = new DampedSpring(8.6, .33);
  private readonly renderer: WebGLRenderer;
  private readonly small = matchMedia("(pointer: coarse)").matches;
  private readonly resolution = new AdaptiveResolution();
  private readonly skyClock = new WorldClock();
  private readonly lighting: { sun: DirectionalLight; ambient: AmbientLight }[] = [];
  private orbitChanged = false;
  private layers?: LayeredRenderer;
  private readonly world = new Scene();
  private readonly sharp = new Scene();
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(53, 1, .11, 400);
  private readonly orbit = new PerspectiveCamera();
  private readonly gaze = new Vector3();
  private readonly attitude = new Euler(0, 0, 0, "YXZ");
  private readonly backdrop = new Group();
  private readonly subject = new Group();
  private readonly landscape: ReturnType<typeof createFlightWorld>;
  private readonly particles: FlightSurfaceParticles;
  private readonly wake = new WakeTrail(160, 4.8, 5.4);
  private readonly glider: Group;
  private readonly throttle = { turn: 0, pitch: 0, boost: false, brake: false };
  private readonly keys = new Set<string>();
  private readonly buttons = new Map<string, number>();
  private driving = false;
  private scripted: FlightInput = {};
  private readonly stick = { id: -1, x: 0, y: 0, turn: 0, pitch: 0 };
  private readonly drag = { id: -1, x: 0, y: 0 };
  private readonly joystick = document.createElement("span");
  private readonly readout = document.createElement("output");
  private status = "";
  private cssWidth = 0;
  private cssHeight = 0;
  private ticks = 0;
  private lostSteps = 0;
  private historyTime = 0;
  private trailX = 0;
  private trailZ = 0;
  private atmosphere = 0;
  private cloudBlend = 1;
  private orbitBlend = 0;
  private renderedSize = 0;
  private options: Required<FlightOptions>;
  private pixels = 1;
  private dirty = true;
  private readonly stickValue = { x: 0, y: 0, offsetX: 0, offsetY: 0 };
  private gamepadAction = false;

  private readonly writeWake = (x: number, z: number, vx: number, vz: number, radius: number, amount: number) =>
    this.landscape.interaction.add(x, z, x, z, vx, vz, radius, Math.min(0.24, amount * .12));

  private constructor(
    private readonly host: HTMLElement,
    private readonly simulation: FlightRuntime,
    private readonly scope: ResourceScope,
  ) {
    this.options = { assist: true, motion: true, effects: true, blur: false,
      autoScale: true, hour: 14, targetHz: 60 };
    if (this.small) this.chase.motion = .46;
    this.canvas.tabIndex = 0;
    this.canvas.setAttribute("aria-label", "飞行实验视口");
    this.renderer = scope.own(new WebGLRenderer({
      canvas: this.canvas, antialias: false, alpha: false, powerPreference: "high-performance",
    }));
    this.renderer.setPixelRatio(1);
    this.renderer.autoClear = false;
    this.renderer.info.autoReset = false;
    this.landscape = createFlightWorld(scope, this.world, this.small, 816);
    this.glider = createGlider(scope, this.sharp);
    this.particles = new FlightSurfaceParticles(scope, this.landscape.stock, this.small ? 160 : 300);
    this.sharp.add(this.particles.points);
    while (this.world.children.length) this.backdrop.add(this.world.children[0]);
    while (this.sharp.children.length) this.subject.add(this.sharp.children[0]);
    for (const scene of [this.scene, this.world, this.sharp]) {
      const sun = new DirectionalLight(0xffe4b9, 2.2);
      const ambient = new AmbientLight(0xd8e4e6, 1.25);
      this.lighting.push({ sun, ambient });
      scene.add(ambient, sun);
    }
    this.setSun(this.options.hour);
    this.readout.className = "flight-readout";
    this.joystick.className = "flight-stick";
    this.joystick.hidden = true;
    this.joystick.append(document.createElement("span"));
    const controls = document.createElement("div");
    controls.className = "flight-throttle";
    const action = document.createElement("button");
    action.type = "button";
    action.textContent = "降落 / 起飞";
    action.onclick = () => this.action();
    for (const [id, title] of [["brake", "减速"], ["boost", "加速"]] as const) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = title;
      button.onpointerdown = (event) => {
        this.driving = false;
        button.setPointerCapture(event.pointerId);
        this.buttons.set(id, event.pointerId);
        button.setAttribute("aria-pressed", "true");
      };
      const release = (event: PointerEvent) => {
        if (this.buttons.get(id) !== event.pointerId) return;
        this.buttons.delete(id);
        button.setAttribute("aria-pressed", "false");
      };
      button.onpointerup = button.onpointercancel = button.onlostpointercapture = release;
      controls.append(button);
    }
    controls.append(action);
    host.replaceChildren(this.canvas, this.readout, this.joystick, controls);
    scope.defer(() => { host.replaceChildren(); });
    this.installInput();
    this.reset();
  }

  private installInput() {
    const events = new AbortController();
    const options = { signal: events.signal };
    this.scope.defer(() => events.abort());
    window.addEventListener("blur", () => this.releaseInput(), options);
    window.addEventListener("keydown", (event) => {
      if (!inputKeys.has(event.code) || event.target instanceof HTMLInputElement
        || event.target instanceof HTMLSelectElement || event.target instanceof HTMLButtonElement) return;
      event.preventDefault();
      this.driving = false;
      if (event.code === "KeyE" && !event.repeat) this.action();
      this.keys.add(event.code);
    }, options);
    window.addEventListener("keyup", (event) => this.keys.delete(event.code), options);
    this.canvas.addEventListener("pointerdown", (event) => {
      this.canvas.focus({ preventScroll: true });
      this.driving = false;
      const rect = this.canvas.getBoundingClientRect();
      if (event.pointerType !== "mouse" && event.clientX < rect.left + rect.width * .53) {
        if (this.stick.id >= 0) return;
        Object.assign(this.stick, { id: event.pointerId, x: event.clientX, y: event.clientY, turn: 0, pitch: 0 });
        this.joystick.style.left = (event.clientX - rect.left) + "px";
        this.joystick.style.top = (event.clientY - rect.top) + "px";
        this.joystick.hidden = false;
      } else {
        if (this.drag.id >= 0) return;
        Object.assign(this.drag, { id: event.pointerId, x: event.clientX, y: event.clientY });
      }
      this.canvas.setPointerCapture(event.pointerId);
    }, options);
    this.canvas.addEventListener("pointermove", (event) => {
      if (this.stick.id === event.pointerId) {
        const x = event.clientX - this.stick.x, y = this.stick.y - event.clientY;
        const result = radialStick(x, y, 42, .1, this.stickValue);
        this.stick.turn = result.x;
        this.stick.pitch = result.y;
        this.joystick.style.setProperty("--stick-x", result.x * 35 + "px");
        this.joystick.style.setProperty("--stick-y", -result.y * 35 + "px");
      } else if (this.drag.id === event.pointerId) {
        this.chase.orbit += (event.clientX - this.drag.x) * -.006;
        this.chase.tilt = Math.max(-.55, Math.min(.5, this.chase.tilt + (event.clientY - this.drag.y) * .006));
        this.drag.x = event.clientX;
        this.drag.y = event.clientY;
        this.orbitChanged = true;
        this.dirty = true;
      }
    }, options);
    const finish = (event: PointerEvent) => {
      if (this.stick.id === event.pointerId) this.releaseStick();
      if (this.drag.id === event.pointerId) this.drag.id = -1;
    };
    for (const name of ["pointerup", "pointercancel", "lostpointercapture"] as const)
      this.canvas.addEventListener(name, finish, options);
  }

  private releaseStick() {
    this.stick.id = -1;
    this.stick.turn = this.stick.pitch = 0;
    this.joystick.style.removeProperty("--stick-x");
    this.joystick.style.removeProperty("--stick-y");
    this.joystick.hidden = true;
  }

  releaseInput() {
    this.keys.clear();
    this.buttons.clear();
    this.gamepadAction = false;
    for (const button of this.host.querySelectorAll(".flight-throttle [aria-pressed='true']"))
      button.setAttribute("aria-pressed", "false");
    this.drag.id = -1;
    this.releaseStick();
    this.clock.reset();
    this.resolution.reset();
  }

  private readInput(): FlightInput {
    if (this.driving) return this.scripted;
    const key = this.keys, t = this.throttle;
    const stick = this.stick;
    t.turn = Number(key.has("KeyD") || key.has("ArrowRight")) - Number(key.has("KeyA") || key.has("ArrowLeft"));
    t.pitch = Number(key.has("KeyW") || key.has("ArrowUp")) - Number(key.has("KeyS") || key.has("ArrowDown"));
    t.boost = key.has("ShiftLeft") || key.has("ShiftRight") || this.buttons.has("boost");
    t.brake = key.has("Space") || this.buttons.has("brake");
    if (stick.id >= 0) {
      t.turn = stick.turn;
      t.pitch = stick.pitch;
    } else {
      const pad = navigator.getGamepads?.().find((gamepad) => gamepad?.mapping === "standard");
      const press = pad?.buttons[0]?.pressed ?? false;
      if (press && !this.gamepadAction) this.action();
      this.gamepadAction = press;
      if (pad && !t.turn && !t.pitch) {
        const stick = radialStick(pad.axes[0] ?? 0, -(pad.axes[1] ?? 0), 1, .13, this.stickValue);
        t.turn = stick.x;
        t.pitch = stick.y;
        t.brake ||= (pad.buttons[6]?.value ?? 0) > .25;
        t.boost ||= (pad.buttons[7]?.value ?? 0) > .25;
      }
    }
    return t;
  }

  setInput(input: FlightInput | null) {
    this.driving = input !== null;
    this.scripted = input ? {
      turn: Number.isFinite(input.turn) ? Math.max(-1, Math.min(1, input.turn!)) : 0,
      pitch: Number.isFinite(input.pitch) ? Math.max(-1, Math.min(1, input.pitch!)) : 0,
      boost: input.boost === true, brake: input.brake === true,
    } : {};
  }

  action() {
    const f = this.pose;
    const accepted = f.mode === "parked" ? this.simulation.launch()
      : f.mode === "flight" && this.simulation.land(...pad);
    this.status = accepted ? "" : f.mode === "approach" ? "正在进近" : "当前航线无法进近";
    this.showStatus();
    return accepted;
  }

  configure(patch: FlightOptions) {
    const options = this.options;
    if (patch.hour !== undefined && (!Number.isFinite(patch.hour) || patch.hour < 0 || patch.hour > 24))
      throw new RangeError("Hour must be within 0–24");
    if (patch.targetHz !== undefined) this.resolution.setTargetHz(patch.targetHz);
    if (patch.hour !== undefined && patch.hour !== options.hour) this.setSun(patch.hour);
    if (patch.effects !== undefined && patch.effects !== options.effects) {
      this.landscape.interaction.reset(); this.wake.reset(); this.particles.reset();
      this.historyTime = 0;
      this.trailX = this.pose.x; this.trailZ = this.pose.z;
      this.particles.points.visible = patch.effects;
    }
    if (patch.blur === false && this.layers) {
      this.layers.dispose();
      this.layers = undefined;
    }
    Object.assign(options, patch);
    this.simulation.assist = options.assist;
    this.chase.motion = options.motion ? this.small ? .46 : 1 : 0;
    return this.snapshot();
  }

  home() {
    this.chase.orbit = this.chase.tilt = 0;
    this.chase.reset();
    this.layers?.reset();
    this.dirty = true;
  }

  private setSun(hour: number) {
    this.skyClock.setTime({ hour, rate: 0 });
    const { sun: direction, daylight } = this.skyClock;
    this.landscape.skyDome.material.uniforms.uSun.value.set(direction.x, direction.y, direction.z);
    this.landscape.terrain.setLight(.16 + .84 * daylight, direction);
    for (const { sun, ambient } of this.lighting) {
      sun.position.set(direction.x, direction.y, direction.z);
      sun.intensity = 2.2 * daylight;
      ambient.intensity = .32 + .93 * daylight;
    }
    this.atmosphere = -1;
  }

  reset(x = start[0] as number, y = start[1] as number, z = start[2] as number, yaw = start[3] as number) {
    if (y > 160) throw new RangeError("Flight start exceeds the lab ceiling");
    this.simulation.reset(x, y, z, yaw, this.pose);
    Object.assign(this.before, this.pose);
    this.clock.reset(); this.wake.reset(); this.landscape.interaction.reset(); this.particles.reset();
    this.landscape.stock.reset();
    this.landingSpring.reset();
    this.trailX = x; this.trailZ = z;
    this.ticks = this.lostSteps = this.historyTime = this.orbitBlend = 0;
    this.status = "";
    this.atmosphere = -1;
    this.releaseInput(); this.setInput(null); this.home();
    this.showStatus();
    return this.snapshot();
  }

  private step(input: FlightInput) {
    Object.assign(this.before, this.pose);
    this.simulation.step(input, this.pose);
    this.ticks++;
    const f = this.pose;
    const landing = f.mode === "parked" && this.before.mode === "approach";
    const change = f.impact - this.before.impact;
    if (landing || (change > .13 && f.clearance < 1.1))
      this.landingSpring.impulse(landing ? -.68 : -Math.min(1.35, change));
    this.landingSpring.step(dt);
    if (this.options.effects) {
      this.wake.update(dt, f, floor, .43, .16);
      this.particles.step(dt, f.x, f.y, f.z, f.speed, this.wake);
      this.historyTime += dt;
      if (this.historyTime + 1e-8 >= (this.small ? 3 : 2) * dt) this.updateField();
    }
    if (f.mode !== this.before.mode)
      this.status = this.before.mode === "approach" && f.mode === "flight" ? "进近已中止" : "";
  }

  advance(ticks: number, input: FlightInput | null = null) {
    if (!Number.isInteger(ticks) || ticks < 0 || ticks > 1800) throw new RangeError("Use 0–1800 fixed ticks per call");
    this.clock.reset();
    const control = input ?? this.readInput();
    for (let i = 0; i < ticks; i++) {
      this.step(control);
      this.cameraFrame(dt, 1);
    }
    this.draw(0, false, true);
    return this.snapshot();
  }

  private updateField() {
    const f = this.pose, a = this.landscape.interaction;
    const amplitude = f.speed * .012 * (1 - Math.min(1, f.clearance / 4.8));
    const before = Math.hypot(f.x - this.trailX, f.z - this.trailZ) > 7;
    a.add(before ? f.x : this.trailX, before ? f.z : this.trailZ, f.x, f.z,
      Math.sin(f.yaw), -Math.cos(f.yaw), 1.1, amplitude);
    this.wake.visitGround(this.writeWake);
    a.update(this.renderer, f.x, f.z, Math.min(.12, this.historyTime));
    this.trailX = f.x; this.trailZ = f.z;
    this.historyTime = 0;
  }

  private size(force: boolean) {
    const width = this.host.clientWidth, height = this.host.clientHeight;
    if (!width || !height) return false;
    const resolution = this.options.autoScale ? this.resolution.scale : 1;
    if (!force && this.cssWidth === width && this.cssHeight === height && resolution === this.pixels) return true;
    this.cssWidth = width; this.cssHeight = height; this.pixels = resolution;
    this.dirty = true;
    const dpr = Math.min(devicePixelRatio, this.small ? 1.25 : 1.6) * resolution;
    const w = Math.max(1, Math.round(width * dpr)), h = Math.max(1, Math.round(height * dpr));
    this.renderer.setSize(w, h, false);
    this.layers?.setSize(w, h);
    this.camera.aspect = width / height;
    this.renderedSize = w * h;
    return true;
  }

  private showStatus() {
    const f = this.pose;
    const mode = f.mode === "parked" ? "已停靠" : f.mode === "approach" ? "自动进近" : f.pullUp > .1 ? "拉起辅助" : "飞行";
    const value = [mode, Math.round(f.speed * 3.6) + " km/h", f.clearance.toFixed(1) + " m",
      "风能 " + Math.round(f.energy * 100) + "%", this.status].filter(Boolean).join(" · ");
    if (value !== this.readout.value) this.readout.value = value;
  }

  private cameraFrame(delta: number, alpha: number) {
    const f = this.pose, b = this.before, r = this.renderPose;
    r.x = b.x + (f.x - b.x) * alpha;
    r.y = b.y + (f.y - b.y) * alpha;
    r.z = b.z + (f.z - b.z) * alpha;
    r.yaw = b.yaw + angleDelta(b.yaw, f.yaw) * alpha;
    r.pitch = b.pitch + (f.pitch - b.pitch) * alpha;
    r.roll = b.roll + (f.roll - b.roll) * alpha;
    r.speed = b.speed + (f.speed - b.speed) * alpha;
    const c = this.chase.update(r, delta);
    this.glider.position.set(r.x, r.y + this.landingSpring.position, r.z);
    this.attitude.set(r.pitch, -r.yaw, -r.roll, "YXZ");
    this.glider.quaternion.setFromEuler(this.attitude);
    const cam = this.camera;
    cam.position.set(c.position.x, c.position.y, c.position.z);
    cam.lookAt(this.gaze.set(c.focus.x, c.focus.y, c.focus.z));
    cam.rotateZ(c.roll);
    const target = f.mode === "parked" ? 1 : f.mode === "approach" ? 1 - smoothstep(4, 12, f.remaining) : 0;
    this.orbitBlend += (target - this.orbitBlend) * -Math.expm1(-2.6 * delta);
    if (this.orbitBlend > .001) {
      const azimuth = .85 + (this.ticks * dt * .16) % (Math.PI * 2) + this.chase.orbit;
      const orbit = this.orbit, focus = this.gaze.set(r.x, r.y + .4, r.z);
      orbit.position.set(r.x + Math.sin(azimuth) * 6.4, r.y + 2.8, r.z + Math.cos(azimuth) * 6.4);
      orbit.position.lerpVectors(focus, orbit.position, cameraFit(focus, orbit.position));
      orbit.lookAt(focus);
      const blend = smoothstep(0, 1, this.orbitBlend);
      cam.position.lerp(orbit.position, blend);
      cam.position.lerpVectors(focus, cam.position, cameraFit(focus, cam.position));
      cam.quaternion.slerp(orbit.quaternion, blend);
      cam.fov = c.fov + (46 - c.fov) * blend;
    } else cam.fov = c.fov;
    cam.updateProjectionMatrix();
  }

  draw(wall: number, playing: boolean, force = false) {
    if (this.renderer.getContext().isContextLost() || !this.size(false)) return false;
    if (!force && !playing && !this.dirty && this.atmosphere >= 0 && !this.landscape.clouds.busy && this.cloudBlend >= 1) return false;
    this.renderer.info.reset();
    const changed = playing && this.options.autoScale && this.resolution.observe(wall * 1000);
    if (changed) this.size(true);
    if (playing) {
      this.clock.advance(wall * 1000, this.frame);
      this.lostSteps += this.frame.droppedSteps;
      const input = this.readInput();
      for (let i = 0; i < this.frame.steps; i++) this.step(input);
    }
    const seconds = this.ticks * dt, daylight = .16 + .84 * this.skyClock.daylight;
    const { clouds, skyDome, terrain, plants, flow } = this.landscape;
    const uSky = skyDome.material.uniforms;
    if (this.cloudBlend >= 1 && (this.atmosphere < 0 || (seconds - this.atmosphere >= 28 && !clouds.busy))) {
      clouds.begin({ phase: seconds * .035, density: .62, light: daylight });
      this.atmosphere = seconds;
    }
    if (clouds.busy) clouds.step(this.renderer, this.small ? 1 : 3);
    if (clouds.texture && clouds.texture !== uSky.uCloud.value) {
      uSky.uOldCloud.value = uSky.uCloud.value;
      uSky.uCloud.value = clouds.texture;
      this.cloudBlend = 0;
    }
    this.cloudBlend = Math.min(1, this.cloudBlend + Math.min(.08, wall) * 1.8);
    uSky.uCloudReady.value = Number(!!clouds.texture);
    uSky.uHasOld.value = Number(!!uSky.uOldCloud.value);
    uSky.uCloudMix.value = smoothstep(0, 1, this.cloudBlend);
    uSky.uDay.value = daylight;
    uSky.uDrift.value = seconds * .0018;
    plants.material.uniforms.uTime.value = flow.material.uniforms.uTime.value = seconds;
    plants.material.uniforms.uDay.value = flow.material.uniforms.uDay.value = daylight;
    if (!playing && this.orbitChanged) this.chase.reset();
    this.orbitChanged = false;
    const delta = playing ? Math.min(.08, wall) : 0;
    this.cameraFrame(delta, playing ? this.frame.alpha : 1);
    skyDome.position.copy(this.camera.position);
    if (this.landscape.stock.consumeDirty()) this.landscape.stockMap.needsUpdate = true;
    terrain.update(this.camera);
    this.renderScene(false);
    if (force || this.ticks % 8 === 0) this.showStatus();
    this.dirty = false;
    return true;
  }

  private renderScene(redraw: boolean) {
    if (this.options.blur) {
      if (this.backdrop.parent !== this.world) {
        this.world.add(this.backdrop);
        this.sharp.add(this.subject);
      }
      if (!this.layers) {
        this.layers = new LayeredRenderer();
        this.layers.setSize(this.canvas.width, this.canvas.height);
      }
      this.layers.render(this.renderer, this.world, this.sharp, this.camera, this.options.motion ? .45 : 0, redraw);
    } else {
      if (this.backdrop.parent !== this.scene) this.scene.add(this.backdrop, this.subject);
      this.renderer.setRenderTarget(null);
      this.renderer.clear();
      this.renderer.render(this.scene, this.camera);
    }
  }

  capture() {
    this.renderer.info.reset();
    this.renderScene(true);
    return this.canvas.toDataURL("image/png");
  }

  snapshot() {
    return {
      pose: { ...this.pose }, options: { ...this.options }, ticks: this.ticks, droppedSteps: this.lostSteps,
      scale: this.pixels, renderPixels: this.renderedSize, camera: {
        position: this.camera.position.toArray(), fov: this.camera.fov,
      }, metrics: {
        tiles: this.landscape.terrain.count, terrainTriangles: this.landscape.terrain.triangles,
        heightBytes: this.landscape.terrain.heightBytes, packedBytes: this.landscape.packedBytes,
        wakeStations: this.wake.size, interactionBytes: this.landscape.interaction.bytes,
        cloudProgress: this.landscape.clouds.progress, drawCalls: this.renderer.info.render.calls,
        geometries: this.renderer.info.memory.geometries, textures: this.renderer.info.memory.textures,
      },
    };
  }

  dispose() {
    this.layers?.dispose();
    this.scope.dispose();
    this.renderer.forceContextLoss();
  }
}
