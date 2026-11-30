import { SceneSlot, type ResourceScope } from "@game-engine/web";
import { shaftDaylight, type WorldClock } from "./world-clock";
import { Effects } from "./demo-controls";
import { Atlas, groundChunk } from "./art";
import { Scene, field, Actor } from "./state";
import {
  paintHero,
  poseAt,
  heroSheet,
  localSkin,
  localProfile,
  baseSkin,
} from "./hero";
import { WALK, RUN, JUMP } from "./hero-rig";
import {
  jumpProgress,
  jumpLift,
  cycleDistance,
  maxGaitDelta,
  smooth,
} from "./locomotion";
import { fireflySwarm } from "./fireflies";
import { burstScale, paintFlame } from "./flame";
import { stream, inStream, onBridge, springSite } from "./stream";
import { WaterMotion, rippleLife } from "./water-motion";
import { SLOT_COUNT } from "./state";
import { treeSites, treeSize, treeSpecies } from "./botany";
type Item = { key: string; x: number; y: number; sx?: number; sy?: number };
const CHUNK = 128;
export class Renderer {
  readonly effects = new Effects();
  readonly atlas = new Atlas();
  plantAtlas() {
    return this.atlas;
  }
  readonly g: CanvasRenderingContext2D;
  private readonly shadowSprites = new Map<string, HTMLCanvasElement>();
  private readonly shaftStamp: HTMLCanvasElement;
  private chunks = new Map<number, HTMLCanvasElement>();
  private items: Item[] = [];
  private order: Actor[] = [];
  private readonly mapScene = new SceneSlot<number>();
  readonly waterMotion = new WaterMotion(SLOT_COUNT);
  private session?: Scene;
  private tracks = Array.from({ length: SLOT_COUNT }, () => ({
    x: NaN,
    y: 0,
    cycle: 0,
  }));
  private cx = 0;
  private cy = 0;
  private swarm: ReturnType<typeof fireflySwarm> = [];
  private previewAt = -Infinity;
  fireflyCount = 0;
  previewFlame() {
    this.previewAt = performance.now();
  }
  get cachedChunks() {
    return this.chunks.size;
  }
  constructor(readonly canvas: HTMLCanvasElement) {
    this.g = canvas.getContext("2d", { alpha: false })!;
    const stamp = document.createElement("canvas");
    stamp.width = 24;
    stamp.height = 48;
    const ink = stamp.getContext("2d")!;
    ink.scale(stamp.width / 2, stamp.height / 2);
    const glow = ink.createRadialGradient(1, 1, 0, 1, 1, 1);
    glow.addColorStop(0, "#ffdfab");
    glow.addColorStop(0.5, "#ffdfab80");
    glow.addColorStop(1, "#ffdfab00");
    ink.fillStyle = glow;
    ink.fillRect(0, 0, 2, 2);
    this.shaftStamp = stamp;
  }
  resize() {
    const w = this.canvas.clientWidth,
      h = this.canvas.clientHeight;
    const scale = Math.max(w / 470, h / 298, 1.55);
    this.canvas.width = Math.max(1, Math.round(w / scale));
    this.canvas.height = Math.max(1, Math.round(h / scale));
    this.g.imageSmoothingEnabled = false;
  }
  private prepare(map: number, scope: ResourceScope) {
    scope.defer(() => {
      this.chunks.clear();
      this.items.length = this.swarm.length = 0;
    });
    this.swarm = fireflySwarm(map);
    this.previewAt = -Infinity;
    const def = field.maps[map],
      items = this.items;
    for (const [key, x, y] of def.props)
      items.push({ key: key === "cliff" ? "ruin" : key, x, y });
    for (const [x, y, base, id, growth] of treeSites[map]) {
      const species = treeSpecies[id],
        size = treeSize(base, growth, species);
      items.push({
        key: id,
        x,
        y,
        sx: (Math.max(1, base / 48) * size.crown) / (base * species.crown),
        sy: (Math.max(1, base / 48) * growth) / 100,
      });
    }
    items.push({ key: "gate", x: def.gate[0], y: def.gate[1] });
    if (def.guide)
      items.push({ key: "guide", x: def.guide[0], y: def.guide[1] });
    items.sort((a, b) => a.y - b.y || a.x - b.x);
  }
  private label(x: number, y: number, text: string, accent: string) {
    const g = this.g;
    g.font = "8px sans-serif";
    const w = Math.ceil(g.measureText(text).width);
    g.fillStyle = "#1f342b";
    g.fillRect(Math.round(x - w / 2) - 3, y - 8, w + 6, 11);
    g.fillStyle = accent;
    g.textAlign = "center";
    g.fillText(text, x, y);
  }
  private player(
    p: Actor,
    x: number,
    y: number,
    t: number,
    own: boolean,
    seconds: number,
  ) {
    const track = this.tracks[p.id];
    const distance = Math.hypot(x - track.x, y - track.y);
    track.x = x;
    track.y = y;
    x = Math.round(x);
    y = Math.round(y);
    const g = this.g;
    g.fillStyle = "#425845";
    g.beginPath();
    g.ellipse(x, y + 1, 7, 2, 0, 0, Math.PI * 2);
    g.fill();
    if (own) {
      g.strokeStyle = "#eade9c";
      g.beginPath();
      g.ellipse(x, y + 1, 9, 3, 0, 0, Math.PI * 2);
      g.stroke();
    }
    const speed =
      t - this.session!.last < this.session!.period
        ? Math.hypot(p.vx, p.vz)
        : 0;
    const moving = speed > 2,
      profile = own ? localProfile : p.male ? "male" : "female";
    const jump = p.down ? 1 : jumpProgress(t, p.jumpAt);
    const run = smooth(0.49, 0.82, speed / 84);
    if (!Number.isFinite(distance) || distance > maxGaitDelta || p.down)
      track.cycle = 0;
    else if (jump >= 1)
      track.cycle =
        (track.cycle + distance / cycleDistance(profile, speed / 84, run)) % 1;
    const pose =
      jump < 1
        ? JUMP + Math.min(11, Math.floor(jump * 12))
        : moving && t - p.swingAt >= 250
          ? (run > 0.5 ? RUN : WALK) + Math.floor(track.cycle * 16)
          : poseAt(t, p.id, false, p.swingAt);
    paintHero(
      g,
      x,
      y - jumpLift(jump),
      29,
      moving ? 2 : 0,
      pose,
      moving && p.face < 0,
      own ? localSkin : baseSkin(p.male),
      profile,
    );
    if (p.phase === 3) {
      g.strokeStyle = "#f1c656";
      g.beginPath();
      g.ellipse(x, y - 4, 11, 3, 0, 0, Math.PI * 2);
      g.stroke();
    }
    const elapsed = t - p.swingAt;
    const age =
      (t -
        Math.max(
          own ? this.previewAt : -Infinity,
          this.mapScene.key && p.phase === 3 ? p.swingAt : -Infinity,
        )) /
      1000;
    if (!p.down)
      paintFlame(
        g,
        x + p.face * (6 + Math.min(1, age * 3) * 8),
        y - 4,
        seconds,
        0.88 * burstScale(age) * this.effects.values.flames,
      );
    if (elapsed >= 0 && elapsed < 220) {
      const u = elapsed / 220,
        center = p.face < 0 ? Math.PI : 0;
      g.lineWidth = 3;
      g.strokeStyle = u < 0.4 ? "#fff0b8" : "#d7b174";
      g.beginPath();
      g.arc(
        x,
        y - 8,
        9 + 12 * (1 - (1 - u) ** 3),
        center - 0.95,
        center - 0.9 + 2 * (1 - u * 0.3),
      );
      g.stroke();
      g.lineWidth = 1;
    }
    if (t - p.hurtAt < 180) {
      g.fillStyle = "#fb8e67";
      g.fillRect(x - 3, y - 23, 6, 2);
    }
    if (!own) this.label(x, y - 24, "魂师 " + (p.id + 1), "#dddfba");
  }
  draw(s: Scene, t: number, dt: number, clock: WorldClock) {
    const map = s.map,
      def = field.maps[map],
      switched = map !== this.mapScene.key;
    if (switched) this.mapScene.enter(map, (scope) => this.prepare(map, scope));
    if (switched || this.session !== s) {
      this.waterMotion.clear();
      for (const track of this.tracks) track.x = NaN;
      this.session = s;
    }
    const g = this.g,
      w = this.canvas.width,
      h = this.canvas.height,
      a = s.alpha(t),
      p = s.player;
    const lerp = (from: number, to: number) => from + (to - from) * a;
    const px = s.ready ? s.displayX : def.spawn[0],
      py = s.ready ? s.displayY : def.spawn[1];
    const targetX = Math.max(0, Math.min(field.width - w, px - w * 0.5)),
      targetY = Math.max(0, Math.min(field.height - h, py - h * 0.56));
    const ease = switched ? 1 : -Math.expm1(-dt * 12);
    this.cx += (targetX - this.cx) * ease;
    this.cy += (targetY - this.cy) * ease;
    const left = Math.round(this.cx),
      top = Math.round(this.cy);
    g.setTransform(1, 0, 0, 1, -left, -top);
    g.fillStyle = "#516d4b";
    g.fillRect(left, top, w, h);
    for (let y = (top / CHUNK) | 0; y <= (((top + h - 1) / CHUNK) | 0); y++)
      for (
        let x = (left / CHUNK) | 0;
        x <= (((left + w - 1) / CHUNK) | 0);
        x++
      ) {
        const key = x + y * 16;
        let tile = this.chunks.get(key);
        if (!tile) {
          tile = groundChunk(
            map,
            x * CHUNK,
            y * CHUNK,
            CHUNK,
            CHUNK,
            field.seed,
            this.atlas,
          );
          this.chunks.set(key, tile);
        }
        g.drawImage(tile, x * CHUNK, y * CHUNK);
      }
    const shadow = clock.shadowLevel * this.effects.values.treeShadows;
    if (shadow > 0.003) {
      const sun = clock.sun,
        denom = Math.sign(sun.y) * Math.max(0.3, Math.abs(sun.y));
      g.save();
      g.globalAlpha = Math.min(0.73, shadow * 0.76);
      for (const tree of this.items) {
        if (tree.sy === undefined || tree.sx === undefined) continue;
        const source = this.atlas.sprites.get(tree.key)!;
        const dx = (sun.x / denom) * tree.sy,
          dz = (sun.z / denom) * tree.sy;
        const span = source.img.width * tree.sx,
          dstX = tree.x - dx * source.oy,
          dstZ = tree.y - dz * source.oy;
        if (
          Math.max(tree.x, dstX) + span < left ||
          Math.min(tree.x, dstX) - span > left + w ||
          Math.max(tree.y, dstZ) + span < top ||
          Math.min(tree.y, dstZ) - span > top + h
        )
          continue;
        let stamp = this.shadowSprites.get(tree.key);
        if (!stamp) {
          stamp = document.createElement("canvas");
          stamp.width = source.img.width;
          stamp.height = source.img.height;
          const ink = stamp.getContext("2d")!;
          ink.drawImage(source.img, 0, 0);
          ink.globalCompositeOperation = "source-in";
          ink.fillStyle = "#243f43";
          ink.fillRect(0, 0, stamp.width, stamp.height);
          this.shadowSprites.set(tree.key, stamp);
        }
        const len = Math.hypot(dx, dz);
        g.save();
        g.translate(tree.x, tree.y);
        // Transverse crown width and projected height share the sprite's root pivot.
        g.transform((-dz / len) * tree.sx, (dx / len) * tree.sx, dx, dz, 0, 0);
        g.drawImage(stamp, -source.ox, -source.oy);
        g.restore();
      }
      g.restore();
    }
    const flow = this.effects.values.flow;
    if (flow > 0 && left + w > 400 && left < 487) {
      const drift = clock.seconds * 4.5,
        spacing = 11;
      const start = Math.floor((top - drift) / spacing);
      g.fillStyle = "#d5e7cb";
      for (let i = start; i <= start + Math.ceil(h / spacing); i++) {
        const y = i * spacing + drift,
          wave = Math.sin(i * 2.3 + clock.seconds * 0.8);
        g.globalAlpha = Math.min(1, flow * (0.26 + 0.15 * wave));
        g.fillRect(Math.round(stream(y) + wave * 4 - 2), Math.round(y), 4, 1);
      }
      g.globalAlpha = 1;
    }
    this.waterMotion.expire(clock.seconds);
    const rippleGain = this.effects.values.ripples;
    for (const actor of s.actors) {
      if (!actor.active) {
        this.waterMotion.retire(actor.id);
        this.tracks[actor.id].x = NaN;
        continue;
      }
      this.waterMotion.track(
        actor.id,
        actor === p ? px : lerp(actor.fromX, actor.x),
        actor === p ? py : lerp(actor.fromY, actor.y),
        clock.seconds,
        rippleGain > 0 && !actor.down,
      );
    }
    const ripples = this.waterMotion;
    for (let i = 0; rippleGain > 0 && i < ripples.count; i++) {
      const offset = i * 4,
        x = ripples.points[offset],
        z = ripples.points[offset + 1],
        age = clock.seconds - ripples.points[offset + 2];
      g.fillStyle = "#dce9cf";
      g.globalAlpha = Math.min(
        1,
        rippleGain * (1 - age / rippleLife) * ripples.points[offset + 3],
      );
      for (let k = 0; k < 20; k++) {
        const a = (Math.PI * k) / 10,
          xx = x + Math.cos(a) * age * 6.6,
          zz = z + Math.sin(a) * age * 6.6 + age * 1.35;
        if (inStream(xx, zz) && !onBridge(xx, zz))
          g.fillRect(Math.round(xx), Math.round(zz), 1, 1);
      }
    }
    g.globalAlpha = 1;
    const inflow = this.effects.values.inflow;
    if (inflow > 0) {
      const { x, z, side, feed, height, width } = springSite(map);
      const [dx, dz] = feed;
      g.strokeStyle = "#c3e2d3";
      g.globalAlpha = Math.min(1, inflow * 0.7);
      g.lineWidth = Math.max(1, width * 0.88);
      g.beginPath();
      g.moveTo(x + dx, z + dz - height * 0.7);
      g.quadraticCurveTo(x + dx * 0.22, z + dz * 0.6 - height * 0.55, x, z);
      g.stroke();
      g.lineWidth = 1;
      const pulse = (clock.seconds * 4) % 7;
      g.beginPath();
      g.moveTo(x - width * 0.7, z + pulse);
      g.lineTo(x + width * 0.7 - side * pulse * 0.5, z + pulse + 2);
      g.stroke();
      g.globalAlpha = 1;
    }
    const beast = def.beast,
      by = beast?.[1] ?? Infinity;
    const drawBeast = () => {
      if (!beast) return;
      const [x, y] = beast;
      if (s.windup) {
        g.strokeStyle = "#c06b4c";
        g.fillStyle = "#bb68413b";
        g.beginPath();
        g.ellipse(x, y, 48, 48, 0, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      }
      if (s.beast) {
        this.atlas.draw(g, "beast", x, y);
        g.fillStyle = "#4d4336";
        g.fillRect(x - 9, y - 22, 18, 2);
        g.fillStyle = "#d89c74";
        g.fillRect(x - 9, y - 22, (18 * s.beast) / 5, 2);
      }
      if (p.phase === 2) {
        g.strokeStyle = "#f6d474";
        g.lineWidth = 2;
        g.beginPath();
        g.ellipse(x, y - 5, 12, 4, 0, 0, Math.PI * 2);
        g.stroke();
        g.lineWidth = 1;
      }
    };
    this.order.length = 0;
    for (const actor of s.actors) if (actor.active) this.order.push(actor);
    const displayY = (a: Actor) => (a === p ? py : lerp(a.fromY, a.y));
    this.order.sort((u, v) => displayY(u) - displayY(v) || u.id - v.id);
    const shafts = shaftDaylight(clock, this.effects.values.sunShafts);
    const invAltitude = 1 / Math.max(0.065, clock.sun.y);
    let i = 0,
      j = 0,
      beastDrawn = !beast;
    while (i < this.items.length || j < this.order.length || !beastDrawn) {
      const obj = this.items[i],
        hero = this.order[j],
        hy = hero ? displayY(hero) : Infinity,
        oy = obj?.y ?? Infinity;
      if (!beastDrawn && by <= Math.min(hy, oy)) {
        drawBeast();
        beastDrawn = true;
        continue;
      }
      if (hero && hy < oy) {
        this.player(
          hero,
          hero === p ? px : lerp(hero.fromX, hero.x),
          hy,
          t,
          hero.id === s.own,
          clock.seconds,
        );
        j++;
        continue;
      }
      if (!obj) break;
      i++;
      if (shafts > 0.002 && obj.sx && obj.sy) {
        const sprite = this.atlas.sprites.get(obj.key)!;
        const height = obj.sy * sprite.oy * 0.74;
        const travel = Math.min(90, height * invAltitude);
        const dx = -clock.sun.x * travel,
          dy = height - clock.sun.z * travel;
        const side = Math.round(obj.x + obj.y) % 2 ? 1 : -1;
        const x = obj.x + sprite.img.width * obj.sx * 0.36 * side,
          y = obj.y - height;
        const width = Math.min(9, height * 0.14);
        if (
          Math.max(x, x + dx) + width >= left &&
          Math.min(x, x + dx) - width <= left + w &&
          Math.max(y, y + dy) + width >= top &&
          Math.min(y, y + dy) - width <= top + h
        ) {
          const length = Math.hypot(dx, dy);
          g.save();
          g.globalCompositeOperation = "lighter";
          g.globalAlpha = 0.17 * shafts;
          g.translate(x, y);
          g.transform(dy / length, -dx / length, dx, dy, 0, 0);
          g.drawImage(this.shaftStamp, -width, 0, 2 * width, 1);
          g.restore();
        }
      }
      if (
        obj.x < left - 64 * (obj.sx ?? 1) ||
        obj.x > left + w + 64 * (obj.sx ?? 1) ||
        obj.y < top - 3 ||
        obj.y > top + h + 90 * (obj.sy ?? 1)
      )
        continue;
      if (obj.sx && obj.sy && this.effects.values.wind > 0) {
        const sprite = this.atlas.sprites.get(obj.key)!;
        const phase = clock.seconds * 1.65 + obj.x * 0.054 + obj.y * 0.031;
        const bend =
          (0.018 * Math.sin(phase) + 0.006 * Math.sin(2 * phase + obj.x)) *
          this.effects.values.wind;
        const split = Math.round(sprite.oy * 0.71);
        const left = Math.round(obj.x - sprite.ox * obj.sx),
          base = Math.round(obj.y + (split - sprite.oy) * obj.sy);
        g.save();
        g.translate(left, base);
        g.transform(obj.sx, 0, bend, obj.sy, 0, 0);
        g.drawImage(
          sprite.img,
          0,
          0,
          sprite.img.width,
          split,
          0,
          -split,
          sprite.img.width,
          split,
        );
        g.restore();
        g.drawImage(
          sprite.img,
          0,
          split,
          sprite.img.width,
          sprite.img.height - split,
          left,
          base,
          sprite.img.width * obj.sx,
          (sprite.img.height - split) * obj.sy,
        );
      } else this.atlas.draw(g, obj.key, obj.x, obj.y, false, obj.sx, obj.sy);
      if (obj.key === "fire")
        paintFlame(
          g,
          obj.x,
          obj.y - 2,
          clock.seconds,
          0.72 * Math.sqrt(this.effects.values.flames),
        );
      if (obj.key === "guide") {
        this.label(
          obj.x,
          obj.y - 25,
          "守林人",
          p.phase === 0 ? "#f4d083" : "#dedac2",
        );
      }
      if (obj.key === "gate")
        this.label(obj.x, obj.y - 39, map ? "林驿" : "入林", "#e2d497");
    }
    const night = 1 - clock.daylight;
    if (night > 0.005) {
      g.globalAlpha = night * 0.46;
      g.fillStyle = "#182740";
      g.fillRect(left, top, w, h);
    }
    const gain = night * this.effects.values.fireflies;
    this.fireflyCount = gain > 0.005 ? this.swarm.length : 0;
    for (let k = 0; k < this.fireflyCount; k++) {
      const { p, motion, c } = this.swarm[k],
        m = motion!;
      const phase = m.phase + clock.seconds * m.frequency;
      const x = p[0] + m.amplitude * Math.sin(phase);
      const y =
        p[2] -
        p[1] +
        m.amplitude *
          (0.55 * Math.cos(0.89 * phase) -
            0.35 * Math.sin(0.71 * phase + m.phase));
      if (x < left || x > left + w || y < top || y > top + h) continue;
      g.globalAlpha = Math.min(
        1,
        gain * (0.66 + 0.34 * Math.sin(1.8 * phase + m.phase)),
      );
      g.fillStyle = c;
      g.fillRect(x | 0, y | 0, 2, 1);
    }
    g.globalAlpha = 1;
    g.setTransform(1, 0, 0, 1, 0, 0);
    return true;
  }
  sheet() {
    return heroSheet(this.atlas);
  }
}
