const beds = {
  wind: 0.70,
  forest: 0.72,
  shore: 0.76,
  market: 0.62,
  night: 0.64,
};
const probeInterval = 180;
const fadeTime = 0.26;
const minimumLevel = 0.04;

export function createWorldAmbience() {
  const tracks = Object.fromEntries(Object.keys(beds).map((name) => [name, {
    level: 0, audibleAt: 0, retryAt: 0, buffer: null, loading: false, source: null, gain: null,
  }]));
  const entries = Object.entries(tracks);
  const mix = { wind: 0, forest: 0, shore: 0, market: 0, night: 0 };
  let context, master, resuming = false;
  let volume = 0.7, visible = !document.hidden, nextProbe = 0;

  function activate() {
    if (!visible || !volume || resuming) return;
    const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Audio) return;
    if (!context) {
      try { context = new Audio(); } catch { return; }
      master = context.createGain();
      master.gain.value = volume * volume;
      master.connect(context.destination);
    }
    if (context.state === "running") return;
    resuming = true;
    void context.resume().catch(() => {}).finally(() => {
      resuming = false;
      if (!visible) void context.suspend().catch(() => {});
    });
  }

  function setVolume(value) {
    volume = value;
    if (master) master.gain.setTargetAtTime(visible ? volume * volume : 0, context.currentTime, 0.06);
  }

  function setVisible(value) {
    visible = value;
    if (!context) return;
    const now = context.currentTime;
    master.gain.cancelScheduledValues(now);
    if (visible) {
      master.gain.setTargetAtTime(volume * volume, now, 0.075);
      nextProbe = 0;
      activate();
    } else {
      master.gain.setValueAtTime(0, now);
      void context.suspend().then(() => { if (visible) activate(); }).catch(() => {});
    }
  }

  async function load(name, track) {
    track.loading = true;
    try {
      const response = await fetch(import.meta.env.BASE_URL + "audio/ambience/" + name + ".m4a");
      if (!response.ok) throw new Error("Ambience file unavailable");
      track.buffer = await context.decodeAudioData(await response.arrayBuffer());
    } catch {
      track.retryAt = performance.now() + 30_000;
    } finally {
      track.loading = false;
    }
  }

  function start(track, now) {
    track.gain ??= context.createGain();
    track.gain.gain.cancelScheduledValues(now);
    track.gain.gain.setValueAtTime(0, now);
    track.gain.connect(master);
    const source = context.createBufferSource();
    source.buffer = track.buffer;
    source.loop = true;
    source.connect(track.gain);
    source.start(now);
    track.source = source;
    track.level = 0;
  }

  function stop(track) {
    track.source.stop();
    track.source.disconnect();
    track.gain.disconnect();
    track.source = null;
    track.level = 0;
  }

  function update(now, position, readMix) {
    if (context?.state !== "running" || !visible || now < nextProbe) return;
    nextProbe = now + probeInterval;
    if (volume) readMix(position, mix);
    const at = context.currentTime;
    for (const [name, track] of entries) {
      const target = volume && mix[name] >= minimumLevel ? mix[name] * beds[name] : 0;
      if (target > 0) {
        track.audibleAt = at;
        if (!track.buffer && !track.loading && now >= track.retryAt) void load(name, track);
        if (track.buffer && !track.source) start(track, at);
      }
      if (!track.source) continue;
      if (!target && at - track.audibleAt > 1.6) {
        stop(track);
      } else if (Math.abs(target - track.level) >= 0.012 || !target && track.level) {
        track.level = target;
        track.gain.gain.setTargetAtTime(target, at, fadeTime);
      }
    }
  }

  return {
    activate, setVolume, setVisible, update,
    inspect: () => ({
      state: context?.state ?? "idle",
      volume,
      tracks: Object.fromEntries(entries.map(([name, track]) => [name, {
        level: track.level, active: !!track.source, seconds: track.buffer?.duration ?? 0,
      }])),
    }),
  };
}
