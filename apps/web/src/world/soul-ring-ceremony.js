import * as T from "three";
import { createSoulRingPattern, SOUL_RING_MOTIFS, soulRingTipFraction } from "./soul-ring-pattern.js";

const TAU = Math.PI * 2;
const DROP_MS = 1_720;
const DROP_DELAY_MS = 80;
const HEAD_HEIGHT = 2.22;
const CHEST_HEIGHT = 1.29;
const FLOOR_HEIGHT = 0.075;
const FIRST_INNER_RADIUS = 0.342;
const RING_GAP = 0.014;

const YEARS = [
  { name: "十年 · 白", color: "#e6f5ff", secondary: "#ffffff", strength: 0.55, reach: 7, source: "common" },
  { name: "百年 · 黄", color: "#ffd65b", secondary: "#fff2b1", strength: 0.78, reach: 10, source: "common" },
  { name: "千年 · 紫", color: "#b16bff", secondary: "#ecd1ff", strength: 1.05, reach: 14, source: "common" },
  { name: "万年 · 黑", color: "#11121b", secondary: "#535971", lightColor: "#11121b", darkness: 1, strength: 1.85, reach: 18, source: "common" },
  { name: "十万年 · 红", color: "#ff3349", secondary: "#ffd5c9", strength: 3.6, reach: 34, source: "common" },
  { name: "约 40 万年 · 红金", color: "#ff6847", secondary: "#ffdb74", lightColor: "#ffc343", strength: 4.6, reach: 40, source: "project" },
  { name: "约 50 万年 · 橙红", color: "#ff5327", secondary: "#ffe071", strength: 5.4, reach: 45, source: "project" },
  { name: "约 70 万年 · 橙", color: "#ff9a32", secondary: "#fff0a9", strength: 6.2, reach: 50, source: "project" },
  { name: "约 90 万年 · 红蓝", color: "#f0365c", secondary: "#438eff", lightAccent: "#438eff", strength: 7.2, reach: 56, source: "project" },
];

