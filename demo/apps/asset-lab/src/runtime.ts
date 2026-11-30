import { Effects, effectLabels, type Effect } from "../../web/src/demo-controls";
import { HDRenderer } from "../../web/src/hd-renderer";
import { Scene } from "../../web/src/state";
import { springSite, stream } from "../../web/src/stream";
import { daySeconds, WorldClock } from "../../web/src/world-clock";
import { checked, choice, range, type Sample, type Values } from "./contracts";

const fall = springSite(1);
const presets = {
  forest: { name: "林驿 · 林间日光", map: 0, x: 314, z: 181, hour: 9.5, pitch: 0.13, yaw: 0.18 },
  night: { name: "林驿 · 夜景与灯火", map: 0, x: 323, z: 175, hour: 22.2, pitch: 0.06, yaw: 0.12 },
  sky: { name: "林驿 · 云海与星空", map: 0, x: 337, z: 232, hour: 17.8, pitch: -0.56, yaw: 0.42 },
  water: { name: "雾鹿林地 · 瀑布与溪流", map: 1, x: fall.x, z: fall.z + 8, hour: 13.2, pitch: -0.1, yaw: 0.1 },
  mountain: { name: "雾鹿林地 · 断崖与远山", map: 1, x: 430, z: 138, hour: 8.8, pitch: -0.31, yaw: -0.26 },
} as const;
type Preset = keyof typeof presets;
export const sceneOptions = [
  choice("preset", "观察点", "forest", Object.fromEntries(Object.entries(presets).map(([key, value]) => [key, value.name]))),
  range("hour", "世界时刻", 9.5, 0, 24, 0.05),
  range("rate", "昼夜倍率", 4, 0, 64, 0.25),
] as const;
export { effectLabels };

export class RuntimeLab {
  readonly canvas: HTMLCanvasElement;
  private readonly renderer: HDRenderer;
  private readonly clock = new WorldClock();
  private readonly state = new Scene();
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private preset: Preset = "forest";
  private rate = 4;
  private anchorHour = 9.5;
  private anchorSeconds = 0;
  private pending: "flame" | "ripple" | undefined;
  private dirty = true;
  private cameraMotion = 0;
  private previousSeconds = 0;

  constructor(host: HTMLElement) {
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-label", "可旋转的场景实验视口");
    const context = canvas.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "high-performance" });
    if (!context) throw Error("场景实验无法建立 WebGL2 上下文");
    this.canvas = canvas;
    this.renderer = new HDRenderer(canvas, context);
    host.replaceChildren(canvas);
    const observer = new ResizeObserver(() => { this.renderer.resize(); this.dirty = true; });
    observer.observe(canvas);
    this.clock.reset(0);
    this.state.ready = true;
    this.state.count = 1;
    this.state.player.active = true;
    this.configure({ preset: "forest" }, 0);
    canvas.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || this.pointers.size >= 2) return;
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener("pointermove", (e) => {
      const before = this.pointers.get(e.pointerId);
      if (!before) return;
      if (this.pointers.size === 1)
        this.renderer.orbit((before.x - e.clientX) * 0.008, (e.clientY - before.y) / Math.max(1, canvas.clientHeight) * Math.PI);
      else {
        for (const [id, other] of this.pointers) {
          if (id === e.pointerId) continue;
          const from = Math.hypot(before.x - other.x, before.y - other.y);
          const to = Math.hypot(e.clientX - other.x, e.clientY - other.y);
          if (from > 1 && to > 1) this.renderer.magnify(Math.log(to / from));
        }
      }
      before.x = e.clientX;
      before.y = e.clientY;
      this.cameraMotion = 0.65;
    });
    for (const event of ["pointerup", "pointercancel", "lostpointercapture"] as const)
      canvas.addEventListener(event, (e) => this.pointers.delete(e.pointerId));
    canvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      this.renderer.magnify(-e.deltaY * 0.001);
      this.dirty = true;
    }, { passive: false });
  }

  private hour(seconds: number) {
    return ((this.anchorHour + (seconds - this.anchorSeconds) * 24 / daySeconds * this.rate) % 24 + 24) % 24;
  }

  configure(patch: Values, seconds: number) {
    const settings = checked(sceneOptions, patch);
    if (Object.keys(settings).length === 0) return;
    let hour = this.hour(seconds);
    if (settings.preset !== undefined) {
      this.preset = settings.preset as Preset;
      const { x, z, map, hour: defaultHour } = presets[this.preset];
      hour = defaultHour;
      const { player } = this.state;
      this.state.displayX = player.fromX = player.x = x;
      this.state.displayY = player.fromY = player.y = z;
      this.state.map = map;
      this.renderer.waterMotion.clear();
      this.pending = undefined;
      this.home();
    }
    this.anchorHour = Number(settings.hour ?? hour);
    this.anchorSeconds = seconds;
    if (typeof settings.rate === "number") this.rate = settings.rate;
    this.dirty = true;
    this.renderer.refreshLighting();
  }

  effect(key: Effect, value: number) {
    this.renderer.effects.set(key, value);
    this.renderer.refreshLighting();
    this.dirty = true;
  }

  home() {
    const { pitch, yaw } = presets[this.preset];
    this.renderer.north();
    this.renderer.orbit(yaw, pitch - 0.31);
    this.cameraMotion = 0.65;
  }

  trigger(event: "flame" | "ripple") {
    if (event !== "flame" && event !== "ripple") throw new RangeError(`Unknown scene event: ${String(event)}`);
    this.pending = event;
    this.dirty = true;
  }

  reset() {
    const { values } = new Effects();
    Object.assign(this.renderer.effects.values, values);
    this.configure({ preset: "forest", rate: 4 }, 0);
  }

  draw({ seconds, dt, reset }: Sample, wallDelta: number, force = false) {
    reset ||= seconds < this.previousSeconds;
    if (!force && !reset && !this.dirty && dt === 0 && this.cameraMotion <= 0) return false;
    this.dirty = false;
    this.previousSeconds = seconds;
    const now = seconds * 1000;
    this.clock.sample(now);
    this.clock.setTime({ hour: this.hour(seconds), rate: this.rate });
    if (reset) {
      this.renderer.waterMotion.clear();
      this.renderer.previewFlame(-Infinity);
      this.renderer.refreshLighting();
    } else if (force || dt === 0) this.renderer.resize();
    this.cameraMotion -= wallDelta;
    const drawn = this.renderer.draw(this.state, now, dt || Math.min(1 / 30, wallDelta), this.clock);
    if (!this.pending) return drawn;
    if (this.pending === "flame") this.renderer.previewFlame(now - 112);
    else {
      const z = this.preset === "water" ? fall.z + 6 : this.state.displayY + 16;
      this.renderer.waterMotion.impact(stream(z), z, seconds - 0.18, 1.7);
      this.renderer.resize();
    }
    this.pending = undefined;
    return this.renderer.draw(this.state, now, 0, this.clock);
  }

  snapshot() {
    return {
      preset: this.preset, map: this.state.map,
      clock: this.clock.snapshot(), effects: { ...this.renderer.effects.values },
      camera: { yaw: this.renderer.yaw, pitch: this.renderer.viewPitch },
      light: this.renderer.forestLighting, splats: this.renderer.splatCount,
      gaussianBytes: this.renderer.gaussianBytes, fireflies: this.renderer.fireflyCount,
      flameSprites: this.renderer.flameCount, ripples: this.renderer.waterMotion.count,
      mountainTriangles: this.renderer.mountainTriangles,
      gpu: this.renderer.gpuResources, size: this.renderer.size,
    };
  }
}
