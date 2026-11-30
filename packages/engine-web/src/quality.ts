export interface ResolutionOptions {
  targetHz?: number;
  scales?: readonly number[];
}

/** Hysteretic, refresh-budget-relative scale selection with a post-resize dwell. */
export class AdaptiveResolution {
  readonly scales: readonly number[];
  private index = 0;
  private sampleMs = 0;
  private count = 0;
  private fast = 0;
  private holdMs = 1200;
  private goalMs: number;

  constructor({ targetHz = 60, scales = [1, 0.85, 0.72, 0.6, 0.5] }: ResolutionOptions = {}) {
    if (!scales.length || scales.some((value, i) => !(value > 0 && value <= 1 && (i === 0 || value < scales[i - 1]))))
      throw new RangeError("Scales must be descending fractions");
    this.scales = [...scales];
    this.goalMs = 1000 / 60;
    this.setTargetHz(targetHz);
  }

  get scale() { return this.scales[this.index]; }

  setTargetHz(hz: number) {
    if (!Number.isFinite(hz) || hz < 24 || hz > 360) throw new RangeError("Expected a target from 24 to 360 Hz");
    this.goalMs = 1000 / hz;
    this.reset();
  }

  reset() {
    this.sampleMs = this.count = this.fast = 0;
    this.holdMs = 1200;
  }

  observe(frameMs: number): boolean {
    if (!Number.isFinite(frameMs) || frameMs <= 0) return false;
    // Bound a single observation while retaining sustained foreground overload.
    frameMs = Math.min(frameMs, 250);
    if (this.holdMs > 0) {
      this.holdMs -= frameMs;
      return false;
    }
    this.sampleMs += frameMs;
    this.count++;
    if (this.sampleMs < 1000) return false;
    const mean = this.sampleMs / this.count;
    this.sampleMs = this.count = 0;
    let next = this.index;
    if (mean > this.goalMs * 1.24) next++;
    this.fast = mean < this.goalMs * 1.06 ? this.fast + 1 : 0;
    if (this.fast >= 4) next--;
    next = Math.max(0, Math.min(this.scales.length - 1, next));
    if (next === this.index) return false;
    this.index = next;
    this.reset();
    return true;
  }
}
