import { advanceFlight } from "./flight-motion.js";

export const TICK_MS = 1000 / 30;
export const COMMAND_LIMIT = 64;
const WALK_SPEED = 5;
const STEP_CM = WALK_SPEED * 100 * TICK_MS / 1000;

export class GuestPrediction {
  #commands = new Int16Array(COMMAND_LIMIT * 6);
  #speeds = new Int16Array(COMMAND_LIMIT);
  moveSpeedBps = 10000;
  sent = 0;
  ack = 0;
  x = 0;
  z = 0;
  previousX = 0;
  previousZ = 0;
  offsetX = 0;
  offsetZ = 0;
  distance = 0;
  previousDistance = 0;
  dx = 0;
  dz = 0;
  flight = null;
  previousFlight = null;
  offsetY = 0;
  walkSpeed = 0;
  #previousPose = {};

  constructor(navigation) {
    this.navigation = navigation;
  }

  get pending() {
    return (this.sent - this.ack) & 65535;
  }

  get speed() {
    return Math.min(WALK_SPEED * this.moveSpeedBps / 10000, Math.hypot(this.dx, this.dz) * 10 / TICK_MS);
  }

  reset(x, z, seq = 0) {
    this.sent = this.ack = seq;
    this.authoritativeX = x;
    this.authoritativeZ = z;
    this.x = this.previousX = x;
    this.z = this.previousZ = z;
    this.offsetX = this.offsetZ = 0;
    this.distance = this.previousDistance = 0;
    this.dx = this.dz = 0;
    this.flight = this.previousFlight = null;
    this.authoritativeFlight = null;
    this.offsetY = this.walkSpeed = 0;
    this.#speeds.fill(0);
  }

