// Skill rules and animation clips have separate tables. A skill id controls combat and effects.
export const WOLF_SKILLS = Object.freeze([
  null,
  { label: "疾行", effect: "dash", travel: 11 },
  { label: "撕裂", effect: "rend" },
  { label: "穿袭", effect: "dash", travel: 8 },
  { label: "猛扑", effect: "pounce", travel: 13 },
  { label: "风刃", effect: "wind-blade", flight: 10, range: 50 },
  { label: "回旋刃", effect: "wind-blade", flight: 42, returning: true },
  { label: "震吼" },
  { label: "风障" },
  { label: "追猎" },
  { label: "旋风", effect: "cyclone" },
]);

// These numeric values match the server's compact motion field, independent of the skill field.
export const WOLF_MOTIONS = Object.freeze([
  null, "bite", "side-bite", "claw", "pounce", "shoulder", "turn-bite", "alert",
]);

export const WOLF_SKILL_MOTIONS = Object.freeze([
  0, 5, 3, 5, 4, 2, 2, 1, 7, 7, 6,
]);

export const WOLF_MOTION_LABELS = Object.freeze({
  bite: "抢步前咬",
  "side-bite": "侧颈折咬",
  claw: "单爪斜撕",
  pounce: "短跃扑压",
  shoulder: "斜身撞肩",
  "turn-bite": "回身反咬",
  alert: "风息警戒",
});

const testTiming = [
  null, [15, 31, 470, 0], [16, 33, 250, 112], [24, 46, 780, 90], [32, 61, 670, 222],
  [19, 31, 5_000, 185], [25, 73, 785, 80], [27, 47, 510, 120], [21, 76, 140, 0],
  [17, 33, 500, 0], [37, 102, 0, 390],
];

const trainingInstance = Object.freeze({
  id: "wolf-6487c92f3a106a2d889bea347e1d0b56",
  ageYears: 7_384,
  rank: 2,
  maxHP: 286_400,
  combatPower: 96_840,
  attack: 11_240,
  defense: 9_410,
  speedCms: 348,
  criticalRateBps: 1_127,
  criticalDamageBps: 16_420,
  windDamageBps: 2_146,
});

export function wolfTrialSample(skill, elapsed, x = 0, z = 0, motion = 0, headingDegrees = 270) {
  const timing = testTiming[skill];
  if (!timing || !Number.isFinite(elapsed) || !Number.isFinite(headingDegrees) ||
      headingDegrees < 0 || headingDegrees >= 360)
    throw new RangeError("无效的疾风狼演武预览");
  const [hit, length, distance, width] = timing;
  const impact = Math.floor(hit * 1000 / 30), duration = Math.floor(length * 1000 / 30);
  const heading = headingDegrees * Math.PI / 180;
  const toX = Math.round(x + Math.cos(heading) * distance);
  const toZ = Math.round(z + Math.sin(heading) * distance);
  const action = {
    skill,
    motion: motion || WOLF_SKILL_MOTIONS[skill],
    started: 1,
    impact,
    duration,
    elapsed,
    x,
    z,
    toX,
    toZ,
    headingDegrees,
    width: width / 100,
  };
  const flightTicks = WOLF_SKILLS[skill].travel;
  const travelMs = flightTicks ? flightTicks * 1000 / 30 : 1;
  const t = flightTicks ? Math.max(0, Math.min(1, (elapsed - impact + travelMs) / travelMs)) : 0;
  return {
    type: "state", hp: 66_500, maxHP: 66_500, sp: 15_300, maxSP: 15_300,
    beastHP: trainingInstance.maxHP, beastMaxHP: trainingInstance.maxHP, warning: Math.max(0, impact - elapsed),
    down: 0, cast: 0, hit: 0, cooldowns: [0, 0],
    wolf: {
      ...trainingInstance,
      attributes: trainingInstance,
      x: Math.round(x + (toX - x) * t),
      z: Math.round(z + (toZ - z) * t),
      yaw: heading,
      moving: false,
      marked: 0,
      shield: skill === 8 && elapsed >= impact && elapsed <= duration ? 1 : 0,
      action: elapsed <= duration ? action : undefined,
    },
  };
}
