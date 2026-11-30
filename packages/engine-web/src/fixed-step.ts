export interface FixedStepFrame {
  /** Number of simulation steps to run before rendering this frame. */
  steps: number;
  /** Fractional progress toward the next simulation step for interpolation. */
  alpha: number;
  /** Whole overdue steps discarded after a long frame. */
  droppedSteps: number;
}

/**
 * Accumulate display-frame time for a fixed-rate simulation.
 * The accumulator is capped to bound catch-up work after a stalled frame.
 */
export class FixedStepAccumulator {
  private accumulatedMs = 0;
  readonly stepMs: number;
  readonly maxStepsPerFrame: number;

  constructor(stepMs: number, maxStepsPerFrame: number) {
    if (!Number.isFinite(stepMs) || stepMs <= 0)
      throw new RangeError("stepMs must be a finite positive number");
    if (!Number.isInteger(maxStepsPerFrame) || maxStepsPerFrame < 1)
      throw new RangeError("maxStepsPerFrame must be a positive integer");
    this.stepMs = stepMs;
    this.maxStepsPerFrame = maxStepsPerFrame;
  }

  advance(deltaMs: number, out?: FixedStepFrame): FixedStepFrame {
    if (!Number.isFinite(deltaMs))
      throw new RangeError("deltaMs must be a finite number");

    this.accumulatedMs += Math.max(0, deltaMs);
    const capacityMs = this.stepMs * this.maxStepsPerFrame;
    let droppedSteps = 0;
    if (this.accumulatedMs > capacityMs) {
      droppedSteps = Math.floor(
        (this.accumulatedMs - capacityMs) / this.stepMs,
      );
      this.accumulatedMs = capacityMs;
    }

    const boundaryTolerance = this.stepMs * Number.EPSILON * 16;
    const steps = Math.floor(
      (this.accumulatedMs + boundaryTolerance) / this.stepMs,
    );
    this.accumulatedMs = Math.max(
      0,
      this.accumulatedMs - steps * this.stepMs,
    );
    const alpha = this.accumulatedMs / this.stepMs;
    if (!out) return { steps, alpha, droppedSteps };
    out.steps = steps;
    out.alpha = alpha;
    out.droppedSteps = droppedSteps;
    return out;
  }

  reset() {
    this.accumulatedMs = 0;
  }
}
