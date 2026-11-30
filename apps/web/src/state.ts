import type { Prediction } from "./prediction";
import { jumpMs } from "./locomotion";
import type { MountainRange } from "./mountains";
import content from "../../../content/field.json";
type Prop = [string, number, number, number, number];
export type MapDef = {
  name: string;
  rule: string;
  spawn: number[];
  gate: number[];
  guide?: number[];
  beast?: number[];
  mountains?: MountainRange;
  waterfall?: {
    z: number;
    height: number;
    width: number;
    feedX: number;
    feedZ: number;
  };
  props: Prop[];
};
export const field = {
  ...content,
  maps: content.maps.map((map): MapDef => ({
    ...map,
    props: map.props as Prop[],
  })),
};
export const SLOT_COUNT = 16;
export type Actor = {
  id: number;
  active: boolean;
  x: number;
  y: number;
  fromX: number;
  fromY: number;
  face: number;
  hp: number;
  phase: number;
  swing: number;
  hurt: number;
  down: number;
  swingAt: number;
  hurtAt: number;
  male: boolean;
  jumpAt: number;
  jumpBucket: number;
  vx: number;
  vz: number;
};
function slot(id: number): Actor {
  return {
    id,
    active: false,
    x: 0,
    y: 0,
    fromX: 0,
    fromY: 0,
    face: 1,
    hp: 5,
    phase: 0,
    swing: 0,
    hurt: 0,
    down: 0,
    swingAt: -1000,
    hurtAt: -1000,
    male: false,
    jumpAt: -Infinity,
    jumpBucket: 0,
    vx: 0,
    vz: 0,
  };
}
export class Scene {
  readonly actors = Array.from({ length: SLOT_COUNT }, (_, i) => slot(i));
  map = 0;
  own = 0;
  count = 0;
  beast = 0;
  windup = 0;
  ready = false;
  last = 0;
  period = 100;
  prediction?: Prediction;
  displayX = 0;
  displayY = 0;
  sampleLocal(now: number, fraction: number, dt: number) {
    const q = this.prediction,
      p = this.player;
    if (q) {
      const decay = Math.exp(-dt * 18);
      q.offsetX *= decay;
      q.offsetY *= decay;
      this.displayX =
        (q.previousX + (q.x - q.previousX) * fraction + q.offsetX) / 64;
      this.displayY =
        (q.previousY + (q.y - q.previousY) * fraction + q.offsetY) / 64;
    } else {
      const blend = this.alpha(now);
      this.displayX = p.fromX + (p.x - p.fromX) * blend;
      this.displayY = p.fromY + (p.y - p.fromY) * blend;
    }
  }
  get player() {
    return this.actors[this.own];
  }
  alpha(now: number) {
    return Math.min(1, Math.max(0, (now - this.last) / this.period));
  }
  accept(bytes: Uint8Array, now: number, period: number) {
    if (
      bytes.length < 6 ||
      bytes[0] !== 1 ||
      bytes[1] >= SLOT_COUNT ||
      bytes[2] > 1 ||
      bytes[3] > SLOT_COUNT ||
      bytes.length !== 6 + bytes[3] * 12
    )
      throw Error("快照格式不符");
    const warp = !this.ready || bytes[2] !== this.map;
    const blend = this.alpha(now);
    this.map = bytes[2];
    this.own = bytes[1];
    this.count = bytes[3];
    this.beast = bytes[4];
    this.windup = bytes[5];
    let mask = 0;
    for (let i = 6; i < bytes.length; i += 12) {
      const id = bytes[i];
      if (id >= SLOT_COUNT || mask & (1 << id)) throw Error("角色槽无效");
      mask |= 1 << id;
      const p = this.actors[id],
        x = (bytes[i + 1] + 256 * bytes[i + 2]) / 16,
        y = (bytes[i + 3] + 256 * bytes[i + 4]) / 16;
      const reset = warp || !p.active;
      p.vx = reset ? 0 : ((x - p.x) * 1000) / period;
      p.vz = reset ? 0 : ((y - p.y) * 1000) / period;
      const motion = bytes[i + 10],
        bucket = (motion >> 4) & 7;
      p.male = !!(motion & 128);
      if (reset || bytes[i + 11]) p.jumpAt = -Infinity;
      // A late join starts at the current airborne phase. Existing viewers
      // interpolate the entire arc from a single anchor at render frequency.
      if (
        bucket &&
        (reset || bucket > p.jumpBucket) &&
        !(id === this.own && !reset && now - p.jumpAt < jumpMs && !p.jumpBucket)
      )
        p.jumpAt = now - (7 - bucket) * 100;
      p.jumpBucket = bucket;
      p.fromX = reset ? x : p.fromX + (p.x - p.fromX) * blend;
      p.fromY = reset ? y : p.fromY + (p.y - p.fromY) * blend;
      if (!reset && p.swing !== bytes[i + 8]) p.swingAt = now;
      if (!reset && p.hurt !== bytes[i + 9]) p.hurtAt = now;
      if (reset) {
        p.swingAt = -1000;
        p.hurtAt = -1000;
      }
      p.active = true;
      p.x = x;
      p.y = y;
      p.hp = bytes[i + 5];
      p.phase = bytes[i + 6];
      p.face = bytes[i + 7] === 255 ? -1 : 1;
      p.swing = bytes[i + 8];
      p.hurt = bytes[i + 9];
      p.down = bytes[i + 11];
    }
    for (let i = 0; i < SLOT_COUNT; i++)
      this.actors[i].active = !!(mask & (1 << i));
    if (!this.player.active) throw Error("缺少本地角色快照");
    this.period = period;
    this.last = now;
    this.ready = true;
  }
}
export function nearby(a: Actor, point: number[] | undefined, r: number) {
  return !!point && (a.x - point[0]) ** 2 + (a.y - point[1]) ** 2 <= r * r;
}
export class Samples {
  readonly ms = new Float32Array(240);
  readonly draw = new Float32Array(240);
  cursor = 0;
  n = 0;
  dropped = 0;
  fps: number | null = null;
  private renderedFrames = 0;
  private elapsed = 0;

  resetRate() {
    this.fps = null;
    this.renderedFrames = this.elapsed = 0;
  }

  push(frame: number, draw: number, rendered: boolean) {
    this.ms[this.cursor] = frame;
    this.draw[this.cursor] = draw;
    this.cursor = (this.cursor + 1) % 240;
    this.n = Math.min(240, this.n + 1);
    this.elapsed += frame;
    this.renderedFrames += Number(rendered);
    if (this.elapsed < 500) return false;
    this.fps = Math.round((this.renderedFrames * 1000) / this.elapsed);
    this.renderedFrames = this.elapsed = 0;
    return true;
  }
  report() {
    const p = (a: Float32Array) => {
      if (!this.n) return 0;
      const sorted = a.slice(0, this.n).sort();
      return +sorted[Math.ceil(this.n * 0.95) - 1].toFixed(2);
    };
    return {
      samples: this.n,
      fps: this.fps,
      frameP95Ms: p(this.ms),
      drawP95Ms: p(this.draw),
      discardedSteps: this.dropped,
    };
  }
}
