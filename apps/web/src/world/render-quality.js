// Hysteresis adapted from Majo no Tabitabi's src/render/dynres.js.
// The quality controller never gates display refreshes or simulation ticks.
const DESKTOP = [[0, 1], [0, 0.9], [0, 0.78], [0, 0.66]];
const HANDHELD = [[0, 1], [1, 1], [2, 1], [2, 0.88], [2, 0.74], [2, 0.62]];

export function createRenderQuality(mobile, apply) {
  const levels = mobile ? HANDHELD : DESKTOP;
  const budget = 1 / 60;
  let level = 0, forced = false, changes = 0;
  let seconds = 0, frames = 0, overloaded = 0, quiet = 0;
  let sinceChange = Infinity, sinceRaise = Infinity, recovery = 8;

  function resetSamples() {
    seconds = frames = overloaded = quiet = 0;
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
      if (!(dt > 0) || dt > 0.25) {
        resetSamples();
        return;
      }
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
