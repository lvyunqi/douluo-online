// Shoulder-height units, seconds, Y up and -Z forward. Timing values follow
// the combat-animation study in docs/魂兽文案/疾风狼.md.
export const GALE_WOLF_ACTIONS = Object.freeze({
  bite: { label: "抢步前咬", duration: 1.85, windup: 0.64, active: [[0.74, 0.84]], recovery: 0.94 },
  "side-bite": { label: "侧颈折咬", duration: 2.15, windup: 0.68, active: [[0.80, 0.92]], recovery: 1.00 },
  claw: { label: "单爪斜撕", duration: 2.10, windup: 0.80, active: [[0.89, 1.02]], recovery: 1.10 },
  "double-claw": { label: "双爪交替扒压", duration: 2.75, windup: 0.78, active: [[0.87, 1.00], [1.43, 1.57]], recovery: 1.65 },
  pounce: { label: "短跃扑压", duration: 2.85, windup: 0.82, active: [[1.29, 1.43]], recovery: 1.49 },
  shoulder: { label: "斜身撞肩", duration: 2.45, windup: 0.86, active: [[1.02, 1.16]], recovery: 1.25 },
  "turn-bite": { label: "回身反咬", duration: 2.55, windup: 0.76, active: [[1.10, 1.23]], recovery: 1.32 },
  "hit-light": { label: "轻击踉跄", duration: 1.10, windup: 0, active: [[0.02, 0.10]], recovery: 0.12 },
  "hit-heavy": { label: "重击撑地", duration: 1.95, windup: 0, active: [[0.02, 0.17]], recovery: 0.20 },
});

const ground = 0.040;
const stance = {
  "left-foreleg": [0.15, ground, -0.32], "right-foreleg": [-0.15, ground, -0.32],
  "left-hindleg": [0.17, ground, 0.56], "right-hindleg": [-0.17, ground, 0.56],
};
const zero = [0, 0, 0];
const clamp = (value, low = 0, high = 1) => Math.max(low, Math.min(high, value));
const ease = value => { const t = clamp(value); return t * t * (3 - 2 * t); };

