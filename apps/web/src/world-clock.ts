// The server runs at 30 Hz and only sends changed snapshots. Extrapolate from
// their receipt time so an idle player sees the same sky as a late joiner.
export const daySeconds = 900;
const startHour = 9;
const tau = Math.PI * 2;
export function daylightAt(altitude: number) {
  const t = Math.max(0, Math.min(1, (altitude + 0.14) / 0.34));
  return t * t * (3 - 2 * t);
}

export class WorldClock {
  seconds = 0;
  hour = startHour;
  orbit = 0;
  daylight = 1;
  twilight = 0;
  moonPhase = 1;
  private preview: number | null = null;
  private originMs = 0;
  private targetOriginMs = 0;
  private priorMs = 0;
  private lastTick?: number;
  private ticks = 0;

  reset(now: number) {
    this.originMs = this.targetOriginMs = this.priorMs = now;
    this.lastTick = undefined;
    this.ticks = 0;
    this.preview = null;
  }

  setHour(hour: number | null) {
    if (hour !== null && !Number.isFinite(hour))
      throw Error("请输入有效的世界时间");
    this.preview = hour === null ? null : ((hour % 24) + 24) % 24;
  }

  sample(now: number, tick?: number, receivedAt = now) {
    if (tick !== undefined && tick !== this.lastTick) {
      this.ticks +=
        this.lastTick === undefined ? tick : (tick - this.lastTick) >>> 0;
      this.targetOriginMs = receivedAt - this.ticks * (1000 / 30);
      if (this.lastTick === undefined) this.originMs = this.targetOriginMs;
      this.lastTick = tick;
    }
    // Slew at most 10% in either direction, so delayed snapshots cannot
    // reverse particle motion or flash a sunset on network jitter.
    const limit = Math.max(0, now - this.priorMs) * 0.1;
    this.originMs += Math.min(
      limit,
      Math.max(-limit, this.targetOriginMs - this.originMs),
    );
    this.priorMs = now;
    this.seconds = Math.max(0, (now - this.originMs) / 1000);
    const days = this.seconds / daySeconds;
    this.hour = this.preview ?? (days * 24 + startHour) % 24;
    this.orbit = (this.hour / 24 - 0.25) * tau;
    const altitude = Math.sin(this.orbit) * 0.76;
    this.daylight = daylightAt(altitude);
    this.twilight = Math.exp(-((altitude / 0.2) ** 2));
    this.moonPhase = 0.5 + 0.5 * Math.cos((days / 28) * tau);
  }

  snapshot() {
    return {
      hour: +this.hour.toFixed(3),
      daylight: +this.daylight.toFixed(3),
      night: +(1 - this.daylight).toFixed(3),
      twilight: +this.twilight.toFixed(3),
      moonPhase: +this.moonPhase.toFixed(3),
      preview: this.preview !== null,
      source: this.lastTick === undefined ? "local" : "server",
    };
  }
}