function randomSource(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export function createSoulRingSeed() {
  const value = new Uint32Array(1);
  if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(value);
  else value[0] = Math.floor(Math.random() * 4294967296);
  return value[0];
}

export function createSoulRingSeeds() {
  const seeds = new Set();
  while (seeds.size < YEARS.length) seeds.add(createSoulRingSeed());
  return Array.from(seeds);
}

/** @param {readonly number[]} seeds */
export function generateSoulRingDesigns(seeds) {
  if (!Array.isArray(seeds) || seeds.length !== YEARS.length ||
      !Array.from(seeds).every((seed) => Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff))
    throw new RangeError("需要九枚魂环各自的种子，种子必须是 0–4294967295 的整数");
  let nextInner = FIRST_INNER_RADIUS;
  return YEARS.map((year, slot) => {
    const seed = seeds[slot];
    const random = randomSource(seed);
    const motifIndex = Math.floor(random() * SOUL_RING_MOTIFS.length);
    const accentIndex = (motifIndex + 1 + Math.floor(random() * (SOUL_RING_MOTIFS.length - 1))) % SOUL_RING_MOTIFS.length;
    const innerRadius = nextInner;
    const bandWidth = 0.14 + slot * 0.00625;
    const bandOuterRadius = innerRadius + bandWidth;
    nextInner = bandOuterRadius + RING_GAP;
    const sectors = [12, 16, 18, 20][Math.floor(random() * 4)];
    const phase = random() * TAU;
    const detail = random();
    const tipRadius = innerRadius + bandWidth * soulRingTipFraction(slot + 1, detail);
    return {
      seed,
      slot: slot + 1,
      year: year.name,
      source: year.source,
      color: year.color,
      secondary: year.secondary,
      glowStrength: year.strength,
      lightReach: year.reach,
      radius: innerRadius + bandWidth * 0.5,
      innerRadius, bandWidth, bandOuterRadius,
      tipRadius,
      outerRadius: tipRadius + 0.032,
      tipStyle: Math.floor(random() * 3),
      motifIndex, accentIndex,
      motifs: [SOUL_RING_MOTIFS[motifIndex], SOUL_RING_MOTIFS[accentIndex]],
      sectors,
      phase, detail,
      angularSpeed: 0.40 + random() * 0.31,
    };
  });
}

function ease(value) {
  const t = T.MathUtils.clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
}

function inverseEase(value) {
  let low = 0, high = 1;
  for (let index = 0; index < 18; index++) {
    const middle = (low + high) * 0.5;
    if (ease(middle) < value) low = middle;
    else high = middle;
  }
  return (low + high) * 0.5;
}

const SPAWN_MS = Math.round(DROP_DELAY_MS + DROP_MS * inverseEase(
  (HEAD_HEIGHT - CHEST_HEIGHT) / (HEAD_HEIGHT - FLOOR_HEIGHT),
));

function ringPalette(design) {
  const shadow = YEARS[design.slot - 1].darkness;
  const primary = new T.Color(design.color);
  const secondary = new T.Color(design.secondary);
  return [primary, secondary, secondary.clone().lerp(new T.Color(0xffffff), shadow ? 0.075 : 0.26)];
}

function strokeGeometry(design, strokes, colors, glow) {
  const positions = [], inks = [], edges = [], indices = [];
  const { innerRadius, bandWidth, outerRadius } = design;
  for (const { points, tone, width } of strokes) {
    const color = colors[tone];
    const core = Math.max(0.0045, bandWidth * width * 0.66);
    const halfWidth = glow ? Math.min(0.030, core * 2.4) : core;
    const inset = halfWidth + 0.002;
    for (let index = 1; index < points.length; index++) {
      const [a, fromT] = points[index - 1], [b, toT] = points[index];
      const fromRadius = T.MathUtils.clamp(innerRadius + bandWidth * fromT, innerRadius + inset, outerRadius - inset);
      const toRadius = T.MathUtils.clamp(innerRadius + bandWidth * toT, innerRadius + inset, outerRadius - inset);
      const x = Math.cos(a) * fromRadius, z = Math.sin(a) * fromRadius;
      const bx = Math.cos(b) * toRadius, bz = Math.sin(b) * toRadius;
      const dx = bx - x, dz = bz - z;
      const length = Math.hypot(dx, dz);
      if (length < 1e-5) continue;
      const nx = -dz / length * halfWidth, nz = dx / length * halfWidth;
      const start = positions.length / 3;
      positions.push(x + nx, 0, z + nz, x - nx, 0, z - nz, bx + nx, 0, bz + nz, bx - nx, 0, bz - nz);
      for (let vertex = 0; vertex < 4; vertex++) inks.push(color.r, color.g, color.b);
      edges.push(-1, 1, -1, 1);
      indices.push(start, start + 1, start + 2, start + 2, start + 1, start + 3);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new T.Float32BufferAttribute(inks, 3));
  geometry.setAttribute("edge", new T.Float32BufferAttribute(edges, 1));
  geometry.setIndex(indices);
  return geometry;
}

function lightMaterial({ uniforms, vertexShader, fragmentShader, vertexColors = false, additive = true }) {
  return new T.ShaderMaterial({
    uniforms, vertexShader, fragmentShader, vertexColors,
    transparent: true, depthWrite: false, toneMapped: false, side: T.DoubleSide,
    forceSinglePass: true,
    blending: additive ? T.AdditiveBlending : T.NormalBlending,
  });
}

const SWEEP = /* glsl */`
float sweep(vec2 p, float time) {
  float angle = atan(p.y, p.x);
  float head = pow(0.5 + 0.5 * cos(angle * 2.0 - time * 2.7), 16.0);
  float trail = pow(0.5 + 0.5 * cos(angle * 2.0 - time * 2.7 + 0.55), 5.0);
  return head + 0.30 * trail;
}
`;

function strokeMaterial(glow, shadow) {
  return lightMaterial({
    uniforms: { gain: { value: 0 }, time: { value: 0 }, glow: { value: glow }, shade: { value: shadow } },
    vertexColors: true, additive: glow && !shadow,
    vertexShader: /* glsl */`
      attribute float edge;
      varying float vEdge;
      varying vec3 vInk;
      varying vec2 vPoint;
      void main() {
        vEdge = edge;
        vInk = color;
        vPoint = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */`
      uniform float gain, time;
      uniform bool glow, shade;
      varying float vEdge;
      varying vec3 vInk;
      varying vec2 vPoint;
      ${SWEEP}
      void main() {
        float edge = abs(vEdge);
        float shine = sweep(vPoint, time);
        float coverage = glow ? pow(1.0 - smoothstep(0.0, 1.0, edge), 2.0)
          : 1.0 - smoothstep(0.25, 1.0, edge);
        vec3 ink = mix(vInk, vec3(1.0), shine * (shade ? 0.032 : glow ? 0.11 : 0.05));
        if (shade && glow) ink *= 0.46;
        gl_FragColor = vec4(ink, gain * coverage * (glow ? 0.36 + 0.78 * shine : 1.0));
        #include <colorspace_fragment>
      }
    `,
  });
}

function createHalo(design, color, shadow) {
  const { innerRadius, bandWidth, bandOuterRadius } = design;
  const geometry = new T.RingGeometry(innerRadius - 0.028, bandOuterRadius + 0.071, 96, 1)
    .rotateX(-Math.PI / 2);
  return new T.Mesh(geometry, lightMaterial({
    additive: !shadow,
    uniforms: { color: { value: color }, gain: { value: 0 }, time: { value: 0 },
      bandCenter: { value: design.radius }, bandWidth: { value: bandWidth }, shade: { value: shadow } },
    vertexShader: /* glsl */`
      varying vec2 vPoint;
      void main() {
        vPoint = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */`
      uniform float gain, time, bandCenter, bandWidth;
      uniform bool shade;
      uniform vec3 color;
      varying vec2 vPoint;
      ${SWEEP}
      void main() {
        float band = abs(length(vPoint) - bandCenter) / bandWidth;
        float falloff = 1.0 - smoothstep(0.12, 0.68, band);
        float hot = sweep(vPoint, time);
        gl_FragColor = vec4(mix(color, vec3(1.0), hot * (shade ? 0.006 : 0.055)), gain * falloff * (0.26 + hot * 0.78));
        #include <colorspace_fragment>
      }
    `,
  }));
}

function createFlares(design, nodes, color, shadow) {
  const positions = [], corners = [], weights = [], indices = [];
  for (const { angle, bandT, weight } of nodes) {
    const radius = design.innerRadius + design.bandWidth * bandT;
    const x = Math.cos(angle) * radius, z = Math.sin(angle) * radius;
    const index = positions.length / 3;
    for (const [u, v] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      positions.push(x, 0, z);
      corners.push(u, v);
      weights.push(weight);
    }
    indices.push(index, index + 1, index + 2, index + 2, index + 1, index + 3);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("corner", new T.Float32BufferAttribute(corners, 2));
  geometry.setAttribute("weight", new T.Float32BufferAttribute(weights, 1));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  geometry.boundingSphere.radius += 0.22;
  return new T.Mesh(geometry, lightMaterial({
    additive: !shadow,
    uniforms: { color: { value: color }, gain: { value: 0 }, time: { value: 0 }, shade: { value: shadow } },
    vertexShader: /* glsl */`
      attribute vec2 corner;
      attribute float weight;
      uniform float time;
      varying vec2 vCorner;
      varying float vShine;
      ${SWEEP}
      void main() {
        vCorner = corner;
        vShine = weight * (0.29 + 0.68 * sweep(position.xz, time));
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        float scale = length(modelViewMatrix[0].xyz);
        vec2 size = vec2(0.064, 0.047) + weight * 0.053 + vShine * 0.075;
        view.xy += corner * scale * size;
        gl_Position = projectionMatrix * view;
      }
    `,
    fragmentShader: /* glsl */`
      uniform float gain;
      uniform vec3 color;
      uniform bool shade;
      varying vec2 vCorner;
      varying float vShine;
      void main() {
        vec2 p = min(abs(vCorner), vec2(1.0));
        float r = length(p);
        float rim = 1.0 - smoothstep(0.31, 1.0, r);
        float soft = exp2(-9.0 * r * r);
        float rayX = exp2(-24.0 * p.y) * pow(1.0 - p.x, 2.4);
        float rayY = exp2(-35.0 * p.x) * pow(1.0 - p.y, 3.7);
        float hot = exp2(-118.0 * r * r);
        gl_FragColor = vec4(mix(color, vec3(1.0), hot * (shade ? 0.08 : 0.32)),
          gain * vShine * rim * (soft * 0.20 + hot * 0.85 + rayX * 0.83 + rayY * 0.53));
        #include <colorspace_fragment>
      }
    `,
  }));
}

function createRing(design) {
  const object = new T.Group();
  const { strokes, nodes } = createSoulRingPattern(design);
  const colors = ringPalette(design);
  const year = YEARS[design.slot - 1];
  const shadow = Boolean(year.darkness);
  const auraColor = new T.Color(year.lightColor ?? design.color);
  const halo = createHalo(design, auraColor, shadow);
  const glow = new T.Mesh(strokeGeometry(design, strokes, colors, true), strokeMaterial(true, shadow));
  const core = new T.Mesh(strokeGeometry(design, strokes, colors, false), strokeMaterial(false, shadow));
  const flares = createFlares(design, nodes, auraColor, shadow);
  halo.renderOrder = 10;
  glow.renderOrder = 11;
  core.renderOrder = 12;
  flares.renderOrder = 13;
  object.add(halo, glow, core, flares);
  return { object, halo, glow, core, flares, flareCount: nodes.length };
}

function sampleRing(ring, now, reducedMotion) {
  const age = now - ring.spawnAt;
  const delay = reducedMotion ? 0 : DROP_DELAY_MS;
  const duration = reducedMotion ? 320 : DROP_MS;
  const fall = ease((age - delay) / duration);
  const startHeight = reducedMotion ? FLOOR_HEIGHT + 0.31 : HEAD_HEIGHT;
  const clockwise = ring.design.slot % 2 === 1;
  const speed = ring.design.angularSpeed * (reducedMotion ? 0.42 : 1);
  return {
    scale: ease(age / (reducedMotion ? 200 : 320)),
    y: T.MathUtils.lerp(startHeight, FLOOR_HEIGHT, fall),
    // Positive Y rotation is counterclockwise when viewed from above with -Z at the top.
    rotation: (clockwise ? -1 : 1) * Math.max(0, age) * 0.001 * speed,
    visible: age >= 0,
    settled: age >= duration + delay,
  };
}

export class SoulRingCeremony {
  constructor(parent, { reducedMotion = false, previewLighting = false } = {}) {
    this.parent = parent;
    this.reducedMotion = reducedMotion;
    this.root = new T.Group();
    this.root.name = "Soul ring ceremony";
    this.parent.add(this.root);
    this.previewLights = previewLighting ? Array.from({ length: 3 }, () => new T.PointLight(0xffffff, 0, 1, 2)) : [];
    for (const light of this.previewLights) this.root.add(light);
    const channel = () => ({ color: new T.Color(YEARS[0].color), reach: 0, intensity: 0 });
    this.lighting = {
      primary: channel(), accent: channel(), outgoing: channel(),
      darkness: 0, darkReach: 0, axis: new T.Vector2(1, 0), height: 0.85, time: 0,
    };
    this.rings = [];
    this.seeds = null;
    this.startAt = null;
    this.lastAt = 0;
  }

  /** @param {readonly number[]} [seeds] */
  play(seeds = createSoulRingSeeds(), now = performance.now()) {
    if (!Number.isFinite(now)) throw new RangeError("魂环演算时间无效");
    const designs = generateSoulRingDesigns(seeds);
    this.clearRings();
    this.seeds = designs.map(({ seed }) => seed);
    this.startAt = now;
    this.lastAt = now;
    const stagger = this.reducedMotion ? 220 : SPAWN_MS;
    const lastDrop = this.reducedMotion ? 320 : DROP_DELAY_MS + DROP_MS;
    this.settleAt = now + (designs.length - 1) * stagger + lastDrop;
    this.rings = designs.map((design) => ({
      design, spawnAt: now + (design.slot - 1) * stagger, mesh: null,
    }));
    this.update(now);
    return this.inspect(now);
  }

  update(now) {
    if (!this.rings.length || !Number.isFinite(now)) return;
    this.lastAt = now;
    let strongest;
    for (const ring of this.rings) {
      const { design } = ring;
      const sample = sampleRing(ring, now, this.reducedMotion);
      if (!sample.visible || sample.scale === 0) {
        if (ring.mesh) ring.mesh.object.visible = false;
        continue;
      }
      if (!ring.mesh) {
        ring.mesh = createRing(design);
        this.root.add(ring.mesh.object);
      }
      const { object, core, glow, halo, flares } = ring.mesh;
      object.visible = true;
      object.scale.setScalar(sample.scale);
      object.position.y = sample.y;
      object.rotation.y = sample.rotation;
      const age = (now - ring.spawnAt) * 0.001;
      const intensity = design.glowStrength / YEARS.at(-1).strength;
      const arrival = this.reducedMotion ? 0 : Math.exp(-((age - 1.74) ** 2) * 30) * 0.3;
      const arcTime = this.reducedMotion ? design.phase : age + design.phase;
      const gain = 0.48 + intensity * 0.63 + arrival;
      core.material.uniforms.gain.value = 0.86 + 0.13 * intensity;
      glow.material.uniforms.gain.value = gain * 0.48;
      halo.material.uniforms.gain.value = gain * (design.slot === 4 ? 0.64 : 0.19);
      flares.material.uniforms.gain.value = gain * 0.96;
      core.material.uniforms.time.value = arcTime;
      glow.material.uniforms.time.value = arcTime;
      halo.material.uniforms.time.value = arcTime;
      flares.material.uniforms.time.value = arcTime;
      strongest = ring;
    }
    if (!strongest) {
      this.resetLighting();
      return this.complete;
    }
    const index = strongest.design.slot - 1;
    const year = YEARS[index];
    const previous = YEARS[index - 1];
    const blend = ease((now - strongest.spawnAt) / 270);
    const height = strongest.mesh.object.position.y;
    const light = this.lighting;
    const { primary, accent, outgoing } = light;
    primary.color.set(year.lightColor ?? year.color);
    primary.reach = year.reach;
    primary.intensity = year.darkness ? 0 : year.strength * blend;
    accent.color.set(year.lightAccent ?? year.lightColor ?? year.color);
    accent.reach = year.lightAccent ? year.reach * 0.88 : 0;
    accent.intensity = year.lightAccent ? primary.intensity * 0.9 : 0;
    outgoing.color.set(previous?.lightColor ?? previous?.color ?? year.color);
    outgoing.reach = previous?.reach ?? 0;
    outgoing.intensity = previous && !previous.darkness ? previous.strength * (1 - blend) : 0;
    light.darkness = T.MathUtils.lerp(previous?.darkness ?? 0, year.darkness ?? 0, blend);
    light.darkReach = year.darkness ? year.reach : previous?.darkness ? previous.reach : 0;
    light.axis.set(Math.cos(strongest.design.phase), Math.sin(strongest.design.phase));
    light.height = T.MathUtils.lerp(0.85, Math.max(0.85, height + 0.16), blend);
    light.time = this.reducedMotion ? 0 : (now - this.startAt) * 0.001;
    if (this.previewLights.length) {
      this.previewLights.forEach((point, index) => {
        const channel = [primary, accent, outgoing][index];
        const offset = accent.intensity > 0 && index < 2 ? (index === 0 ? 1 : -1) * 0.85 : 0;
        point.position.set(light.axis.x * offset, light.height, light.axis.y * offset);
        point.color.copy(channel.color);
        point.distance = channel.reach;
        point.intensity = channel.intensity * 0.38;
      });
    }
    return this.complete;
  }

  get active() {
    return this.startAt !== null;
  }

  get complete() {
    return this.active && this.lastAt >= this.settleAt;
  }

  inspect(now = this.lastAt) {
    const { primary, accent, outgoing, darkness, darkReach, axis, height } = this.lighting;
    const rings = this.rings.map((ring) => {
      const { design, spawnAt } = ring;
      return {
        slot: design.slot,
        year: design.year,
        source: design.source,
        palette: design.color,
        motifs: [...design.motifs],
        seed: design.seed,
        sectors: design.sectors,
        phase: design.phase,
        radius: design.radius,
        innerRadius: design.innerRadius,
        bandWidth: design.bandWidth,
        bandOuterRadius: design.bandOuterRadius,
        outerRadius: design.outerRadius,
        tipRadius: design.tipRadius,
        tipStyle: design.tipStyle,
        flareCount: ring.mesh?.flareCount ?? 0,
        glowStrength: design.glowStrength,
        lightReach: design.lightReach,
        spawnOffsetMs: spawnAt - this.startAt,
        ...sampleRing(ring, now, this.reducedMotion),
      };
    });
    return {
      seeds: this.seeds && [...this.seeds],
      startedAt: this.startAt,
      active: this.active,
      complete: this.active && now >= this.settleAt,
      opacity: Number(this.active),
      origin: this.root.position.toArray(),
      light: {
        color: `#${primary.color.getHexString()}`, accent: `#${accent.color.getHexString()}`,
        reach: primary.reach || darkReach, intensity: primary.intensity, darkness, height,
        axis: axis.toArray(), accentReach: accent.reach, accentIntensity: accent.intensity,
        outgoingColor: `#${outgoing.color.getHexString()}`, outgoingReach: outgoing.reach,
        outgoingIntensity: outgoing.intensity, darkReach,
      },
      settled: rings.filter((ring) => ring.settled).length,
      visible: rings.filter((ring) => ring.visible).length,
      rings,
    };
  }

  clearRings() {
    for (const { mesh } of this.rings) {
      if (!mesh) continue;
      this.root.remove(mesh.object);
      for (const layer of [mesh.core, mesh.glow, mesh.halo, mesh.flares]) {
        layer.geometry.dispose();
        layer.material.dispose();
      }
    }
    this.rings = [];
    this.seeds = null;
    this.startAt = null;
    this.resetLighting();
  }

  resetLighting() {
    const light = this.lighting;
    for (const channel of [light.primary, light.accent, light.outgoing]) {
      channel.color.set(YEARS[0].color);
      channel.intensity = channel.reach = 0;
    }
    light.darkness = light.darkReach = light.time = 0;
    light.height = 0.85;
    light.axis.set(1, 0);
    for (const point of this.previewLights) point.intensity = 0;
  }

  dispose() {
    this.clearRings();
    this.parent.remove(this.root);
    for (const point of this.previewLights) point.dispose();
  }
}
