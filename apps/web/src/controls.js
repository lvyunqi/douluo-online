export class Controls {
  yaw = Math.PI + 0.16;
  pitch = 0.39;
  distance = 7.8;
  stickX = 0;
  stickY = 0;
  keys = new Set();
  constructor(canvas, stick, canPlay) {
    const thumb = stick.lastElementChild;
    const resetStick = () => {
      this.stickX = this.stickY = 0;
      this.stickId = null;
      stick.classList.remove("active");
      stick.removeAttribute("style");
      thumb.removeAttribute("style");
    };
    const reset = this.reset = () => {
      resetStick();
      this.orbitId = null;
      this.keys.clear();
    };
    const movement = /^(Key[WASD]|Arrow(Up|Down|Left|Right))$/;
    addEventListener("keydown", (e) => {
      if (canPlay() && movement.test(e.code)) {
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
        Object.assign(stick.style, {
          left: x + "px",
          top: y - 48 + "px",
          bottom: "auto",
          display: "block",
        });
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
        const x = (px - this.anchorX) / 40,
          y = (py - this.anchorY) / 40,
          mag = Math.max(1, Math.hypot(x, y));
        this.stickX = x / mag;
        this.stickY = y / mag;
        thumb.style.transform =
          "translate(" + this.stickX * 30 + "px," + this.stickY * 30 + "px)";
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
  sample(out) {
    const down = (a, b) => Number(this.keys.has(a) || this.keys.has(b));
    const x =
      this.stickX + down("KeyD", "ArrowRight") - down("KeyA", "ArrowLeft");
    const z = this.stickY + down("KeyS", "ArrowDown") - down("KeyW", "ArrowUp");
    const mag = Math.max(1, Math.hypot(x, z)),
      s = Math.sin(this.yaw),
      c = Math.cos(this.yaw);
    out.x = (x * c + z * s) / mag;
    out.z = (-x * s + z * c) / mag;
  }
}
