export const DAY_SECONDS = 900;
const TAU = 2 * Math.PI;
const NOON_Y = 0.76;
const NOON_Z = Math.sqrt(1 - NOON_Y ** 2);

export function createWorldTime(preview) {
  const sun = { x: 0, y: 0, z: 0 };
  let hour, elapsed = 0, anchor = 0, anchorHour = 9, rate = 1;

  function sample(seconds, unixSeconds) {
    elapsed = seconds;
    const day = preview
      ? anchorHour / 24 + (seconds - anchor) * rate / DAY_SECONDS
      : (unixSeconds % DAY_SECONDS) / DAY_SECONDS;
    hour = (day - Math.floor(day)) * 24;
    const angle = (hour / 24 - 0.25) * TAU;
    const height = Math.sin(angle);
    // The terrain chart uses +X east, -Z north and +Y up.
    sun.x = Math.cos(angle);
    sun.y = height * NOON_Y;
    sun.z = height * NOON_Z;
  }

  sample(0, 0);
  return {
    sun,
    sample,
    get minute() { return Math.floor(hour * 60); },
    setTime(options) {
      if (options === null) {
        anchor = 0;
        anchorHour = 9;
        rate = 1;
      } else {
        const next = options.hour ?? hour;
        const speed = options.rate ?? (options.hour === undefined ? rate : 0);
        if (!Number.isFinite(next) || !Number.isFinite(speed) || speed < 0 || speed > 64)
          throw new RangeError("世界时间需为有限数值，倍率范围为 0 至 64");
        anchor = elapsed;
        anchorHour = ((next % 24) + 24) % 24;
        rate = speed;
      }
      sample(elapsed, 0);
    },
    snapshot() { return { hour, rate, sun: { ...sun }, source: preview ? "preview" : "utc" }; },
  };
}
