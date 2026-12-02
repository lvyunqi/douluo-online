const unit = (n: number) => Math.max(-1, Math.min(1, n));

// Render-space flight telemetry (m/s and radians), shared by the pilot and nearby players.
export class ValleyFlightStance {
  drive = 0;
  bank = 0;
  climb = 0;
  boost = 0;
  brake = 0;
  weight = 0;
  breath = 0;
  private speedEnvelope = 0;

  constructor(readonly lead: number) {}

  update(dt: number, seconds: number, f: { speed: number; bank: number; vy: number; gust: number; mode: number }, entering: boolean) {
    if (entering) {
      this.speedEnvelope = f.speed;
      this.drive = this.climb = this.bank = this.boost = this.brake = this.weight = 0;
    }
    const k = -Math.expm1(-8 * dt);
    this.speedEnvelope += (f.speed - this.speedEnvelope) * -Math.expm1(-4 * dt);
    const braking = Math.min(1, Math.max(0, (this.speedEnvelope - f.speed) / 3));
    this.brake += (braking - this.brake) * k;
    this.drive += (unit(f.speed / 26) - this.drive) * k;
    this.bank += (unit(f.bank / .93) - this.bank) * k;
    this.climb += (unit(f.vy / 9) - this.climb) * k;
    this.boost += (f.gust - this.boost) * k;
    this.weight += ((f.mode === 2 ? 0 : 1) - this.weight) * k;
    this.breath = Math.sin(seconds * 2.2) * (1 - .78 * this.drive);
  }
}
