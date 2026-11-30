import { FixedStepAccumulator } from "./fixed-step.ts";

export interface FrameSource {
  request(callback: (nowMs: number) => void): number;
  cancel(id: number): void;
  hidden(): boolean;
  subscribeVisibility(callback: () => void): () => void;
}

export interface FixedLoopOptions {
  stepMs: number;
  maxStepsPerFrame: number;
  step(): void;
  render(nowMs: number, deltaMs: number, alpha: number, droppedSteps: number): void;
  visibilityChanged?(): void;
}

function browserFrames(): FrameSource {
  return {
    request: (callback) => requestAnimationFrame(callback),
    cancel: (id) => cancelAnimationFrame(id),
    hidden: () => document.hidden,
    subscribeVisibility(callback) {
      document.addEventListener("visibilitychange", callback);
      return () => document.removeEventListener("visibilitychange", callback);
    },
  };
}

/** Run fixed simulation ticks and one render per display callback. Returns an idempotent stop. */
export function startFixedLoop(
  options: FixedLoopOptions,
  source: FrameSource = browserFrames(),
) {
  const clock = new FixedStepAccumulator(options.stepMs, options.maxStepsPerFrame);
  const frame = { steps: 0, alpha: 0, droppedSteps: 0 };
  let running = true;
  let pending: number | undefined;
  let previousMs: number | undefined;

  function schedule() {
    if (running && pending === undefined && !source.hidden())
      pending = source.request(draw);
  }
  function cancelPending() {
    if (pending === undefined) return;
    source.cancel(pending);
    pending = undefined;
  }
  function draw(nowMs: number) {
    pending = undefined;
    if (!running || source.hidden()) return;
    const deltaMs = previousMs === undefined ? 0 : Math.max(0, nowMs - previousMs);
    previousMs = nowMs;
    clock.advance(deltaMs, frame);
    for (let i = 0; i < frame.steps && running; i++) options.step();
    if (running) options.render(nowMs, deltaMs, frame.alpha, frame.droppedSteps);
    schedule();
  }
  const unsubscribe = source.subscribeVisibility(() => {
    previousMs = undefined;
    clock.reset();
    if (source.hidden()) cancelPending();
    options.visibilityChanged?.();
    schedule();
  });
  schedule();
  return () => {
    if (!running) return;
    running = false;
    cancelPending();
    unsubscribe();
  };
}
