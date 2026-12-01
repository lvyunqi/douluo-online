import type { ValleyLocomotionPose } from "./valley-locomotion";

// The gait controller starts a cycle on the right foot. Match it to
// right-foot contact in each in-place source clip without moving the IK targets.
const contact = { Walk_Loop: .50, Jog_Fwd_Loop: .53, Sprint_Loop: .58 } as const;
const takeoffEnd = .42;

export function elainaGait(pose: ValleyLocomotionPose, sprinting: boolean) {
  const { jump } = pose;
  if (jump) {
    if (jump.phase >= 1) return { clip: "Jump_Land", phase: .62 * jump.recovery, loop: false };
    if (jump.phase < takeoffEnd)
      return { clip: "Jump_Start", phase: .05 + .95 * jump.phase / takeoffEnd, loop: false };
    return { clip: "Jump_Loop", phase: (jump.phase - takeoffEnd) / (1 - takeoffEnd), loop: false };
  }
  if (pose.mode === "idle") return { clip: "Idle_Loop", phase: undefined, loop: true };
  const clip = pose.mode === "walk" ? "Walk_Loop" : sprinting ? "Sprint_Loop" : "Jog_Fwd_Loop";
  return { clip, phase: (pose.phase + contact[clip]) % 1, loop: true };
}