  #advance(dx, dz) {
    this.walkSpeed = 0;
    if (this.flight?.mode) return;
    if (!dx && !dz) return;
    const scale = STEP_CM * this.moveSpeedBps / 10000 / Math.max(127, Math.hypot(dx, dz));
    // Rust rounds half away from zero; convert inputs before doing collision.
    const stepX = Math.sign(dx) * Math.round(Math.abs(dx) * scale);
    const stepZ = Math.sign(dz) * Math.round(Math.abs(dz) * scale);
    const x = this.x, z = this.z;
    this.navigation.advance(this, stepX, stepZ);
    this.walkSpeed = Math.round(Math.hypot(this.x - x, this.z - z) * 30);
    if (this.walkSpeed) this.flight = null;
  }

  step(dx, dz, send, flightInput, sendFlight) {
    this.previousX = this.x;
    this.previousZ = this.z;
    this.previousDistance = this.distance;
    this.previousFlight = this.flight && Object.assign(this.#previousPose, this.flight);
    if (flightInput) {
      const { turn, throttle, rise, flags, yaw } = flightInput;
      const seq = (this.sent + 1) & 65535;
      if (!sendFlight || (this.pending < COMMAND_LIMIT && sendFlight(seq, turn, throttle, rise, flags, yaw))) {
        if (sendFlight) {
          this.sent = seq;
          const slot = (seq % COMMAND_LIMIT) * 6;
          this.#commands[slot] = 1;
          this.#commands[slot + 1] = turn;
          this.#commands[slot + 2] = throttle;
          this.#commands[slot + 3] = rise;
          this.#commands[slot + 4] = flags;
          this.#commands[slot + 5] = yaw;
        }
        advanceFlight(this, this.flightSpace, turn, throttle, rise, flags, yaw, Math.trunc(this.walkSpeed * .8));
        this.walkSpeed = 0;
        this.#speeds[seq % COMMAND_LIMIT] = 0;
        this.dx = this.x - this.previousX;
        this.dz = this.z - this.previousZ;
        return true;
      }
    } else if (!send) {
      this.#advance(dx, dz);
    } else if ((dx || dz) && this.pending < COMMAND_LIMIT) {
      const seq = (this.sent + 1) & 65535;
      if (send(seq, dx, dz)) {
        this.sent = seq;
        const slot = (seq % COMMAND_LIMIT) * 6;
        this.#commands[slot] = 0;
        this.#commands[slot + 1] = dx;
        this.#commands[slot + 2] = dz;
        this.#advance(dx, dz);
        this.#speeds[seq % COMMAND_LIMIT] = this.walkSpeed;
      }
    } else if (!(dx || dz)) {
      this.walkSpeed = 0;
    }
    this.dx = this.x - this.previousX;
    this.dz = this.z - this.previousZ;
    if (this.dx || this.dz) this.distance += Math.hypot(this.dx, this.dz) * .01;
  }

  reconcile(x, z, ack, flight = null) {
    if (((ack - this.ack) & 65535) > this.pending) return false;
    // A peer moving publishes the whole room, including our unchanged base.
    // The pending commands have already been predicted from exactly that base.
    if (ack === this.ack && x === this.authoritativeX && z === this.authoritativeZ &&
        sameFlight(flight, this.authoritativeFlight)) return false;
    this.authoritativeX = x;
    this.authoritativeZ = z;
    this.authoritativeFlight = flight;
    const oldX = this.x, oldZ = this.z;
    const oldY = this.flight?.y;
    this.x = x;
    this.z = z;
    this.flight = flight && { ...flight };
    this.walkSpeed = flight ? 0 : this.#speeds[ack % COMMAND_LIMIT];
    this.ack = ack;
    for (let n = 1; n <= this.pending; n++) {
      const slot = ((ack + n) % COMMAND_LIMIT) * 6;
      const c = this.#commands;
      if (c[slot]) {
        advanceFlight(this, this.flightSpace, c[slot + 1], c[slot + 2], c[slot + 3],
          c[slot + 4], c[slot + 5], Math.trunc(this.walkSpeed * .8));
        this.walkSpeed = 0;
      } else {
        this.#advance(c[slot + 1], c[slot + 2]);
        this.#speeds[(ack + n) % COMMAND_LIMIT] = this.walkSpeed;
      }
    }
    const dx = this.x - oldX, dz = this.z - oldZ;
    this.previousX += dx;
    this.previousZ += dz;
    this.offsetX -= dx;
    this.offsetZ -= dz;
    if (oldY !== undefined && this.flight && this.previousFlight) {
      const dy = this.flight.y - oldY;
      this.previousFlight.y += dy;
      this.offsetY = Math.max(-150, Math.min(150, this.offsetY - dy));
    } else {
      this.offsetY = 0;
      if (!this.flight) this.previousFlight = null;
    }
    if (this.offsetX ** 2 + this.offsetZ ** 2 > 200 ** 2) {
      this.previousX = this.x;
      this.previousZ = this.z;
      this.offsetX = this.offsetY = this.offsetZ = 0;
      return true;
    }
    return false;
  }

  sample(out, alpha, dt) {
    const decay = Math.exp(-dt * 14);
    this.offsetX *= decay;
    this.offsetZ *= decay;
    if (Math.abs(this.offsetX) < .01) this.offsetX = 0;
    if (Math.abs(this.offsetZ) < .01) this.offsetZ = 0;
    const x = this.previousX + (this.x - this.previousX) * alpha;
    const z = this.previousZ + (this.z - this.previousZ) * alpha;
    out.x = x + this.offsetX;
    out.z = z + this.offsetZ;
    if (!this.flight && (this.offsetX || this.offsetZ) &&
        !this.navigation.free(Math.round(out.x), Math.round(out.z))) {
      this.offsetX = this.offsetZ = 0;
      out.x = x;
      out.z = z;
    }
    return this.previousDistance + (this.distance - this.previousDistance) * alpha;
  }

  sampleFlight(out, alpha, dt) {
    const f = this.flight;
    if (!f) {
      out.mode = 0;
      return false;
    }
    const p = this.previousFlight ?? f;
    this.offsetY *= Math.exp(-dt * 14);
    sampleFlight(out, p, f, alpha);
    out.mode = f.mode;
    out.y += this.offsetY / 100;
    return true;
  }
}

function sameFlight(a, b) {
  return a === b || !!(a && b && a.mode === b.mode && a.y === b.y && a.heading === b.heading &&
    a.course === b.course && a.bank === b.bank && a.speed === b.speed && a.vy === b.vy && a.gust === b.gust);
}

function sampleFlight(out, from, to, alpha) {
  const f = from ?? to;
  const p = to ?? f;
  out.mode = f?.mode ?? 0;
  if (!f) return;
  out.y = (f.y + (p.y - f.y) * alpha) / 100;
  out.heading = lerpAngle(f.heading / 10000, p.heading / 10000, alpha);
  out.course = lerpAngle(f.course / 10000, p.course / 10000, alpha);
  out.bank = (f.bank + (p.bank - f.bank) * alpha) / 10000;
  out.speed = (f.speed + (p.speed - f.speed) * alpha) / 100;
  out.vy = (f.vy + (p.vy - f.vy) * alpha) / 100;
  out.gust = (f.gust + (p.gust - f.gust) * alpha) / 1000;
}

