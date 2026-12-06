import { GaussianBatch } from "@worldforge/render-gaussian";
import { Color, DynamicDrawUsage, Group, Matrix4, Quaternion, Vector3 } from "three";

// Model units, Y up, -Z forward. Hosts supply attachment and contact positions.
// The shared materials contain no character joints or combat damage rules.
export const SOUL_SKILL_EFFECTS = Object.freeze({
  "wind-blade": Object.freeze({ label: "风刃", release: 0.80, impact: 1.10, duration: 2.15, range: 5 }),
  rend: Object.freeze({ label: "撕裂", release: 0.89, impact: 0.98, duration: 2.10 }),
  dash: Object.freeze({ label: "穿袭", release: 1.02, impact: 1.16, duration: 2.45 }),
  pounce: Object.freeze({ label: "猛扑", release: 0.84, impact: 1.43, duration: 2.85 }),
  cyclone: Object.freeze({ label: "旋风", release: 1.20, impact: 1.55, duration: 3.70 }),
});

const tau = Math.PI * 2;
const axes = [0, 1, 2];
const clamp = value => Math.max(0, Math.min(1, value));
const smooth = value => { const x = clamp(value); return x * x * (3 - 2 * x); };
const mix = (a, b, t) => a + (b - a) * t;
const riseFall = (age, life, attack = 0.08) => smooth(age / attack) * (1 - smooth((age - life * 0.45) / (life * 0.55)));

function positive(value, label, zero = false) {
  if (!Number.isFinite(value) || (zero ? value < 0 : value <= 0)) throw new RangeError(`Invalid ${label}`);
  return value;
}

