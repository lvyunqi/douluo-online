export const TICK_MS = 1000 / 30;
export const COMMAND_LIMIT = 64;
const STEP_CM = 500 / 30;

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

  reset(x, z) {
    this.sent = this.ack = 0;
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

// Use the low transit-time envelope so packet arrival jitter does not alter velocity.
export class SnapshotClock {
  push(tick, receivedAt, reset) {
    if (reset || this.origin === undefined) {
      this.origin = tick;
      this.offset = receivedAt;
      this.receivedAt = receivedAt;
      this.frameAt = undefined;
    }
    const time = ((tick - this.origin) >>> 0) * TICK_MS;
    this.offset = Math.min(receivedAt - time, this.offset + Math.max(0, receivedAt - this.receivedAt) * .002);
    this.receivedAt = receivedAt;
    return time;
  }

  sample(now) {
    if (this.origin === undefined) return 0;
    const target = now - this.offset - 200;
    if (this.frameAt === undefined) this.time = target;
    else {
      const dt = Math.max(0, now - this.frameAt);
      const error = target - this.time - dt;
      const limit = dt * .02;
      this.time += dt + Math.max(-limit, Math.min(limit, error * .05));
    }
    this.frameAt = now;
    return this.time;
  }
}

export class GuestTrail {
  #points = [];

  push(x, z, time) {
    const last = this.#points.at(-1);
    if (last) {
      const gap = time - last.time;
      if (gap <= 0) return false;
      const distance = Math.hypot(x - last.x, z - last.z);
      if (distance > (gap / TICK_MS + 2) * Math.ceil(STEP_CM)) {
        this.#points.length = 0;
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
    while (this.#points.length > 8) this.#points.shift();
    return false;
  }

  sample(out, time) {
    const points = this.#points;
    while (points.length > 2 && time >= points[1].time) points.shift();
    const first = points[0], next = points[1];
    const alpha = next ? Math.min(1, Math.max(0, (time - first.time) / (next.time - first.time))) : 0;
    out.x = first.x + (next ? (next.x - first.x) * alpha : 0);
    out.z = first.z + (next ? (next.z - first.z) * alpha : 0);
  }
}
