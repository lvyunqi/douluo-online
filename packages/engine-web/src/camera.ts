export interface OrbitCameraOptions {
  initialYaw?: number;
  initialPitch?: number;
  minPitch?: number;
  maxPitch?: number;
  minZoom?: number;
  maxZoom?: number;
}

/** Renderer-independent orbit state with frame-rate independent settling. */
export class OrbitCamera {
  private currentYaw: number;
  private currentPitch: number;
  private currentZoom: number;
  private goalYaw: number;
  private goalPitch: number;
  private readonly initialYaw: number;
  private readonly initialPitch: number;
  private readonly minPitch: number;
  private readonly maxPitch: number;
  private readonly minZoom: number;
  private readonly maxZoom: number;

  constructor(options: OrbitCameraOptions = {}) {
    const yaw = options.initialYaw ?? 0;
    const pitch = options.initialPitch ?? 0;
    this.minPitch = options.minPitch ?? -Math.PI / 2;
    this.maxPitch = options.maxPitch ?? Math.PI / 2;
    this.minZoom = options.minZoom ?? 0.78;
    this.maxZoom = options.maxZoom ?? 1.65;
    if (
      ![yaw, pitch, this.minPitch, this.maxPitch, this.minZoom, this.maxZoom].every(
        Number.isFinite,
      )
    )
      throw new RangeError("orbit options must be finite");
    if (this.minPitch > this.maxPitch)
      throw new RangeError("pitch bounds must be ordered");
    if (this.minZoom <= 0 || this.minZoom > this.maxZoom)
      throw new RangeError("zoom bounds must be positive and ordered");
    this.currentYaw = this.goalYaw = this.initialYaw = yaw;
    this.currentPitch = this.goalPitch = this.initialPitch = Math.max(
      this.minPitch,
      Math.min(this.maxPitch, pitch),
    );
    this.currentZoom = Math.min(this.maxZoom, Math.max(this.minZoom, 1));
  }

  get yaw() {
    return this.currentYaw;
  }
  get pitch() {
    return this.currentPitch;
  }
  get zoom() {
    return this.currentZoom;
  }

  orbit(deltaYaw: number, deltaPitch = 0) {
    if (!Number.isFinite(deltaYaw) || !Number.isFinite(deltaPitch))
      throw new RangeError("orbit deltas must be finite");
    this.goalYaw += deltaYaw;
    this.goalPitch = Math.max(
      this.minPitch,
      Math.min(this.maxPitch, this.goalPitch + deltaPitch),
    );
  }

  resetOrientation() {
    this.goalPitch = this.initialPitch;
    const offset = this.initialYaw - this.goalYaw;
    this.goalYaw += Math.atan2(Math.sin(offset), Math.cos(offset));
  }

  magnify(delta: number) {
    if (!Number.isFinite(delta)) throw new RangeError("zoom delta must be finite");
    this.currentZoom = Math.min(
      this.maxZoom,
      Math.max(this.minZoom, this.currentZoom * Math.exp(delta)),
    );
  }

  /** Advance visual angles by finite non-negative seconds at a rate per second. */
  update(dt: number, rate = 14) {
    const blend = -Math.expm1(-dt * rate);
    this.currentYaw += (this.goalYaw - this.currentYaw) * blend;
    this.currentPitch += (this.goalPitch - this.currentPitch) * blend;
    if (Math.abs(this.goalPitch - this.currentPitch) < 0.00008)
      this.currentPitch = this.goalPitch;
  }

  settled(epsilon = 0.00008) {
    return (
      Math.abs(this.goalYaw - this.currentYaw) < epsilon &&
      Math.abs(this.goalPitch - this.currentPitch) < epsilon
    );
  }
}
