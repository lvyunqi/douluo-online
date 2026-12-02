export const WOLF_SKILLS = Object.freeze([
  null,
  { label: "疾行", motion: "shoulder", effect: "dash", travel: 11 },
  { label: "撕裂", motion: "claw", effect: "rend" },
  { label: "穿袭", motion: "shoulder", effect: "dash", travel: 8 },
  { label: "猛扑", motion: "pounce", effect: "pounce", travel: 13 },
  { label: "风刃", motion: "side-bite", effect: "wind-blade", flight: 17 },
  { label: "回旋刃", motion: "side-bite", effect: "wind-blade", flight: 42, returning: true },
  { label: "震吼", motion: "bite" },
  { label: "风障", motion: "alert" },
  { label: "追猎", motion: "alert" },
  { label: "旋风", motion: "turn-bite", effect: "cyclone" },
]);

// Standalone inspection fixtures use the same packet representation as the server.
const testTiming = [
  null, [15, 31, 470, 0], [16, 33, 250, 112], [24, 46, 780, 90], [32, 61, 670, 222],
  [23, 47, 1130, 78], [25, 73, 785, 80], [27, 47, 510, 120], [21, 76, 140, 0],
  [17, 33, 500, 0], [37, 102, 0, 390],
];

export function wolfTrialSample(skill, elapsed, x = 0, z = 0) {
  const timing = testTiming[skill];
  if (!timing || !Number.isFinite(elapsed)) throw new RangeError("无效的疾风狼演武预览");
  const [hit, length, distance, width] = timing;
  const impact = Math.floor(hit * 1000 / 30), duration = Math.floor(length * 1000 / 30);
  const action = { skill, impact, duration, elapsed, x, z, toX: x, toZ: z - distance, width: width / 100 };
  const flightTicks = WOLF_SKILLS[skill].travel;
  const travelMs = flightTicks ? flightTicks * 1000 / 30 : 1;
  const t = flightTicks ? Math.max(0, Math.min(1, (elapsed - impact + travelMs) / travelMs)) : 0;
  return {
    type: "state", hp: 66_500, maxHP: 66_500, sp: 15_300, maxSP: 15_300,
    beastHP: 235_000, beastMaxHP: 235_000, warning: Math.max(0, impact - elapsed),
    down: 0, cast: 0, hit: 0, cooldowns: [0, 0],
    wolf: { x, z: Math.round(z - distance * t), yaw: -Math.PI / 2, moving: false,
      marked: 0, shield: skill === 8 && elapsed >= impact && elapsed <= duration ? 1 : 0,
      action: elapsed <= duration ? action : undefined },
  };
}