// Each step ends at a footprint in the body's planned position and heading.
// Between steps the footprint stays fixed in model space, including recovery.
const step = (leg, start, end, x = 0, z = 0, lift = 0.10, poses = []) => ({ leg, start, end, x, z, lift, poses });
// Optional paw poses use absolute seconds and offsets from the combat stance.
// They give a strike a held silhouette and a fast directed stroke of its own.
const clips = {
  bite: {
    root: [[0, 0, -0.025, 0], [0.48, 0, -0.17, 0.075], [0.64, 0, -0.18, 0.08],
      [0.78, 0, -0.16, -0.38], [0.85, 0, -0.16, -0.38], [0.98, 0, -0.17, -0.35], [1.54, 0, -0.025, -0.28]],
    pelvis: [[0.48, -0.16, 0, 0], [0.62, -0.17, 0, 0], [0.73, 0.10, 0, 0], [0.90, 0.07, 0, 0], [1.54, 0, 0, 0]],
    spine: [[0.48, -0.12, 0, 0], [0.65, -0.13, 0, 0], [0.76, 0.12, 0, 0], [0.88, 0.10, 0, 0], [1.04, -0.12, 0, 0], [1.54, 0, 0, 0]],
    chest: [[0.50, -0.13, 0, 0], [0.66, -0.14, 0, 0], [0.78, 0.13, 0, 0], [0.86, 0.13, 0, 0], [1.00, -0.17, 0, 0], [1.54, 0, 0, 0]],
    head: [[0.48, 0.28, 0, 0], [0.67, 0.30, 0, 0], [0.79, -0.30, 0, 0], [0.85, -0.30, 0, 0], [1.03, 0.12, 0, 0], [1.54, 0, 0, 0]],
    jaw: [[0, 0], [0.46, -0.49], [0.70, -0.49], [0.79, 0.10], [0.87, 0.10], [1.07, -0.19], [1.54, 0]],
    steps: [step("left-foreleg", 0.17, 0.39, 0.03, 0.08), step("left-foreleg", 0.65, 0.85, 0.03, -0.12, 0.20),
      step("left-hindleg", 0.70, 0.99), step("right-hindleg", 0.82, 1.14),
      step("right-foreleg", 1.02, 1.28), step("left-foreleg", 1.32, 1.56)],
  },
  "side-bite": {
    root: [[0, 0, -0.025, 0], [0.49, -0.045, -0.15, 0.04], [0.68, -0.045, -0.16, 0.04],
      [0.88, -0.08, -0.19, -0.22], [0.96, -0.08, -0.19, -0.22], [1.15, -0.06, -0.16, -0.19], [1.76, -0.04, -0.025, -0.17]],
    pelvis: [[0.48, -0.05, -0.10, -0.03], [0.65, -0.05, -0.10, -0.03], [0.81, 0.03, 0.14, 0.05], [1.76, 0, 0, 0]],
    spine: [[0.50, -0.04, -0.13, 0], [0.68, -0.04, -0.13, 0], [0.84, 0, 0.20, 0], [1.01, 0, 0.20, 0], [1.76, 0, 0, 0]],
    chest: [[0.52, -0.08, -0.18, -0.04], [0.70, -0.08, -0.18, -0.04], [0.88, -0.10, 0.28, 0.06], [0.98, -0.10, 0.28, 0.06], [1.76, 0, 0, 0]],
    head: [[0.50, 0.10, -0.62, -0.12], [0.71, 0.10, -0.62, -0.12], [0.88, -0.10, 0.72, 0.19],
      [0.95, -0.10, 0.72, 0.19], [1.13, 0.08, 0.30, 0.07], [1.76, 0, 0, 0]],
    jaw: [[0, 0], [0.48, -0.48], [0.80, -0.48], [0.88, 0.09], [0.98, 0.09], [1.20, -0.18], [1.76, 0]],
    steps: [step("right-foreleg", 0.17, 0.44, -0.07, 0.07), step("left-foreleg", 0.72, 0.94, 0.05, -0.15, 0.15),
      step("left-hindleg", 1.03, 1.26), step("right-hindleg", 1.28, 1.50),
      step("left-foreleg", 1.52, 1.74), step("right-foreleg", 1.75, 1.89)],
  },
  claw: {
    root: [[0, 0, -0.025, 0], [0.52, -0.075, -0.14, 0.05], [0.80, -0.075, -0.14, 0.05],
      [0.98, 0.015, -0.20, -0.16], [1.08, 0.015, -0.21, -0.16], [1.78, 0, -0.025, -0.11]],
    pelvis: [[0.50, -0.02, -0.13, 0.035], [0.78, -0.02, -0.13, 0.035], [0.91, 0.03, 0.13, -0.04], [1.78, 0, 0, 0]],
    spine: [[0.51, 0.07, -0.17, 0.035], [0.81, 0.07, -0.17, 0.035], [0.95, -0.09, 0.18, -0.05], [1.15, -0.09, 0.13, -0.04], [1.78, 0, 0, 0]],
    chest: [[0.54, 0.15, -0.24, 0.13], [0.82, 0.15, -0.24, 0.13], [0.99, -0.20, 0.22, -0.16], [1.12, -0.20, 0.22, -0.16], [1.78, 0, 0, 0]],
    head: [[0.54, -0.13, 0.24, -0.09], [0.83, -0.13, 0.24, -0.09], [1.04, 0.12, -0.22, 0.08], [1.78, 0, 0, 0]],
    jaw: [[0.49, -0.30], [0.84, -0.30], [1.03, -0.12], [1.78, 0]],
    // The right forepaw and both hind paws carry the raised left shoulder.
    steps: [step("left-foreleg", 0.17, 1.03, -0.09, -0.24, 0, [
      [0.31, 0.36, 0.32, 0.10, -0.45], [0.47, 0.39, 0.99, 0.16, -0.65], [0.72, 0.39, 1.12, 0.08, -0.80],
      [0.83, 0.39, 1.12, -0.02, -0.80], [0.95, -0.02, 0.16, -0.34, 0.50],
    ]), step("left-foreleg", 1.18, 1.41), step("right-foreleg", 1.43, 1.64), step("right-hindleg", 1.66, 1.85)],
  },
  "double-claw": {
    root: [[0, 0, -0.025, 0], [0.53, -0.06, -0.15, 0.04], [0.78, -0.06, -0.15, 0.04],
      [1.01, -0.01, -0.24, -0.12], [1.10, -0.01, -0.24, -0.12], [1.30, 0.06, -0.15, -0.12],
      [1.39, 0.06, -0.15, -0.12], [1.61, 0.01, -0.26, -0.29], [1.74, 0.01, -0.26, -0.29], [2.34, 0, -0.025, -0.23]],
    pelvis: [[0.51, -0.04, -0.10, 0.025], [0.76, -0.04, -0.10, 0.025], [0.92, 0.03, 0.12, -0.03],
      [1.28, -0.04, 0.10, -0.025], [1.39, -0.04, 0.10, -0.025], [1.53, 0.03, -0.12, 0.03], [2.34, 0, 0, 0]],
    spine: [[0.53, 0.06, -0.14, 0.025], [0.79, 0.06, -0.14, 0.025], [0.97, -0.10, 0.14, -0.04],
      [1.30, 0.06, 0.14, -0.025], [1.41, 0.06, 0.14, -0.025], [1.58, -0.11, -0.14, 0.04], [2.34, 0, 0, 0]],
    chest: [[0.55, 0.14, -0.20, 0.11], [0.81, 0.14, -0.20, 0.11], [1.01, -0.19, 0.20, -0.13],
      [1.11, -0.19, 0.20, -0.13], [1.32, 0.14, 0.20, -0.11], [1.42, 0.14, 0.20, -0.11],
      [1.63, -0.21, -0.20, 0.13], [1.76, -0.21, -0.20, 0.13], [2.34, 0, 0, 0]],
    head: [[0.55, -0.10, 0.20, -0.06], [0.82, -0.10, 0.20, -0.06], [1.05, 0.13, -0.17, 0.06],
      [1.34, -0.10, -0.20, 0.06], [1.43, -0.10, -0.20, 0.06], [1.68, 0.15, 0.17, -0.06], [2.34, 0, 0, 0]],
    jaw: [[0.51, -0.33], [1.45, -0.33], [1.67, -0.12], [2.34, 0]],
    steps: [step("left-hindleg", 0.08, 0.28, 0, -0.06), step("right-hindleg", 0.30, 0.50, 0, -0.06),
      step("left-foreleg", 0.22, 1.04, -0.06, -0.18, 0, [
        [0.38, 0.35, 0.30, 0.10, -0.45], [0.53, 0.36, 1.04, 0.12, -0.70],
        [0.81, 0.36, 1.06, 0.02, -0.80], [0.95, -0.02, 0.16, -0.29, 0.45],
      ]), step("right-foreleg", 1.13, 1.64, 0.06, -0.18, 0, [
        [1.22, -0.36, 0.30, 0.10, -0.45], [1.31, -0.36, 1.04, 0.12, -0.70],
        [1.42, -0.36, 1.06, 0.02, -0.80], [1.56, 0.02, 0.12, -0.27, 0.45],
      ]), step("left-hindleg", 1.78, 1.98), step("right-hindleg", 2.00, 2.20),
      step("right-foreleg", 2.04, 2.26), step("left-foreleg", 2.29, 2.48)],
  },
  pounce: {
    // Linear flight segments keep horizontal momentum through the apex.
    root: [[0, 0, -0.025, 0], [0.59, 0, -0.255, 0.10], [0.80, 0, -0.26, 0.10],
      [0.90, 0, 0.06, -0.08], [1.00, 0, 0.39, -0.32, "linear"], [1.10, 0, 0.52, -0.56, "linear"],
      [1.20, 0, 0.43, -0.78, "linear"], [1.30, 0, 0.21, -0.99, "linear"], [1.40, 0, -0.02, -1.15, "linear"],
      [1.51, 0, -0.285, -1.25], [1.63, 0, -0.285, -1.25], [1.90, 0, -0.14, -1.21], [2.50, 0, -0.025, -1.18]],
    pelvis: [[0.59, -0.17, 0, 0], [0.80, -0.18, 0, 0], [0.96, 0.16, 0, 0],
      [1.22, 0.13, 0, 0], [1.51, -0.05, 0, 0], [1.65, -0.05, 0, 0], [2.50, 0, 0, 0]],
    spine: [[0.61, -0.11, 0, 0], [0.82, -0.12, 0, 0], [1.02, 0.15, 0, 0],
      [1.27, 0.04, 0, 0], [1.55, -0.16, 0, 0], [1.70, -0.16, 0, 0], [2.50, 0, 0, 0]],
    chest: [[0.61, -0.10, 0, 0], [0.83, -0.10, 0, 0], [1.06, 0.15, 0, 0],
      [1.31, -0.08, 0, 0], [1.56, -0.19, 0, 0], [1.70, -0.19, 0, 0], [2.50, 0, 0, 0]],
    head: [[0.59, 0.23, 0, 0], [0.84, 0.25, 0, 0], [1.12, -0.22, 0, 0],
      [1.38, -0.12, 0, 0], [1.61, 0.24, 0, 0], [1.76, 0.24, 0, 0], [2.50, 0, 0, 0]],
    jaw: [[0.55, -0.33], [1.28, -0.33], [1.42, 0.07], [1.65, 0.07], [1.95, -0.17], [2.50, 0]],
    steps: [step("left-hindleg", 0.10, 0.30, 0, -0.14, 0.055), step("right-hindleg", 0.31, 0.52, 0, -0.14, 0.055),
      step("left-foreleg", 0.15, 0.37, 0.02, 0.06), step("right-foreleg", 0.39, 0.61, -0.02, 0.06),
      step("left-foreleg", 0.80, 1.40, 0.07, -0.12, 0, [
        [0.94, 0.02, 0.61, 0.15, -0.85], [1.10, 0.07, 1.10, -0.38, -0.20],
        [1.22, 0.07, 0.88, -0.49, 0.08], [1.32, 0.07, 0.36, -0.23, 0.30],
      ]), step("right-foreleg", 0.82, 1.43, -0.07, -0.12, 0, [
        [0.96, -0.02, 0.63, 0.15, -0.85], [1.12, -0.07, 1.10, -0.38, -0.20],
        [1.24, -0.07, 0.85, -0.47, 0.08], [1.35, -0.07, 0.28, -0.20, 0.30],
      ]), step("left-hindleg", 0.855, 1.51, 0.03, 0.15, 0, [
        [0.94, 0, 0.34, 0.14, -0.48], [1.10, 0.02, 0.78, 0.07, -0.65],
        [1.30, 0.02, 0.42, 0.06, -0.30], [1.44, 0.03, 0.04, 0.14, 0],
      ]), step("right-hindleg", 0.87, 1.55, -0.03, 0.15, 0, [
        [0.96, 0, 0.37, 0.16, -0.48], [1.12, -0.02, 0.78, 0.10, -0.65],
        [1.32, -0.02, 0.38, 0.06, -0.30], [1.47, -0.03, 0.015, 0.14, 0],
      ]), step("left-foreleg", 1.94, 2.18), step("right-foreleg", 2.20, 2.44)],
  },
  shoulder: {
    root: [[0, 0, -0.025, 0], [0.34, 0, -0.08, -0.06], [0.68, -0.04, -0.17, -0.13],
      [0.85, -0.04, -0.18, -0.13], [1.10, 0.18, -0.19, -0.58], [1.22, 0.21, -0.25, -0.66],
      [1.36, 0.21, -0.25, -0.66], [2.13, 0.16, -0.025, -0.56]],
    yaw: [[0, 0], [0.68, -0.12], [0.86, -0.12], [1.09, 0.52], [1.24, 0.52], [2.13, 0.10]],
    pelvis: [[0.68, -0.08, -0.11, 0.02], [0.83, -0.08, -0.11, 0.02], [1.03, 0.07, 0.16, -0.05], [2.13, 0, 0, 0]],
    spine: [[0.70, -0.03, -0.08, 0.025], [0.87, -0.03, -0.08, 0.025], [1.07, -0.04, 0.12, -0.07], [2.13, 0, 0, 0]],
    chest: [[0.71, -0.10, -0.09, 0.03], [0.89, -0.10, -0.09, 0.03], [1.10, -0.14, 0.14, -0.17],
      [1.28, -0.19, 0.14, -0.17], [1.43, -0.19, 0.10, -0.12], [2.13, 0, 0, 0]],
    head: [[0.70, 0.12, -0.40, 0.08], [0.91, 0.12, -0.40, 0.08], [1.12, 0.07, -0.51, 0.10], [1.50, 0.12, -0.25, 0.05], [2.13, 0, 0, 0]],
    jaw: [[0.68, -0.24], [0.91, -0.24], [1.12, 0.05], [1.35, 0.05], [1.65, -0.15], [2.13, 0]],
    steps: [step("left-foreleg", 0.09, 0.29), step("right-hindleg", 0.23, 0.43, -0.03, -0.03),
      step("right-foreleg", 0.40, 0.60), step("left-hindleg", 0.55, 0.75, 0.06, 0.02),
      step("left-foreleg", 0.87, 1.10, 0.05, -0.08, 0.18), step("right-hindleg", 0.89, 1.13),
      step("right-foreleg", 1.07, 1.29), step("left-hindleg", 1.12, 1.37),
      step("right-hindleg", 1.39, 1.62, 0, 0, 0.045), step("left-foreleg", 1.51, 1.74),
      step("right-foreleg", 1.77, 2.00), step("left-hindleg", 1.96, 2.18)],
  },
  "turn-bite": {
    root: [[0, 0, -0.025, 0], [0.55, 0, -0.17, 0], [0.76, 0, -0.18, 0],
      [1.16, 0, -0.19, 0], [1.29, 0, -0.19, 0], [1.43, 0, -0.23, 0], [2.21, 0, -0.025, 0]],
    yaw: [[0, 0], [0.76, 0], [0.92, 0.65], [1.16, 1.92, "linear"], [1.29, 1.92]],
    pivot: "left-hindleg",
    pelvis: [[0.54, -0.04, -0.09, 0.025], [0.73, -0.04, -0.09, 0.025], [0.94, 0.02, 0.16, -0.025], [1.20, 0.01, 0, 0], [2.21, 0, 0, 0]],
    spine: [[0.56, -0.03, 0.09, 0], [0.76, -0.03, 0.09, 0], [1.03, 0.01, 0.19, 0], [1.28, -0.05, 0, 0], [2.21, 0, 0, 0]],
    chest: [[0.55, -0.06, 0.18, 0], [0.79, -0.06, 0.18, 0], [1.13, -0.10, 0.22, -0.04], [1.28, -0.15, 0.04, 0], [2.21, 0, 0, 0]],
    head: [[0.52, 0.09, 0.85, 0.05], [0.80, 0.09, 0.85, 0.05], [1.17, -0.22, 0.22, 0.05],
      [1.27, -0.22, 0.22, 0.05], [1.45, 0.16, -0.15, 0], [2.21, 0, 0, 0]],
    jaw: [[0.52, -0.47], [1.10, -0.47], [1.18, 0.10], [1.29, 0.10], [1.52, -0.18], [2.21, 0]],
    steps: [step("right-hindleg", 0.18, 0.46, -0.03, -0.02),
      step("left-foreleg", 0.48, 0.73, 0, 0.08, 0.15), step("right-foreleg", 0.75, 1.12, 0, 0.05, 0.33),
      step("left-foreleg", 0.86, 1.27, 0.02, -0.04, 0, [
        [0.96, 0, 0.30, 0.05, 0.25], [1.10, 0.02, 0.32, -0.02, 0.15],
      ]), step("right-hindleg", 0.86, 1.33, 0, 0, 0.08), step("right-foreleg", 1.23, 1.51),
      step("left-hindleg", 1.61, 1.85), step("left-foreleg", 1.89, 2.14)],
  },
  "hit-light": {
    root: [[0, 0, -0.025, 0], [0.10, -0.055, -0.075, 0.045], [0.30, -0.04, -0.05, 0.05], [0.82, -0.015, -0.025, 0.03]],
    pelvis: [[0.12, 0, -0.055, 0.035], [0.34, 0, -0.025, 0.015], [0.82, 0, 0, 0]],
    spine: [[0.09, -0.045, -0.075, 0.04], [0.32, -0.015, -0.03, 0.01], [0.82, 0, 0, 0]],
    chest: [[0.08, -0.05, -0.09, 0.055], [0.30, -0.02, -0.025, 0], [0.82, 0, 0, 0]],
    head: [[0.09, 0.07, -0.16, -0.04], [0.26, 0.02, -0.07, 0], [0.82, 0, 0, 0]],
    jaw: [[0.08, -0.24], [0.30, -0.12], [0.82, 0]],
    steps: [step("right-foreleg", 0.13, 0.35, -0.03, 0.04), step("right-hindleg", 0.37, 0.60), step("left-foreleg", 0.59, 0.83)],
  },
  "hit-heavy": {
    root: [[0, 0, -0.025, 0], [0.18, -0.04, -0.20, 0.12], [0.43, -0.06, -0.23, 0.15], [0.80, -0.04, -0.14, 0.12], [1.64, -0.02, -0.025, 0.10]],
    pelvis: [[0.18, -0.04, -0.08, 0.03], [0.43, -0.07, -0.04, 0.02], [1.64, 0, 0, 0]],
    spine: [[0.17, -0.07, -0.08, 0.04], [0.45, -0.09, -0.04, 0.02], [1.64, 0, 0, 0]],
    chest: [[0.17, -0.12, -0.10, 0.05], [0.43, -0.12, -0.04, 0.02], [0.90, -0.04, 0, 0], [1.64, 0, 0, 0]],
    head: [[0.17, 0.16, -0.16, -0.04], [0.46, 0.10, -0.06, 0], [1.10, 0.04, 0, 0], [1.64, 0, 0, 0]],
    jaw: [[0.15, -0.32], [0.54, -0.20], [1.10, -0.10], [1.64, 0]],
    steps: [step("left-hindleg", 0.08, 0.31, 0.09, 0.15, 0.060), step("right-hindleg", 0.22, 0.46, -0.09, 0.15, 0.040),
      step("right-foreleg", 0.50, 0.77, -0.04, 0.04), step("left-foreleg", 0.83, 1.10, 0.04, 0.04),
      step("left-hindleg", 1.13, 1.39), step("right-hindleg", 1.39, 1.65)],
  },
};

