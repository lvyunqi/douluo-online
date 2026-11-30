export interface FrameReport {
  samples: number;
  fps: number | null;
  frameP95Ms: number;
  drawP95Ms: number;
  discardedSteps: number;
}

/** Rolling display-frame samples shared by browser games and debug overlays. */
export class FrameSamples {
  private readonly capacity: number;
  private readonly fpsWindowMs: number;
  private readonly frameTimes: Float32Array;
  private readonly drawTimes: Float32Array;
  private cursor = 0;
  private count = 0;
  private discardedSteps = 0;
  fps: number | null = null;
  private renderedFrames = 0;
  private elapsed = 0;

  constructor(capacity = 240, fpsWindowMs = 500) {
    if (!Number.isInteger(capacity) || capacity < 1)
      throw new RangeError("capacity must be a positive integer");
    if (!Number.isFinite(fpsWindowMs) || fpsWindowMs <= 0)
      throw new RangeError("fpsWindowMs must be a finite positive number");
    this.capacity = capacity;
    this.fpsWindowMs = fpsWindowMs;
    this.frameTimes = new Float32Array(capacity);
    this.drawTimes = new Float32Array(capacity);
  }

  resetRate() {
    this.fps = null;
    this.renderedFrames = this.elapsed = 0;
  }

  /** Record finite non-negative times in milliseconds and any skipped simulation steps. */
  push(
    frameMs: number,
    drawMs: number,
    rendered: boolean,
    discardedSteps = 0,
  ) {
    this.frameTimes[this.cursor] = frameMs;
    this.drawTimes[this.cursor] = drawMs;
    this.cursor = (this.cursor + 1) % this.capacity;
    this.count = Math.min(this.capacity, this.count + 1);
    this.discardedSteps += discardedSteps;
    this.elapsed += frameMs;
    this.renderedFrames += Number(rendered);
    if (this.elapsed < this.fpsWindowMs) return false;
    this.fps = Math.round((this.renderedFrames * 1000) / this.elapsed);
    this.renderedFrames = this.elapsed = 0;
    return true;
  }

  report(): FrameReport {
    const percentile95 = (values: Float32Array) => {
      if (!this.count) return 0;
      const sorted = values.slice(0, this.count).sort();
      return +sorted[Math.ceil(this.count * 0.95) - 1].toFixed(2);
    };
    return {
      samples: this.count,
      fps: this.fps,
      frameP95Ms: percentile95(this.frameTimes),
      drawP95Ms: percentile95(this.drawTimes),
      discardedSteps: this.discardedSteps,
    };
  }
}
