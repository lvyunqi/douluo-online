export const TICK_MS = 1000 / 30;
export const COMMAND_LIMIT = 64;
const WALK_SPEED = 5;
const STEP_CM = WALK_SPEED * 100 * TICK_MS / 1000;

export class GuestPrediction {
  #commands = new Int8Array(COMMAND_LIMIT * 2);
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

  constructor(navigation) {
    this.navigation = navigation;
  }

  get pending() {
    return (this.sent - this.ack) & 65535;
  }

  get speed() {
    return Math.min(WALK_SPEED, Math.hypot(this.dx, this.dz) * 10 / TICK_MS);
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
  }

  #advance(dx, dz) {
    if (!dx && !dz) return;
    const scale = STEP_CM / Math.max(127, Math.hypot(dx, dz));
    // Rust rounds half away from zero; convert inputs before doing collision.
    const stepX = Math.sign(dx) * Math.round(Math.abs(dx) * scale);
    const stepZ = Math.sign(dz) * Math.round(Math.abs(dz) * scale);
    this.navigation.advance(this, stepX, stepZ);
  }

  step(dx, dz, send) {
    this.previousX = this.x;
    this.previousZ = this.z;
    this.previousDistance = this.distance;
    if (!send) {
      this.#advance(dx, dz);
    } else if ((dx || dz) && this.pending < COMMAND_LIMIT) {
      const seq = (this.sent + 1) & 65535;
      if (send(seq, dx, dz)) {
        this.sent = seq;
        const slot = (seq % COMMAND_LIMIT) * 2;
        this.#commands[slot] = dx;
        this.#commands[slot + 1] = dz;
        this.#advance(dx, dz);
      }
    }
    this.dx = this.x - this.previousX;
    this.dz = this.z - this.previousZ;
    if (this.dx || this.dz) this.distance += Math.hypot(this.dx, this.dz) * .01;
  }

  reconcile(x, z, ack) {
    if (((ack - this.ack) & 65535) > this.pending) return false;
    // A peer moving publishes the whole room, including our unchanged base.
    // The pending commands have already been predicted from exactly that base.
    if (ack === this.ack && x === this.authoritativeX && z === this.authoritativeZ) return false;
    this.authoritativeX = x;
    this.authoritativeZ = z;
    const oldX = this.x, oldZ = this.z;
    this.x = x;
    this.z = z;
    this.ack = ack;
    for (let n = 1; n <= this.pending; n++) {
      const slot = ((ack + n) % COMMAND_LIMIT) * 2;
      this.#advance(this.#commands[slot], this.#commands[slot + 1]);
    }
    const dx = this.x - oldX, dz = this.z - oldZ;
    this.previousX += dx;
    this.previousZ += dz;
    this.offsetX -= dx;
    this.offsetZ -= dz;
    if (this.offsetX ** 2 + this.offsetZ ** 2 > 200 ** 2) {
      this.previousX = this.x;
      this.previousZ = this.z;
      this.offsetX = this.offsetZ = 0;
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
    if ((this.offsetX || this.offsetZ) &&
        !this.navigation.free(Math.round(out.x), Math.round(out.z))) {
      this.offsetX = this.offsetZ = 0;
      out.x = x;
      out.z = z;
    }
    return this.previousDistance + (this.distance - this.previousDistance) * alpha;
  }
}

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

  push(x, z, time) {
    const last = this.#points.at(-1);
    if (last) {
      const gap = time - last.time;
      if (gap <= 0) return false;
      const distance = Math.hypot(x - last.x, z - last.z);
      if (distance > (gap / TICK_MS + 2) * Math.ceil(STEP_CM)) {
        this.#points.length = 0;
        this.#cursor = -Infinity;
        this.#points.push({ x, z, time });
        return true;
      }
      // When an idle room stopped sending frames, hold the last pose until
      // motion could have started instead of blending across the idle period.
      const travelMs = Math.max(3, Math.ceil(distance / Math.ceil(STEP_CM))) * TICK_MS;
      if (distance && gap > travelMs + 3 * TICK_MS)
        this.#points.push({ x: last.x, z: last.z, time: time - travelMs });
    }
    this.#points.push({ x, z, time });
    while (this.#points.length > 16) this.#points.shift();
    return false;
  }

  sample(out, time, frameMs) {
    const points = this.#points;
    let cursor = Math.max(this.#cursor, points[0].time);
    const target = Math.min(time, points.at(-1).time);
    let budget = frameMs * 1.2;
    // A late burst resumes from the last displayed position and catches up
    // through the authoritative segments. Stationary spans cost no budget.
    while (points.length > 1 && cursor < target) {
      const from = points[0], to = points[1];
      const end = Math.min(target, to.time);
      if (from.x === to.x && from.z === to.z) cursor = end;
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
  }
}