function track(keys, time, component = 1, initial = 0) {
  if (!keys?.length) return initial;
  let previousTime = 0, previous = initial;
  for (const key of keys) {
    if (time < key[0]) {
      const phase = (time - previousTime) / (key[0] - previousTime);
      const t = key.at(-1) === "linear" ? clamp(phase) : ease(phase);
      return previous + (key[component] - previous) * t;
    }
    previousTime = key[0];
    previous = key[component];
  }
  return previous;
}

function placement(clip, time, point, out) {
  const yaw = track(clip.yaw, time), cos = Math.cos(yaw), sin = Math.sin(yaw);
  let x = track(clip.root, time, 1), z = track(clip.root, time, 3);
  if (clip.pivot) {
    const [px, , pz] = stance[clip.pivot];
    x += px - px * cos - pz * sin;
    z += pz + px * sin - pz * cos;
  }
  out[0] = x + point[0] * cos + point[2] * sin;
  out[1] = point[1];
  out[2] = z - point[0] * sin + point[2] * cos;
  return yaw;
}

export function createGaleWolfActionPose() {
  return {
    root: [0, 0, 0], yaw: 0, pelvis: [0, 0, 0], spine: [0, 0, 0], chest: [0, 0, 0], head: [0, 0, 0],
    jaw: 0, time: 0, finished: false, phase: "windup", active: false,
    feet: Object.fromEntries(Object.keys(stance).map(id => [id, { position: [...stance[id]], contact: true, pitch: 0, yaw: 0 }])),
  };
}

