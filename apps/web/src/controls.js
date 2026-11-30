export class Controls {
  yaw = Math.PI + 0.16;
  pitch = 0.39;
  distance = 7.8;
  stickX = 0;
  stickY = 0;
  keys = new Set();
  constructor(canvas, stick) {
    const thumb = stick.lastElementChild;
    const reset = () => {
      this.stickX = this.stickY = 0;
      this.stickId = this.orbitId = null;
      this.keys.clear();
      stick.classList.remove("active");
      stick.removeAttribute("style");
      thumb.removeAttribute("style");
    };
    const movement = /^(Key[WASD]|Arrow(Up|Down|Left|Right))$/;
    addEventListener("keydown", (e) => {
      if (movement.test(e.code)) {
        e.preventDefault();
        this.keys.add(e.code);
      }
    });
    addEventListener("keyup", (e) => this.keys.delete(e.code));
    addEventListener("blur", reset);
    addEventListener("orientationchange", reset);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) reset();
    });
    canvas.onpointerdown = (e) => {
      canvas.setPointerCapture(e.pointerId);
      if (
        e.pointerType !== "mouse" &&
        e.clientX < innerWidth * 0.42 &&
        this.stickId == null
      ) {
        this.stickId = e.pointerId;
        this.anchorX = e.clientX;
        this.anchorY = e.clientY;
        stick.classList.add("active");
        Object.assign(stick.style, {
          left: e.clientX + "px",
          top: e.clientY - 48 + "px",
          bottom: "auto",
          display: "block",
        });
      } else if (this.orbitId == null) {
        this.orbitId = e.pointerId;
        this.lastX = e.clientX;
        this.lastY = e.clientY;
      }
    };
    canvas.onpointermove = (e) => {
      if (e.pointerId === this.stickId) {
        const x = (e.clientX - this.anchorX) / 40,
          y = (e.clientY - this.anchorY) / 40,
          mag = Math.max(1, Math.hypot(x, y));
        this.stickX = x / mag;
        this.stickY = y / mag;
        thumb.style.transform =
          "translate(" + this.stickX * 30 + "px," + this.stickY * 30 + "px)";
      } else if (e.pointerId === this.orbitId) {
        this.yaw -= (e.clientX - this.lastX) * 0.006;
        this.pitch = Math.max(
          0.1,
          Math.min(1.32, this.pitch + (e.clientY - this.lastY) * 0.006),
        );
        this.lastX = e.clientX;
        this.lastY = e.clientY;
      }
    };
    canvas.onlostpointercapture = (e) => {
      if (e.pointerId === this.stickId) {
        this.stickId = null;
        this.stickX = this.stickY = 0;
        stick.classList.remove("active");
        stick.removeAttribute("style");
        thumb.removeAttribute("style");
      }
      if (e.pointerId === this.orbitId) this.orbitId = null;
    };
    canvas.onwheel = (e) => {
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