export function createSoulSkillEffect(scope, {
  kind = "wind-blade", density = 1, seed = 731, color = "#55dce1", timing: timingPatch = {},
  returning = false, showWarning = true, pulseSpacing = 0.43,
} = {}) {
  if (!Object.hasOwn(SOUL_SKILL_EFFECTS, kind)) throw new RangeError(`Unknown soul skill ${kind}`);
  positive(density, "density");
  if (!Number.isSafeInteger(seed)) throw new RangeError("Invalid effect seed");
  const defaults = SOUL_SKILL_EFFECTS[kind];
  const timing = {
    release: timingPatch.release ?? defaults.release,
    impact: timingPatch.impact ?? defaults.impact,
    duration: timingPatch.duration ?? defaults.duration,
  };
  positive(timing.release, "release time");
  positive(timing.impact, "impact time");
  positive(timing.duration, "duration");
  if (timing.impact <= timing.release || timing.duration <= timing.impact)
    throw new RangeError("Soul skill timing must satisfy release < impact < duration");

  const object = new Group();
  object.name = `soul-skill-${kind}`;
  const segments = Math.max(24, Math.round(96 * Math.min(density, 2)));
  // Fixed pools keep seeking, repeated playback and simultaneous casts stable.
  const count = segments * (kind === "cyclone" ? 38 : 30);
  let randomState = seed >>> 0;
  function random() {
    randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0;
    return randomState / 4294967296;
  }
  const noise = new Float32Array(count * 4);
  for (let i = 0; i < noise.length; i++) noise[i] = random();
  const points = Array.from({ length: count }, () => ({
    p: [0, 0, 0], s: [0.01, 0.01, 0.01], c: "#55dce1", a: 0,
  }));
  const batch = scope.own(new GaussianBatch(points, { blend: "add" }));
  const geometry = batch.mesh.geometry;
  const center = geometry.getAttribute("center").setUsage(DynamicDrawUsage);
  const sigma = geometry.getAttribute("sigma").setUsage(DynamicDrawUsage);
  const orientation = geometry.getAttribute("orientation").setUsage(DynamicDrawUsage);
  const pigment = geometry.getAttribute("pigment").setUsage(DynamicDrawUsage);
  object.add(batch.mesh);
  scope.defer(() => object.removeFromParent());

  const tangent = new Vector3(), across = new Vector3(), normal = new Vector3();
  const frame = new Matrix4(), rotation = new Quaternion();
  const source = new Vector3(), origin = new Vector3(), target = new Vector3(), contact = new Vector3();
  const pivot = new Vector3();
  const sourceInput = new Vector3(), originInput = new Vector3(), targetInput = new Vector3();
  const defaultTarget = [0, 0.05, kind === "cyclone" ? 0 : -3];
  let rightX = 1, rightZ = 0, backX = 0, backZ = 1;
  const palette = Array.from({ length: 5 }, () => new Color());
  let time = -1, intensity = 1, selectedColor, size = 1, used = 0, visibleSplats = 0;

  function configure(options = {}) {
    // Validate the whole patch before changing any state.
    const nextColor = options.color ?? selectedColor;
    if (typeof nextColor !== "string" || !/^#[0-9a-f]{6}$/i.test(nextColor)) throw new RangeError("Invalid effect color");
    const nextIntensity = positive(options.intensity ?? intensity, "intensity", true);
    const nextSize = positive(options.scale ?? size, "scale");
    const retint = nextColor !== selectedColor, resize = nextSize !== size;
    intensity = nextIntensity;
    size = nextSize;
    if (retint) {
      selectedColor = nextColor;
      const base = new Color(selectedColor);
      palette[0].copy(base);
      palette[1].copy(base).lerp(new Color("#c5f4ed"), 0.34);
      palette[2].copy(base).multiplyScalar(0.55);
      palette[3].copy(base).lerp(new Color("#effff9"), 0.72);
      palette[4].set("#ff4e9b");
    }
    if (time >= 0 && time < timing.duration && (retint || resize)) sample();
    batch.mesh.visible = used > 0 && intensity > 0.004;
  }

  // The first principal axis follows the flow. The other two form its section.
  function put(x, y, z, dx, dy, dz, length, width, depth, opacity, tone = 0, plane = 0) {
    if (used >= count || opacity < 0.004) return;
    tangent.set(rightX * dx + backX * dz, dy, rightZ * dx + backZ * dz).normalize();
    if (tangent.lengthSq() < 0.5) tangent.set(0, 0, -1);
    normal.set(plane === 1 ? rightX : plane === 2 ? backX : 0,
      plane === 0 ? 1 : 0, plane === 1 ? rightZ : plane === 2 ? backZ : 0);
    across.crossVectors(normal, tangent);
    if (across.lengthSq() < 0.001) {
      if (Math.abs(tangent.z) < 0.9995) across.set(0, 0, 1);
      else across.set(0, 1, 0);
      across.cross(tangent);
    }
    across.normalize();
    normal.crossVectors(tangent, across).normalize();
    rotation.setFromRotationMatrix(frame.makeBasis(tangent, across, normal));
    // Grow the shape around its attachment or current position along the cast path.
    // The anchor coordinates and the path between them stay in the host's units.
    const sizeDelta = size - 1;
    x += (x - pivot.x) * sizeDelta;
    y += (y - pivot.y) * sizeDelta;
    z += (z - pivot.z) * sizeDelta;
    center.setXYZ(used, originInput.x + rightX * x + backX * z, y, originInput.z + rightZ * x + backZ * z);
    sigma.setXYZ(used, Math.max(0.001, length) * size, Math.max(0.001, width) * size, Math.max(0.001, depth) * size);
    orientation.setXYZW(used, rotation.x, rotation.y, rotation.z, rotation.w);
    const tint = palette[tone];
    pigment.setXYZW(used, tint.r, tint.g, tint.b, clamp(opacity));
    used++;
  }

  function charge() {
    const build = smooth(time / timing.release);
    const fade = 1 - smooth((time - timing.release + 0.04) / 0.16);
    const gain = build * fade;
    if (gain <= 0) return;
    pivot.copy(source);
    const radius = 0.30 - 0.13 * build;
    for (let i = 0; i < segments * 4; i++) {
      const n = i * 4, u = noise[n], lane = i % 4;
      const angle = u * tau * 2.4 + time * 5 + lane * 1.8;
      const distance = radius * (0.40 + noise[n + 1] * 0.85);
      const curl = (1 - u) * 0.25;
      const x = Math.cos(angle) * distance;
      const y = Math.sin(angle) * distance;
      const a = gain * Math.sin(u * Math.PI) * (lane === 0 ? 0.07 : 0.14);
      put(source.x + x, source.y + y, source.z + curl,
        -Math.sin(angle), Math.cos(angle), -0.32,
        lane === 0 ? 0.065 : 0.018 + noise[n + 2] * 0.025,
        lane === 0 ? 0.048 : 0.006, lane === 0 ? 0.048 : 0.008, a, lane === 1 ? 1 : 0, 2);
    }
    // Inward-moving sparks collapse into the release point.
    for (let i = 0; i < segments; i++) {
      const n = i * 4, u = (noise[n] + time * 0.8) % 1;
      const angle = noise[n + 1] * tau;
      const r = 0.15 + (1 - u) ** 2 * 0.48;
      put(source.x + Math.cos(angle) * r, source.y + Math.sin(angle) * r,
        source.z + (noise[n + 2] - 0.5) * r,
        -Math.cos(angle), -Math.sin(angle), -0.3, 0.016, 0.004, 0.004,
        gain * Math.sin(Math.PI * u) * 0.40, 1);
    }
  }

  function warning(radius, circular) {
    const fade = smooth(time / (timing.release * 0.7)) * (1 - smooth((time - timing.impact) / 0.25));
    if (fade <= 0) return;
    pivot.copy(target);
    for (let i = 0; i < segments * 2; i++) {
      const u = i / (segments * 2), a = u * tau;
      const shimmer = 0.65 + 0.35 * Math.sin(u * 27 - time * 7);
      if (circular) {
        put(target.x + Math.cos(a) * radius, target.y + 0.035, target.z + Math.sin(a) * radius,
          -Math.sin(a), 0, Math.cos(a), radius * 0.018, 0.014, 0.008, fade * shimmer * 0.18, 2);
      } else {
        const side = i % 2 ? -1 : 1;
        pivot.lerpVectors(origin, target, u).setY(target.y);
        put(pivot.x + side * radius, target.y + 0.025, pivot.z,
          target.x - origin.x, 0, target.z - origin.z, 0.027, 0.010, 0.008, fade * shimmer * 0.12, 2);
      }
    }
  }

  function impactBurst(at, age, power = 1, radial = false) {
    const life = 0.64, envelope = riseFall(age, life, 0.025);
    if (envelope <= 0) return;
    pivot.copy(target);
    for (let i = 0; i < segments * 4; i++) {
      const n = i * 4, a = noise[n] * tau;
      const speed = (0.25 + noise[n + 1] * 1.3) * power;
      const travel = 0.025 + age * speed;
      const dx = Math.cos(a), dy = radial ? 0.12 + noise[n + 2] * 0.6 : Math.sin(a);
      const dz = radial ? Math.sin(a) : -0.3 - noise[n + 2];
      const large = i % 5 === 0;
      put(at.x + dx * travel, Math.max(target.y + 0.015, at.y + dy * travel - age * age * 0.35), at.z + dz * travel,
        dx, dy - age, dz, large ? 0.07 + travel * 0.04 : 0.015 + (1 - age / life) * 0.023,
        large ? 0.045 : 0.004, large ? 0.045 : 0.005,
        envelope * (large ? 0.035 : 0.21) * (0.45 + noise[n + 3] * 0.55), large ? 0 : 1);
    }
  }

  function bladeCharge() {
    const windup = clamp(time / timing.release);
    const gather = smooth(windup / 0.72);
    const squeeze = smooth((windup - 0.56) / 0.31);
    const gain = gather * (1 - smooth((time - timing.release) / 0.040));
    if (gain <= 0) return;
    pivot.copy(time < timing.release ? source : origin);
    // Three streams wind in from behind the mouth, then flatten into the edge.
    for (let strand = 0; strand < 3; strand++) for (let i = 0; i < segments; i++) {
      const n = (i + strand * segments) * 4;
      const u = (noise[n] + windup * 1.7) % 1;
      const angle = strand * tau / 3 + u * 4.3 + windup * 2.0;
      const radius = (1 - u) * (0.16 + 0.21 * gather) * (1 - 0.72 * squeeze);
      const tail = (1 - u) ** 2 * (0.30 + 0.34 * gather);
      put(pivot.x + Math.cos(angle) * radius, pivot.y + Math.sin(angle) * radius,
        pivot.z + tail, -Math.sin(angle) * radius, Math.cos(angle) * radius, -0.28,
        0.022 + tail * 0.04, 0.006, 0.008, gain * Math.sin(Math.PI * u) * (0.12 + 0.14 * noise[n + 1]), 1);
    }
    for (let i = 0; i < segments; i++) {
      const angle = mix(-1.48, 1.48, i / (segments - 1));
      const halfHeight = 0.08 + 0.19 * squeeze;
      put(pivot.x, pivot.y + Math.sin(angle) * halfHeight, pivot.z + (1 - Math.cos(angle)) * 0.10,
        0, Math.cos(angle) * halfHeight, Math.sin(angle) * 0.10, 0.011, 0.008, 0.013,
        gain * squeeze * (0.18 + Math.cos(angle) * 0.26), 3, 1);
    }
  }

  function blade() {
    const age = time - timing.release;
    if (age < 0) return;
    const travelTime = timing.impact - timing.release;
    const hitAge = time - timing.impact;
    const launch = 1 - smooth(age / 0.11);
    const halfHeight = 1.48;
    const open = smooth(age / Math.min(0.06, travelTime * 0.28));
    const span = mix(0.30, halfHeight, open);
    const bow = mix(0.12, 0.62, open);
    for (let cut = 0; cut < 3; cut++) {
      const cutAge = age - cut * 0.018;
      const travel = clamp(cutAge / travelTime);
      const flight = returning ? 1 - Math.abs(2 * travel - 1) : travel;
      pivot.lerpVectors(origin, target, flight);
      if (returning) pivot.x = -target.z * 0.23 * Math.sin(travel * tau) + (cut - 1) * 0.24;
      else pivot.x += (cut - 1) * 0.24;
      const wakeDirection = returning && travel > 0.5 ? -1 : 1;
      const wakeReach = Math.min(-target.z * flight, 1.65);
      const wakeGain = open * (1 - smooth(hitAge / 0.15));
      const baseY = Math.max(pivot.y, target.y + span + 0.025);
      if (hitAge < 0.36) for (let lane = 0; lane < 4; lane++) for (let i = 0; i < segments; i++) {
        const u = i / (segments - 1), n = (i + cut * segments + lane * segments * 3) * 4;
        const angle = mix(-1.48, 1.48, u);
        const taper = Math.sin(Math.PI * u) ** 0.58;
        const behind = lane / 3;
        const shardAge = Math.max(0, hitAge - Math.abs(Math.sin(angle)) * 0.04);
        const shardNoise = noise[(Math.floor(i / 6) + cut * segments) * 4];
        const shard = shardAge * (2.2 + shardNoise * 3.1);
        const edgeGain = 1 - smooth(shardAge / (0.17 + shardNoise * 0.14));
        const y = Math.sin(angle) * (span * (1 - behind * 0.10) + shard * 0.40) + (cut - 1) * 0.08;
        const z = (1 - Math.cos(angle)) * bow + behind * 0.28 * taper * open - shard;
        const alpha = lane === 0 ? 0.66 : 0.17 * (1 - behind * 0.66);
        put(pivot.x + (noise[n + 2] - 0.5) * (0.045 + shard * 0.18), Math.max(target.y + 0.02, baseY + y), pivot.z + z,
          0, Math.cos(angle) * span, Math.sin(angle) * bow - shard,
          0.040 + behind * 0.018, 0.012 + behind * 0.032, 0.020 + behind * 0.030,
          alpha * taper * edgeGain * (1 + launch * 0.52) * (0.70 + noise[n + 3] * 0.30), lane === 0 ? 3 : 0, 1);
      }
      if (wakeGain > 0) for (let i = 0; i < segments * 2; i++) {
        const n = i * 4, tail = noise[n], angle = (noise[n + 1] - 0.5) * 2.7;
        const fade = wakeGain * (1 - tail) ** 1.5;
        put(pivot.x + (noise[n + 2] - 0.5) * (0.10 + tail * 0.32), baseY + Math.sin(angle) * span * 0.92,
          pivot.z + (1 - Math.cos(angle)) * bow + wakeDirection * wakeReach * tail,
          0.14 * Math.sin(tail * 17), 0.12 * Math.cos(tail * 9), 1,
          0.032 + (1 - tail) * 0.13, 0.006 + tail * 0.009, 0.008,
          fade * 0.34 * (0.3 + noise[n + 3] * 0.7), i % 5 ? 0 : 1);
      }
    }
    contact.copy(returning ? origin : target).y += halfHeight + 0.025;
    impactBurst(contact, hitAge, 2.25);
    const colorBreak = riseFall(hitAge, 0.12, 0.008);
    if (colorBreak > 0) {
      pivot.copy(target);
      for (let cut = 0; cut < 3; cut++) {
        const offset = (cut - 1) * 0.42;
        put(target.x + offset, target.y + 0.18 + (cut - 1) * 0.11, target.z - 0.035,
          1, 0.15 * (cut - 1), -0.22, 0.44, 0.034, 0.022,
          colorBreak * (cut === 1 ? 0.76 : 0.58), 4, 1);
      }
    }
  }

  function rend() {
    const age = time - timing.release;
    const sweep = smooth(age / 0.16);
    const swipeLife = 0.61;
    const alive = riseFall(age, swipeLife, 0.025);
    if (alive > 0) for (let claw = 0; claw < 3; claw++) for (let lane = 0; lane < 3; lane++) for (let i = 0; i < segments; i++) {
      const u = i / (segments - 1), n = (i + claw * segments) * 4;
      if (u > sweep) continue;
      const taper = Math.sin(Math.PI * u) ** 0.6;
      const drift = Math.max(0, age - 0.18) * (0.25 + noise[n] * 0.6);
      const scatter = Math.max(0, age - 0.16) * 0.16;
      const bow = Math.sin(Math.PI * u), bowSpeed = Math.cos(Math.PI * u) * Math.PI;
      pivot.lerpVectors(origin, target, u);
      const x = mix(origin.x, target.x, u) + (claw - 1) * 0.17 + bow * 0.20;
      const y = mix(origin.y, target.y, u) + bow * 0.12;
      const z = mix(origin.z, target.z, u) - bow * 0.28 - lane * 0.016 - drift;
      put(x + (noise[n] - 0.5) * scatter, y + (noise[n + 2] - 0.5) * scatter, z,
        target.x - origin.x + bowSpeed * 0.20 * size, target.y - origin.y + bowSpeed * 0.12 * size, target.z - origin.z - bowSpeed * 0.28 * size,
        0.026, lane === 0 ? 0.010 : 0.035, lane === 0 ? 0.010 : 0.025,
        alive * taper * (lane === 0 ? 0.21 : 0.060) * (0.35 + noise[n + 1] * 0.65), lane === 0 ? 1 : 0, 1);
    }
    const hitAge = time - timing.impact;
    // Retain the preset's impact tail length when a host retimes the cast.
    if (hitAge < swipeLife - (defaults.impact - defaults.release)) impactBurst(target, hitAge, 0.6);
  }

  function dash() {
    if (showWarning) warning(0.35, false);
    const age = time - timing.release;
    const wakeLife = 0.64;
    const alive = riseFall(age, wakeLife, 0.025);
    const progress = smooth(age / (timing.impact - timing.release));
    const headX = mix(origin.x, target.x, progress), headZ = mix(origin.z, target.z, progress);
    pivot.set(headX, origin.y, headZ);
    if (alive > 0) for (let lane = 0; lane < 8; lane++) for (let i = 0; i < segments; i++) {
      const u = i / (segments - 1), n = (i + lane * segments) * 4;
      const side = lane % 2 ? 1 : -1, trail = u * Math.min(1, age * 9);
      const angle = trail * 4.5 - time * 6 + lane * 0.75;
      const spread = 0.14 + trail * (0.18 + lane * 0.025);
      const y = origin.y + Math.sin(angle) * spread * 0.6;
      const fade = alive * (1 - u) ** 1.8 * Math.sin(Math.PI * u) ** 0.35;
      put(headX + side * spread + Math.sin(angle * 2) * trail * 0.04, y, headZ + trail * 1.7,
        side * 0.25, Math.cos(angle) * 0.25, 1,
        0.04 + (1 - u) * 0.045, lane < 2 ? 0.025 : 0.007, lane < 2 ? 0.025 : 0.008,
        fade * (lane < 2 ? 0.11 : 0.29) * (0.4 + noise[n] * 0.6), lane < 2 ? 0 : 1);
    }
    contact.copy(target).y += 0.5;
    const hitAge = time - timing.impact;
    if (hitAge < wakeLife - (defaults.impact - defaults.release)) impactBurst(contact, hitAge, 1.15);
  }

  function pounce() {
    if (showWarning) warning(1.15, true);
    const age = time - timing.release, air = clamp(age / (timing.impact - timing.release));
    const flight = smooth(age / 0.06) * (1 - smooth((time - timing.impact + 0.08) / 0.12));
    if (flight > 0) for (let lane = 0; lane < 5; lane++) for (let i = 0; i < segments; i++) {
      const u = i / (segments - 1), n = (i + lane * segments) * 4;
      const lag = Math.max(0, air - u * 0.52);
      const h = Math.sin(lag * Math.PI) * 0.76;
      const side = lane % 2 ? 1 : -1;
      pivot.lerpVectors(origin, target, lag);
      put(mix(origin.x, target.x, lag) + side * (0.16 + lane * 0.045 + u * 0.12),
        mix(origin.y, target.y + 0.20, lag) + h + Math.sin(u * 13 - time * 8) * u * 0.07,
        mix(origin.z, target.z, lag), 0, Math.cos(lag * Math.PI), -1.8,
        0.030, lane === 0 ? 0.040 : 0.009, lane === 0 ? 0.040 : 0.008,
        flight * (1 - u) ** 1.6 * (lane === 0 ? 0.045 : 0.21) * noise[n], lane === 0 ? 0 : 1);
    }
    const hitAge = time - timing.impact;
    const hit = riseFall(hitAge, 0.92, 0.025);
    if (hit <= 0) return;
    pivot.copy(target);
    for (let ring = 0; ring < 3; ring++) for (let i = 0; i < segments * 2; i++) {
      const u = i / (segments * 2), n = i * 4, angle = u * tau;
      const radius = 0.15 + smooth((hitAge - ring * 0.055) / 0.44) * (1.15 + ring * 0.19);
      const height = target.y + 0.045 + Math.sin(angle * 7 - hitAge * 14) * hitAge * 0.06;
      const breakup = 0.3 + noise[n] * 0.7;
      put(target.x + Math.cos(angle) * radius, height, target.z + Math.sin(angle) * radius,
        -Math.sin(angle), 0.02, Math.cos(angle), 0.034, ring === 0 ? 0.012 : 0.033, 0.016,
        hit * breakup * (ring === 0 ? 0.32 : 0.09), ring === 0 ? 1 : 0);
    }
    impactBurst(target, hitAge, 2.0, true);
    // Shattered ground-level wakes rise briefly before falling outwards.
    for (let i = 0; i < segments * 2; i++) {
      const n = i * 4, a = noise[n] * tau, r = hitAge * (0.8 + noise[n + 1] * 1.7);
      put(target.x + Math.cos(a) * r, target.y + 0.06 + Math.sin(clamp(hitAge / 0.9) * Math.PI) * noise[n + 2] * 0.65,
        target.z + Math.sin(a) * r, Math.cos(a), 0.5 - hitAge * 1.5, Math.sin(a),
        0.017, 0.006, 0.006, hit * 0.28 * noise[n + 3], 0);
    }
  }

  function cyclone() {
    if (showWarning) warning(1.85, true);
    const age = time - timing.release;
    const alive = smooth(age / 0.16) * (1 - smooth((time - timing.duration + 0.85) / 0.8));
    if (alive <= 0) return;
    pivot.copy(target);
    const collapse = smooth((time - timing.duration + 0.85) / 0.8);
    // Two rising, broken helical blades leave the actor visible at the center.
    for (let strand = 0; strand < 2; strand++) for (let lane = 0; lane < 5; lane++) for (let i = 0; i < segments; i++) {
      const u = i / (segments - 1), n = (i + strand * segments) * 4;
      const angle = u * tau * 1.45 - age * 7.5 + strand * Math.PI;
      const r = 0.78 + u * 0.92 + lane * 0.025 + collapse * noise[n] * 0.4;
      const y = target.y + 0.09 + u * 1.78 * (1 - collapse * 0.6) + Math.sin(angle * 3) * 0.035;
      const pulse = 0.6 + 0.4 * Math.sin(age * tau * 2.2 - u * 9);
      const fragment = 0.4 + noise[n + 1] * 0.6;
      const fade = alive * (1 - u * 0.62) * fragment * pulse;
      put(target.x + Math.cos(angle) * r, y, target.z + Math.sin(angle) * r,
        -Math.sin(angle), 0.20, Math.cos(angle),
        lane === 0 ? 0.040 : 0.055, lane === 0 ? 0.009 : 0.028 + lane * 0.005,
        lane === 0 ? 0.012 : 0.032, fade * (lane === 0 ? 0.30 : 0.055), lane === 0 ? 1 : 0);
    }
    for (let i = 0; i < segments * 6; i++) {
      const n = i * 4, u = (noise[n] + age * 0.32) % 1;
      const a = noise[n + 1] * tau - age * (3.4 + noise[n + 2]);
      const r = 0.5 + noise[n + 2] * 1.4 + collapse * u * 0.8;
      put(target.x + Math.cos(a) * r, target.y + 0.04 + u * (1.3 + noise[n + 3] * 0.65), target.z + Math.sin(a) * r,
        Math.sin(a), 0.22, -Math.cos(a), 0.008 + noise[n + 3] * 0.023, 0.004, 0.004,
        alive * Math.sin(Math.PI * u) * (0.1 + noise[n + 3] * 0.33), i % 6 ? 0 : 1);
    }
    // A low broken wind wall fills the field without closing its upper center.
    for (let i = 0; i < segments * 7; i++) {
      const n = i * 4, u = noise[n];
      const a = noise[n + 1] * tau - age * (4.2 + noise[n + 2] * 0.8);
      const r = 1.45 + noise[n + 2] * 0.35 + collapse * 0.45;
      const height = target.y + 0.08 + u * u * 0.83 * (1 - collapse);
      const fragments = (0.35 + 0.65 * Math.sin(a * 6 + noise[n + 3] * 9) ** 2) * (1 - u * 0.65);
      const mist = i % 4 === 0;
      put(target.x + Math.cos(a) * r, height, target.z + Math.sin(a) * r,
        -Math.sin(a), 0.10, Math.cos(a), mist ? 0.12 : 0.020 + noise[n + 3] * 0.044,
        mist ? 0.07 : 0.009, mist ? 0.045 : 0.009,
        alive * fragments * (mist ? 0.024 : 0.10), 0);
    }
    // Three traveling pressure fronts give the sustained field a readable beat.
    for (let pulse = 0; pulse < 3; pulse++) {
      const pulseAge = time - timing.impact - pulse * pulseSpacing;
      const gain = riseFall(pulseAge, 0.50, 0.04) * alive;
      if (gain <= 0) continue;
      const r = 0.18 + smooth(pulseAge / 0.50) * 1.67;
      for (let i = 0; i < segments * 2; i++) {
        const a = i / (segments * 2) * tau;
        put(target.x + Math.cos(a) * r, target.y + 0.07 + pulse * 0.10, target.z + Math.sin(a) * r,
          -Math.sin(a), 0, Math.cos(a), 0.034, 0.018, 0.018, gain * 0.20, 1);
      }
    }
  }

  const render = { "wind-blade": blade, rend, dash, pounce, cyclone }[kind];
  function vectorInput(value, fallback, label) {
    const array = value ?? fallback;
    if (!Array.isArray(array) || array.length !== 3 ||
      !axes.every(axis => Object.hasOwn(array, axis) && Number.isFinite(array[axis]))) throw new TypeError(`Invalid ${label}`);
    return array;
  }
  function pose(seconds, anchors = {}) {
    if (!Number.isFinite(seconds)) throw new RangeError("Invalid effect time");
    const nextSource = vectorInput(anchors.source, [0, 0.9, 0], "source");
    const nextOrigin = vectorInput(anchors.origin, [0, 0.9, 0], "origin");
    if (kind === "wind-blade") {
      defaultTarget[0] = nextOrigin[0];
      defaultTarget[2] = nextOrigin[2] - defaults.range;
    }
    const nextTarget = vectorInput(anchors.target, defaultTarget, "target");
    sourceInput.fromArray(nextSource);
    originInput.fromArray(nextOrigin);
    targetInput.fromArray(nextTarget);
    // Derive one horizontal frame so every blade, warning and wake follows aim.
    const dx = targetInput.x - originInput.x, dz = targetInput.z - originInput.z;
    const distance = Math.hypot(dx, dz);
    backX = distance > 0.0001 ? -dx / distance : 0;
    backZ = distance > 0.0001 ? -dz / distance : 1;
    rightX = backZ;
    rightZ = -backX;
    const sx = sourceInput.x - originInput.x, sz = sourceInput.z - originInput.z;
    source.set(sx * rightX + sz * rightZ, sourceInput.y, sx * backX + sz * backZ);
    origin.set(0, originInput.y, 0);
    target.set(0, targetInput.y, -distance);
    time = seconds;
    sample();
  }

  function sample() {
    used = 0;
    if (time >= 0 && time < timing.duration) {
      if (kind === "wind-blade") bladeCharge();
      else charge();
      render();
    }
    visibleSplats = used;
    // A dynamic instance count avoids submitting dormant pool entries.
    geometry.instanceCount = used;
    center.needsUpdate = true;
    sigma.needsUpdate = true;
    orientation.needsUpdate = true;
    pigment.needsUpdate = true;
    batch.mesh.visible = used > 0 && intensity > 0.004;
  }
  configure({ color });
  pose(-1);
  return {
    object, count, configure, pose,
    draw(camera) {
      batch.update(camera, 0, time, intensity);
      batch.mesh.visible = batch.mesh.visible && visibleSplats > 0;
    },
    inspect() {
      return {
        kind, time, phase: time < 0 || time >= timing.duration ? "inactive" : time < timing.release ? "charge" : time < timing.impact ? "release" : "dissipate",
        visible: batch.mesh.visible, activeSplats: visibleSplats, capacity: count,
        seed, density, timing: { ...timing }, color: selectedColor, intensity, scale: size,
        source: sourceInput.toArray(), origin: originInput.toArray(), target: targetInput.toArray(),
      };
    },
  };
}
