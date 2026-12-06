// Hysteresis adapted from Majo no Tabitabi's src/render/dynres.js.
// The quality controller never gates display refreshes or simulation ticks.
import { defaultVideoSettings } from "../video-settings.js";

const DESKTOP = [[0, 1], [1, 0.9], [2, 0.73], [3, 0.58], [3, 0.43]];
const HANDHELD = [[0, 0.84], [1, 0.73], [2, 0.64], [3, 0.54], [3, 0.43]];
const MANUAL = { low: [3, 0.5], balanced: [1, 0.75], high: [0, 1] };
const PROFILES = [
  { antialiasing: "smaa", sharpening: "high", shadows: "high", terrain: "high", vegetation: "high", distance: "high",
    reflection: "high", refraction: true, clouds: true, shafts: true, bloom: true, ao: true },
  { antialiasing: "msaa", sharpening: "low", shadows: "medium", terrain: "medium", vegetation: "medium", distance: "medium",
    reflection: "low", refraction: true, clouds: true, shafts: false, bloom: true, ao: false },
  { antialiasing: "fxaa", sharpening: "off", shadows: "low", terrain: "low", vegetation: "medium", distance: "medium",
    reflection: "off", refraction: false, clouds: false, shafts: false, bloom: false, ao: false },
  { antialiasing: "off", sharpening: "off", shadows: "off", terrain: "low", vegetation: "low", distance: "low",
    reflection: "off", refraction: false, clouds: false, shafts: false, bloom: false, ao: false },
];
const SOFTWARE_RENDERER = /swiftshader|llvmpipe|softpipe|software rasterizer|software renderer|software adapter|basic render driver|\bwarp\b/i;

export function renderDevice(gl) {
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const renderer = gl.getParameter(info?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER);
  return {
    renderer,
    software: SOFTWARE_RENDERER.test(renderer),
    multiDraw: Boolean(gl.getExtension("WEBGL_multi_draw")),
  };
}

export function createRenderQuality(mobile, apply, { software = false } = {}) {
  const levels = mobile ? HANDHELD : DESKTOP;
  const budget = 1 / 60;
  const recoveryWindows = mobile ? 20 : 8;
  const lowest = levels.length - 1;
  // A software rasterizer pays for every pixel on the CPU, so the automatic
  // ladder stays on its lowest rung until a manual preset or force() wins.
  let level = software ? lowest : 0, forced = false, changes = 0;
  let selected = defaultVideoSettings;
  let seconds = 0, frames = 0, overloaded = 0, quiet = 0, severe = 0;
  let sinceChange = Infinity, sinceRaise = Infinity, recovery = recoveryWindows;
  let late = 0, busySeconds = 0;

  function resetSamples() {
    seconds = frames = overloaded = quiet = severe = late = busySeconds = 0;
  }

  function set(next) {
    if (next === level) return;
    level = next;
    changes++;
    sinceChange = 0;
    resetSamples();
    applyEffective();
  }

  function pinned() {
    return software && !forced && selected.preset === "auto";
  }

  function effective() {
    const manual = !forced && MANUAL[selected.preset];
    const [detail, scale] = manual || levels[level];
    const mobileAuto = !manual && !forced && mobile;
    const base = PROFILES[mobileAuto ? Math.min(3, detail + 1) : detail];
    const profile = { ...base };
    if (mobileAuto && detail === 0) {
      Object.assign(profile, { antialiasing: "fxaa", sharpening: "off", shadows: "low", vegetation: "high",
        refraction: false, bloom: false });
    }
    for (const key of Object.keys(base)) {
      const value = selected[key];
      if (value !== "auto") profile[key] = typeof base[key] === "boolean" ? value === "on" : value;
    }
    return { detail, scale: selected.resolution === "auto" ? scale : Number(selected.resolution) / 100, profile };
  }

  function applyEffective() {
    const { detail, scale } = effective();
    apply(detail, scale);
  }

  return {
    update(dt, busy = 0) {
      if (forced || software || selected.preset !== "auto") return;
      if (!(dt > 0) || !Number.isFinite(dt)) {
        resetSamples();
        return;
      }
      // Require consecutive slow frames so a single compile or resume hitch
      // cannot change the quality. Sustained frames over 250 ms still count.
      if (dt >= 0.09) {
        severe++;
        if (severe >= 3 && level < levels.length - 1) {
          if (sinceRaise < 6) recovery = Math.min(64, recovery * 2);
          set(levels.length - 1);
          return;
        }
      } else {
        severe = 0;
      }
      dt = Math.min(dt, 0.5);
      sinceChange += dt;
      sinceRaise += dt;
      frames++;
      seconds += dt;
      if (dt > budget * 1.48) late++;
      busySeconds += busy;
      if (seconds < 1) return;
      const mean = seconds / frames;
      const lateFraction = late / frames;
      const busyFraction = busySeconds / seconds;
      frames = seconds = late = busySeconds = 0;
      overloaded = mean > budget * 1.14 || lateFraction > .12 ? overloaded + 1 : 0;
      quiet = mean < budget * 1.044 && lateFraction <= .04 && (!mobile || busyFraction < .65) ? quiet + 1 : 0;

      if (overloaded >= 2 && sinceChange >= 3 && level < levels.length - 1) {
        if (sinceRaise < 6) recovery = Math.min(64, recovery * 2);
        set(level + 1);
      } else if (level > 0 && quiet >= recovery) {
        sinceRaise = 0;
        set(level - 1);
      } else if (level === 0 && quiet >= 60) {
        recovery = Math.max(recoveryWindows, recovery / 2);
        quiet = 0;
      }
    },
    startLow(lock = false) {
      forced = lock;
      set(levels.length - 1);
    },
    configure(preferences) {
      const previous = selected;
      selected = { ...defaultVideoSettings, ...preferences };
      if (!forced && Object.keys(selected).every((key) => selected[key] === previous[key])) return;
      if (forced || selected.preset !== previous.preset) {
        forced = false;
        level = selected.preset === "low" ? 3 : selected.preset === "balanced" ? 1
          : selected.preset === "high" ? 0 : software ? lowest : 0;
        sinceChange = sinceRaise = Infinity;
        recovery = recoveryWindows;
        resetSamples();
      }
      changes++;
      applyEffective();
    },
    force(next) {
      if (next !== null && (!Number.isInteger(next) || !levels[next]))
        throw new RangeError("未知画质档位");
      forced = next !== null;
      selected = defaultVideoSettings;
      sinceChange = sinceRaise = Infinity;
      recovery = recoveryWindows;
      resetSamples();
      const target = next ?? (software ? lowest : 0);
      if (target === level) applyEffective();
      else set(target);
    },
    resetSamples,
    snapshot() {
      return { level, ...effective(), changes, recovery, preset: selected.preset,
        auto: !forced && selected.preset === "auto", software, pinned: pinned() };
    },
  };
}