const lerpAngle = (a, b, t) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;

const BASE_BUFFER_MS = 180;
const MAX_JITTER_MS = 200;

// Follow the fastest recent transit time. Measure variation above that baseline
// so high but steady latency does not increase the interpolation buffer.
export class SnapshotClock {
  jitter = 0;

  get delay() { return BASE_BUFFER_MS + this.jitter; }

  timeOfTick(tick) {
    return ((tick - this.origin) >>> 0) * TICK_MS;
  }

  push(tick, receivedAt, reset) {
    if (reset || this.origin === undefined) {
      this.origin = tick;
      this.offset = receivedAt;
      this.receivedAt = receivedAt;
      this.frameAt = undefined;
      this.latest = 0;
      this.jitter = 0;
      return 0;
    }
    const time = this.timeOfTick(tick);
    if (time <= this.latest) return time;
    const elapsed = Math.max(0, receivedAt - this.receivedAt);
    const transit = receivedAt - time;
    this.offset = Math.min(transit, this.offset + elapsed * .002);
    this.jitter = Math.max(0, this.jitter - elapsed * .018);
    // Quiet rooms omit frames for as long as no one moves.
    if (time - this.latest <= 9 * TICK_MS + 1) {
      this.jitter = Math.max(this.jitter, Math.min(MAX_JITTER_MS, transit - this.offset - 40));
    }
    this.latest = time;
    this.receivedAt = receivedAt;
    return time;
  }

  sample(now) {
    if (this.origin === undefined) return 0;
    const target = now - this.offset - this.delay;
    if (this.frameAt === undefined) this.time = target;
    else {
      const dt = Math.max(0, now - this.frameAt);
      const error = target - this.time - dt;
      const slow = this.jitter > 0 ? .12 : .02;
      const fast = this.jitter > 0 ? .06 : .02;
      this.time += dt + Math.max(-dt * slow, Math.min(dt * fast, error * .05));
    }
    this.frameAt = now;
    return this.time;
  }
}

export class GuestTrail {
  #points = [];
  #cursor = -Infinity;

  push(x, z, time, flight = null) {
    const last = this.#points.at(-1);
    if (last) {
      const gap = time - last.time;
      if (gap <= 0) return false;
      const distance = Math.hypot(x - last.x, z - last.z);
      const stepCm = flight?.mode || last.flight?.mode ? 97 : Math.ceil(STEP_CM);
      if (distance > (gap / TICK_MS + 2) * stepCm) {
        this.#points.length = 0;
        this.#cursor = -Infinity;
        this.#points.push({ x, z, time, flight });
        return true;
      }
      // When an idle room stopped sending frames, hold the last pose until
      // motion could have started instead of blending across the idle period.
      const travelMs = Math.max(3, Math.ceil(distance / stepCm)) * TICK_MS;
      if (!flight && !last.flight && distance && gap > travelMs + 3 * TICK_MS)
        this.#points.push({ x: last.x, z: last.z, time: time - travelMs });
    }
    this.#points.push({ x, z, time, flight });
    while (this.#points.length > 16) this.#points.shift();
    return false;
  }

  sample(out, time, frameMs, flight) {
    const points = this.#points;
    let cursor = Math.max(this.#cursor, points[0].time);
    const target = Math.min(time, points.at(-1).time);
    let budget = frameMs * 1.2;
    // A late burst resumes from the last displayed position and catches up
    // through the authoritative segments. Stationary spans cost no budget.
    while (points.length > 1 && cursor < target) {
      const from = points[0], to = points[1];
      const end = Math.min(target, to.time);
      if (from.x === to.x && from.z === to.z && !from.flight?.mode && !to.flight?.mode) cursor = end;
      else {
        const advance = Math.min(budget, end - cursor);
        cursor += advance;
        budget -= advance;
      }
      if (cursor < to.time) break;
      points.shift();
    }
    this.#cursor = cursor;
    const first = points[0], next = points[1];
    const alpha = next ? (cursor - first.time) / (next.time - first.time) : 0;
    out.x = first.x + (next ? (next.x - first.x) * alpha : 0);
    out.z = first.z + (next ? (next.z - first.z) * alpha : 0);
    if (flight) {
      sampleFlight(flight, first.flight, next?.flight, alpha);
      flight.mode = first.flight?.mode ?? 0;
      flight.hasHeight = !!first.flight;
    }
  }
}
