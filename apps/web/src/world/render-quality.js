// Hysteresis adapted from Majo no Tabitabi's src/render/dynres.js.
// The quality controller never gates display refreshes or simulation ticks.
const DESKTOP = [[0, 1], [1, 0.9], [2, 0.73], [3, 0.58], [3, 0.43]];
const HANDHELD = [[0, 1], [1, 1], [2, 0.76], [3, 0.58], [3, 0.43]];
const SOFTWARE_RENDERER = /swiftshader|llvmpipe|softpipe|software rasterizer|basic render driver|\bwarp\b/i;

export function renderDevice(gl) {
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const renderer = gl.getParameter(info?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER);
  return {
    renderer,
    software: SOFTWARE_RENDERER.test(renderer),
    multiDraw: Boolean(gl.getExtension("WEBGL_multi_draw")),
  };
}

export function createRenderQuality(mobile, apply) {
  const levels = mobile ? HANDHELD : DESKTOP;
  const budget = 1 / 60;
  let level = 0, forced = false, changes = 0;
  let seconds = 0, frames = 0, overloaded = 0, quiet = 0, severe = 0;
  let sinceChange = Infinity, sinceRaise = Infinity, recovery = 8;

  function resetSamples() {
    seconds = frames = overloaded = quiet = severe = 0;
  }

  function set(next) {
    if (next === level) return;
    apply(...levels[next]);
    level = next;
    changes++;
    sinceChange = 0;
    resetSamples();
  }

  return {
    update(dt) {
      if (forced) return;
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
      if (seconds < 1) return;
      const mean = seconds / frames;
      frames = seconds = 0;
      overloaded = mean > budget * 1.14 ? overloaded + 1 : 0;
      quiet = mean < budget * 1.044 ? quiet + 1 : 0;

      if (overloaded >= 2 && sinceChange >= 3 && level < levels.length - 1) {
        if (sinceRaise < 6) recovery = Math.min(64, recovery * 2);
        set(level + 1);
      } else if (level > 0 && quiet >= recovery) {
        sinceRaise = 0;
        set(level - 1);
      } else if (level === 0 && quiet >= 60) {
        recovery = Math.max(8, recovery / 2);
        quiet = 0;
      }
    },
    startLow(lock = false) {
      forced = lock;
      set(levels.length - 1);
    },
    force(next) {
      if (next !== null && (!Number.isInteger(next) || !levels[next]))
        throw new RangeError("未知画质档位");
      forced = next !== null;
      sinceChange = sinceRaise = Infinity;
      recovery = 8;
      resetSamples();
      set(next ?? 0);
    },
    resetSamples,
    snapshot() {
      const [detail, scale] = levels[level];
      return { level, detail, scale, changes, recovery, auto: !forced };
    },
  };
}
