import { createTouchTrail } from "./world/touch-trail.js";
import { valleyPace } from "../../../demo/apps/web/src/avatar/valley-gait";

export class Controls {
  yaw = Math.PI + 0.16;
  pitch = 0.39;
  distance = 7.8;
  stickX = 0;
  stickY = 0;
  keys = new Set();
  jumpQueuedAt = -Infinity;
  constructor(canvas, stick, jumpButton, canPlay) {
    const trail = createTouchTrail(stick.querySelector("#touch-trail"));
    let pressUntil = 0, pressTimer;
    const resetStick = () => {
      this.stickX = this.stickY = 0;
      this.stickId = null;
      stick.classList.remove("active");
      trail.clear();
    };
    const reset = this.reset = () => {
      resetStick();
      this.orbitId = null;
      this.keys.clear();
      this.jumpQueuedAt = -Infinity;
      clearTimeout(pressTimer);
      jumpButton.classList.remove("is-pressed");
    };
    const queueJump = () => {
      this.jumpQueuedAt = performance.now();
      pressUntil = this.jumpQueuedAt + 150;
      clearTimeout(pressTimer);
      jumpButton.classList.add("is-pressed");
    };
    const releaseJump = () => {
      clearTimeout(pressTimer);
      pressTimer = setTimeout(() => jumpButton.classList.remove("is-pressed"), Math.max(0, pressUntil - performance.now()));
    };
    jumpButton.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || !canPlay()) return;
      jumpButton.setPointerCapture(event.pointerId);
      queueJump();
    });
    jumpButton.addEventListener("lostpointercapture", releaseJump);
    const tapJump = () => {
      queueJump();
      releaseJump();
    };
    jumpButton.addEventListener("click", (event) => { if (event.detail === 0 && canPlay()) tapJump(); });
    const movement = /^(Key[WASDZ]|Shift(Left|Right)|Arrow(Up|Down|Left|Right))$/;
    addEventListener("keydown", (e) => {
      if (!canPlay()) return;
      if (e.code === "Space") {
        e.preventDefault();
        if (!e.repeat) tapJump();
      } else if (movement.test(e.code)) {
        e.preventDefault();
        this.keys.add(e.code);
      }
    });
    addEventListener("keyup", (e) => this.keys.delete(e.code));
    addEventListener("blur", reset);
    addEventListener("orientationchange", reset);
    document.addEventListener("fullscreenchange", reset);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) reset();
    });
    function point(event) {
      const bounds = canvas.getBoundingClientRect();
      const x = event.clientX - bounds.left;
      const y = event.clientY - bounds.top;
      return canvas.parentElement.classList.contains("landscape-fallback")
        ? [y, bounds.width - x]
        : [x, y];
    }
    canvas.onpointerdown = (e) => {
      if (!canPlay()) return;
      const [x, y] = point(e);
      canvas.setPointerCapture(e.pointerId);
      if (
        e.pointerType !== "mouse" &&
        x < canvas.clientWidth * 0.42 &&
        this.stickId == null
      ) {
        this.stickId = e.pointerId;
        this.anchorX = x;
        this.anchorY = y;
        stick.classList.add("active");
        trail.start(x, y);
      } else if (this.orbitId == null) {
        this.orbitId = e.pointerId;
        this.lastX = x;
        this.lastY = y;
      }
    };
    canvas.onpointermove = (e) => {
      if (e.pointerId !== this.stickId && e.pointerId !== this.orbitId) return;
      const [px, py] = point(e);
      if (e.pointerId === this.stickId) {
        const dx = px - this.anchorX;
        const dy = py - this.anchorY;
        const magnitude = Math.max(40, Math.hypot(dx, dy));
        this.stickX = dx / magnitude;
        this.stickY = dy / magnitude;
        trail.move(px, py, dx, dy);
      } else if (e.pointerId === this.orbitId) {
        this.yaw -= (px - this.lastX) * 0.006;
        this.pitch = Math.max(
          0.1,
          Math.min(1.32, this.pitch + (py - this.lastY) * 0.006),
        );
        this.lastX = px;
        this.lastY = py;
      }
    };
    const endPointer = (e) => {
      if (e.pointerId === this.stickId) resetStick();
      if (e.pointerId === this.orbitId) this.orbitId = null;
    };
    canvas.onpointerup = endPointer;
    canvas.onpointercancel = endPointer;
    canvas.onlostpointercapture = endPointer;
    canvas.onwheel = (e) => {
      if (!canPlay()) return;
      e.preventDefault();
      this.distance = Math.max(
        3.8,
        Math.min(16, this.distance + Math.sign(e.deltaY) * 0.8),
      );
    };
  }
  takeJump(now, available) {
    if (this.jumpQueuedAt === -Infinity) return false;
    if (available || now - this.jumpQueuedAt > 160) this.jumpQueuedAt = -Infinity;
    return available;
  }
  sample(out) {
    const down = (a, b) => Number(this.keys.has(a) || this.keys.has(b));
    const keyX = down("KeyD", "ArrowRight") - down("KeyA", "ArrowLeft");
    const keyZ = down("KeyS", "ArrowDown") - down("KeyW", "ArrowUp");
    const keyboard = keyX !== 0 || keyZ !== 0;
    const x = keyboard ? keyX : this.stickX, z = keyboard ? keyZ : this.stickY;
    const mag = Math.hypot(x, z);
    const keyStrength = down("ShiftLeft", "ShiftRight") ? 1 : this.keys.has("KeyZ") ? .26 : .65;
    out.strength = keyboard ? keyStrength : Math.min(1, mag);
    const speed = mag > 0 ? valleyPace(out.strength) / mag : 0;
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    out.x = (x * c + z * s) * speed;
    out.z = (-x * s + z * c) * speed;
  }
}
