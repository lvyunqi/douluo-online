import type { ValleyLocomotionPose } from "./valley-locomotion";

export type ElainaWalkAction = {
  clip: "Female_Start_Walking" | "Female_Walk" | "Female_Stop_Walking" | "Female_Stop_And_Start_Walking";
  phase: number;
  loop: boolean;
};

// The Source takes are sampled at 30 Hz. Restart begins after both feet
// have settled (frames 42–66 of the combined take).
const transitions = {
  starting: { clip: "Female_Start_Walking", end: 56 / 30 },
  stopping: { clip: "Female_Stop_Walking", end: 46 / 30 },
  restarting: { clip: "Female_Stop_And_Start_Walking", end: 112 / 30 },
} as const;
const restartTime = 66 / 30;
// The IK cycle begins at right-heel contact. The right foot is furthest
// forward at frame 23 of the 35-interval walk cycle.
const contact = 23 / 35;

type Stage = keyof typeof transitions | "idle" | "walking" | "other";

/** Chooses the walk-set transitions while the game continues to own world movement. */
export class ElainaWalkController {
  private stage: Stage = "idle";
  private elapsed = 0;
  private readonly action: ElainaWalkAction = { clip: "Female_Walk", phase: 0, loop: true };

  update(pose: ValleyLocomotionPose, dt: number): ElainaWalkAction | undefined {
    const moving = pose.mode === "walk";
    if (pose.flight || pose.jump || pose.mode === "run") {
      this.stage = "other";
      return undefined;
    }

    if (this.stage === "other") {
      this.stage = moving ? "walking" : "idle";
    } else if (this.stage === "idle" && moving) {
      this.stage = "starting";
      this.elapsed = 0;
    } else if (this.stage === "stopping" && moving) {
      this.stage = "restarting";
      this.elapsed = restartTime;
    } else if (this.stage !== "idle" && this.stage !== "stopping" && !moving) {
      this.stage = "stopping";
      this.elapsed = 0;
    }

    if (this.stage !== "walking" && this.stage !== "idle") {
      const transition = transitions[this.stage];
      this.elapsed += dt;
      if (this.elapsed < transition.end) {
        this.action.clip = transition.clip;
        this.action.phase = this.elapsed / transition.end;
        this.action.loop = false;
        return this.action;
      }
      this.stage = moving ? "walking" : "idle";
    }
    if (this.stage === "idle") return undefined;
    this.action.clip = "Female_Walk";
    this.action.phase = (pose.phase + contact) % 1;
    this.action.loop = true;
    return this.action;
  }

  reset() {
    this.stage = "idle";
    this.elapsed = 0;
  }
}
