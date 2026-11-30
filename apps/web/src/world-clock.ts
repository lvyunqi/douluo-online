import { decayFactor } from "@game-engine/web";

// The server runs at 30 Hz and only sends changed snapshots. Extrapolate from
// their receipt time so an idle player sees the same sky as a late joiner.
export const daySeconds = 900;
const startHour = 9;
const tau = Math.PI * 2;
const syncTimeMs = 750;
const maxSyncRate = 0.05;
export function daylightAt(altitude: number) {
  const t = Math.max(0, Math.min(1, (altitude + 0.14) / 0.34));
  return t * t * (3 - 2 * t);
}

export function shaftDaylight(clock: WorldClock, strength: number) {
  if (clock.sun.y <= 0) return 0;
  return (
    strength *
    clock.directVisibility *
    clock.daylight *
    (1 - 0.38 * clock.sun.y)
  );
}

export class WorldClock {
  seconds = 0;
  hour = startHour;
  orbit = 0;
  daylight = 1;
  twilight = 0;
  moonPhase = 1;
  // Direction from a receiver toward the sun. The moon follows the opposite orbit.
  readonly sun = { x: 0, y: 1, z: 0 };
  shadowLevel = 0;
  directVisibility = 0;
  rate = 1;
  resumeRate = 1;
  private previewMs: number | null = null;
  private previewSeconds = 0;
  private calendarSeconds = 0;
  private originMs = 0;
  private filteredOriginMs = 0;
  private targetOriginMs = 0;
  private priorMs = 0;
  private lastTick?: number;
  private ticks = 0;
  private readonly tickMs: number;

  constructor(tickMs = 1000 / 30) {
    this.tickMs = tickMs;
  }

  reset(now: number) {
    this.originMs = this.filteredOriginMs = this.targetOriginMs = this.priorMs =
      now;
    this.lastTick = undefined;
    this.ticks = 0;
    this.previewMs = null;
    this.rate = this.resumeRate = 1;
    this.sample(now);
  }

  setHour(hour: number | null) {
    if (hour !== null) return this.setTime({ hour, rate: 0 });
    this.previewMs = null;
    this.rate = this.resumeRate = 1;
    this.updateCalendar(this.priorMs);
  }

  setTime({ hour, rate }: { hour?: number; rate?: number }) {
    if (hour === undefined && rate === undefined)
      throw Error("请指定时间或倍率");
    if (hour !== undefined && !Number.isFinite(hour))
      throw Error("请输入有效的世界时间");
    if (rate !== undefined && (!Number.isFinite(rate) || rate < 0 || rate > 64))
      throw Error("昼夜倍率范围为 0 至 64");
    this.previewSeconds = this.calendarSeconds;
    if (hour !== undefined) {
      const day = Math.floor(
        this.calendarSeconds / daySeconds + startHour / 24,
      );
      const wrapped = ((hour % 24) + 24) % 24;
      this.previewSeconds = (day + (wrapped - startHour) / 24) * daySeconds;
    }
    this.previewMs = this.priorMs;
    this.rate = rate ?? this.rate;
    if (this.rate > 0) this.resumeRate = this.rate;
    this.updateCalendar(this.priorMs);
  }

  sample(now: number, tick?: number, receivedAt = now) {
    if (tick !== undefined && tick !== this.lastTick) {
      this.ticks +=
        this.lastTick === undefined ? tick : (tick - this.lastTick) >>> 0;
      this.targetOriginMs = receivedAt - this.ticks * this.tickMs;
      if (this.lastTick === undefined)
        this.originMs = this.filteredOriginMs = this.targetOriginMs;
      this.lastTick = tick;
    }
    const dt = Math.max(0, now - this.priorMs);
    const target = this.targetOriginMs;
    if (this.originMs !== target || this.filteredOriginMs !== target) {
      // Exact step of two cascaded exponential filters. A change in packet
      // arrival time changes the correction gradually, including across slow frames.
      const step = dt / syncTimeMs;
      const decay = decayFactor(step, 1);
      const error = this.filteredOriginMs - target;
      const next = target + ((this.originMs - target) + error * step) * decay;
      const limit = dt * maxSyncRate;
      this.originMs += Math.min(limit, Math.max(-limit, next - this.originMs));
      this.filteredOriginMs = target + error * decay;
    }
    this.priorMs = now;
    this.seconds = Math.max(0, (now - this.originMs) / 1000);
    this.updateCalendar(now);
  }

  private updateCalendar(now: number) {
    this.calendarSeconds =
      this.previewMs === null
        ? this.seconds
        : this.previewSeconds +
          (Math.max(0, now - this.previewMs) / 1000) * this.rate;
    const days = this.calendarSeconds / daySeconds;
    this.hour = (((days * 24 + startHour) % 24) + 24) % 24;
    this.orbit = (this.hour / 24 - 0.25) * tau;
    const sin = Math.sin(this.orbit),
      altitude = sin * 0.76;
    this.sun.x = Math.cos(this.orbit);
    this.sun.y = altitude;
    this.sun.z = -sin * Math.sqrt(1 - 0.76 ** 2);
    this.daylight = daylightAt(altitude);
    this.twilight = Math.exp(-((altitude / 0.2) ** 2));
    this.moonPhase = 0.5 + 0.5 * Math.cos((days / 28) * tau);
    const fade = Math.min(1, Math.abs(altitude) / 0.17);
    this.directVisibility = fade * fade * (3 - 2 * fade);
    this.shadowLevel =
      (altitude >= 0 ? 0.87 : 0.14 + 0.18 * this.moonPhase) *
      this.directVisibility;
  }

  snapshot() {
    return {
      hour: +this.hour.toFixed(3),
      daylight: +this.daylight.toFixed(3),
      night: +(1 - this.daylight).toFixed(3),
      twilight: +this.twilight.toFixed(3),
      moonPhase: +this.moonPhase.toFixed(3),
      preview: this.previewMs !== null,
      rate: this.rate,
      source: this.lastTick === undefined ? "local" : "server",
    };
  }
}
