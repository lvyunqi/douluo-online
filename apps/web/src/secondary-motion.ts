import { decayFactor } from "@game-engine/web";

// Exact step of a critically damped angular spring with a constant target.
export class DampedSpring {
  value = 0;
  velocity = 0;
  step(target: number, frequency: number, dt: number) {
    const x = this.value - target,
      v = this.velocity + frequency * x;
    const decay = decayFactor(dt, frequency);
    this.value = target + (x + v * dt) * decay;
    this.velocity = (this.velocity - frequency * v * dt) * decay;
    return this.value;
  }
  reset() {
    this.value = this.velocity = 0;
  }
}

export type ChainShape = {
  nodes: readonly (readonly [number, number, number])[];
  damping: number; // per second
  stiffness: number; // restoring acceleration per unit displacement
};

const step = 1 / 60;

export function prepareChain(shape: ChainShape) {
  if (shape.nodes.length < 2) throw Error("A strand needs a root and a tip");
  const rest = Float32Array.from(shape.nodes.flat()),
    lengths = new Float32Array(shape.nodes.length - 1);
  for (let i = 3; i < rest.length; i += 3) {
    const length = Math.hypot(
      rest[i] - rest[i - 3],
      rest[i + 1] - rest[i - 2],
      rest[i + 2] - rest[i - 1],
    );
    if (!(length > 0) || !Number.isFinite(length))
      throw Error("Invalid rest segment");
    lengths[i / 3 - 1] = length;
  }
  return {
    rest,
    lengths,
    retention: decayFactor(step, shape.damping),
    stiffness: shape.stiffness,
  };
}

// Nodes live in the host's local space. Pin the root and project each edge from
// root to tip after prediction. A free-ended decorative strand needs only one pass.
export class StrandMotion {
  private readonly shape: ReturnType<typeof prepareChain>;
  readonly positions: Float32Array;
  private readonly current: Float32Array;
  private readonly previous: Float32Array;
  private accumulated = 0;
  constructor(
    shape: ReturnType<typeof prepareChain>,
    positions = shape.rest.slice(),
  ) {
    this.shape = shape;
    this.positions = positions;
    this.current = shape.rest.slice();
    this.previous = shape.rest.slice();
    positions.set(shape.rest);
  }
  reset() {
    this.current.set(this.shape.rest);
    this.previous.set(this.shape.rest);
    this.positions.set(this.shape.rest);
    this.accumulated = 0;
  }
  advance(dt: number, ax: number, ay: number, az: number) {
    this.accumulated += Math.min(Math.max(dt, 0), 4 * step);
    const { current, previous } = this;
    const { rest, lengths, stiffness, retention } = this.shape;
    while (this.accumulated + 1e-10 >= step) {
      this.accumulated = Math.max(0, this.accumulated - step);
      for (let i = 3; i < current.length; i += 3) {
        for (let k = 0; k < 3; k++) {
          const j = i + k,
            old = current[j];
          const acceleration =
            (k === 0 ? ax : k === 1 ? ay : az) + (rest[j] - old) * stiffness;
          current[j] =
            old + (old - previous[j]) * retention + acceleration * step * step;
          previous[j] = old;
        }
        let dx = current[i] - current[i - 3],
          dy = current[i + 1] - current[i - 2],
          dz = current[i + 2] - current[i - 1];
        let length = Math.hypot(dx, dy, dz);
        if (length < 1e-6) {
          dx = rest[i] - rest[i - 3];
          dy = rest[i + 1] - rest[i - 2];
          dz = rest[i + 2] - rest[i - 1];
          length = lengths[i / 3 - 1];
        }
        const scale = lengths[i / 3 - 1] / length;
        current[i] = current[i - 3] + dx * scale;
        current[i + 1] = current[i - 2] + dy * scale;
        current[i + 2] = current[i - 1] + dz * scale;
      }
    }
    const alpha = this.accumulated / step;
    for (let i = 3; i < current.length; i++)
      this.positions[i] = previous[i] + (current[i] - previous[i]) * alpha;
  }
}