// Compiling footprints once avoids track searches and allocations per foot per frame.
for (const clip of Object.values(clips)) {
  clip.footprints = Object.fromEntries(Object.keys(stance).map(id => [id, []]));
  for (const entry of clip.steps) {
    const base = stance[entry.leg];
    const to = [0, ground, 0];
    const yaw = placement(clip, entry.end, [base[0] + entry.x, ground, base[2] + entry.z], to);
    const list = clip.footprints[entry.leg];
    const from = list.at(-1)?.to ?? base;
    const poses = entry.poses.map(([time, x, y, z, pitch]) => {
      const position = [0, 0, 0];
      placement(clip, time, [base[0] + x, ground + y, base[2] + z], position);
      return [time, ...position, pitch];
    });
    const path = poses.length ? [[entry.start, ...from, 0], ...poses, [entry.end, ...to, 0]] : null;
    list.push({ ...entry, from, fromYaw: list.at(-1)?.yaw ?? 0, to, yaw, path });
  }
}

export function sampleGaleWolfAction(id, seconds, loop, pose) {
  const spec = GALE_WOLF_ACTIONS[id], clip = clips[id];
  const time = loop ? ((seconds % spec.duration) + spec.duration) % spec.duration : clamp(seconds, 0, spec.duration);
  pose.time = time;
  pose.finished = !loop && seconds >= spec.duration;
  pose.phase = time < spec.windup ? "windup" : time < spec.recovery ? "strike" : time < spec.duration - 0.24 ? "recovery" : "settled";
  pose.active = spec.active.some(([start, end]) => time >= start && time <= end);
  pose.yaw = placement(clip, time, zero, pose.root);
  pose.root[1] = track(clip.root, time, 2, -0.025);
  for (const channel of ["pelvis", "spine", "chest", "head"]) {
    for (let axis = 0; axis < 3; axis++) pose[channel][axis] = track(clip[channel], time, axis + 1);
  }
  pose.jaw = track(clip.jaw, time);
  for (const [leg, foot] of Object.entries(pose.feet)) {
    let position = stance[leg];
    foot.contact = true;
    foot.pitch = 0;
    foot.yaw = leg === clip.pivot ? pose.yaw : 0;
    for (const footprint of clip.footprints[leg]) {
      if (time <= footprint.start) break;
      position = footprint.to;
      foot.yaw = footprint.yaw;
      if (time < footprint.end) {
        const phase = (time - footprint.start) / (footprint.end - footprint.start);
        const t = ease(phase), lift = Math.sin(Math.PI * phase) ** 2;
        for (let axis = 0; axis < 3; axis++) {
          foot.position[axis] = footprint.path ? track(footprint.path, time, axis + 1)
            : footprint.from[axis] + (position[axis] - footprint.from[axis]) * t;
        }
        foot.position[1] += footprint.lift * lift;
        foot.contact = false;
        foot.pitch = footprint.path ? track(footprint.path, time, 4)
          : 0.35 * Math.sin(Math.PI * phase) - 0.12 * Math.sin(2 * Math.PI * phase);
        const fromYaw = leg === clip.pivot ? track(clip.yaw, footprint.start) : footprint.fromYaw;
        foot.yaw = fromYaw + (footprint.yaw - fromYaw) * t;
        break;
      }
    }
    if (foot.contact) for (let axis = 0; axis < 3; axis++) foot.position[axis] = position[axis];
  }
  return pose;
}
