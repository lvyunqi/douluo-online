/** Analytic underdamped impulse response for visual offsets, with time in seconds. */
export class DampedSpring {
  position = 0;
  velocity = 0;
  private readonly damping: number;
  private readonly angularFrequency: number;

  constructor(frequency: number, dampingRatio: number) {
    if (!Number.isFinite(frequency) || frequency <= 0 || !(dampingRatio > 0 && dampingRatio < 1))
      throw new RangeError("Expected a positive angular frequency and damping ratio in (0, 1)");
    this.damping = frequency * dampingRatio;
    this.angularFrequency = frequency * Math.sqrt(1 - dampingRatio * dampingRatio);
  }

  impulse(velocity: number) { this.velocity += velocity; }
  reset() { this.position = this.velocity = 0; }

  step(dt: number) {
    const a = this.damping, w = this.angularFrequency;
    const previous = this.position, slope = (this.velocity + a * previous) / w;
    const sin = Math.sin(w * dt), cos = Math.cos(w * dt);
    const fade = Math.exp(-a * dt), motion = previous * cos + slope * sin;
    this.position = fade * motion;
    this.velocity = fade * (w * (slope * cos - previous * sin) - a * motion);
    return this.position;
  }
}
