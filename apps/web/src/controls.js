import { createTouchTrail } from "./world/touch-trail.js";
import { bindTouchActions } from "./touch-actions.js";
import { BOOST, LAND, TAKEOFF, wrap } from "./world/flight-motion.js";

export const clampCameraPitch = (pitch, overview = false) => Math.max(overview ? 0.36 : -Math.PI / 2, Math.min(1.32, pitch));
export const clampCameraDistance = (distance, overview = false) => Math.max(overview ? 320 : 3.8, Math.min(overview ? 1450 : 16, distance));

export class Controls {
  yaw = Math.PI + 0.16;
  pitch = 0.39;
  distance = 7.8;
  overview = false;
  stickX = 0;
  stickY = 0;
  keys = new Set();
  jumpDeadline;
  flightMode = 0;
  flightRise = 0;
  flightBoost = false;
  flightRequest = false;
  freeLook = false;
  followWeight = 1;
  lastViewTap = null;
  constructor(canvas, stick, actionWheel, canPlay, soulRings = () => {}) {
    const trail = createTouchTrail(stick.querySelector("#touch-trail"));
    const orbitPointers = new Map();
    let pressTimer;
    const resetStick = () => {
      this.stickX = this.stickY = 0;
      this.stickId = null;
      this.flightBoost = false;
      this.boostSince = undefined;
      stick.classList.remove("flight-boost");
      stick.classList.remove("active");
      trail.clear();
    };
    const tapJump = () => {
      this.jumpDeadline = null;
      clearTimeout(pressTimer);
      actionWheel.classList.add("is-pressed");
      pressTimer = setTimeout(() => actionWheel.classList.remove("is-pressed"), 150);
    };
    const cancelActionGesture = bindTouchActions(actionWheel, canPlay, tapJump, {
      toggle: () => { this.flightRequest = true; },
      rise: (value) => { this.flightRise = value; },
    }, soulRings);
    const reset = this.reset = () => {
      resetStick();
      orbitPointers.clear();
      this.lastViewTap = null;
      this.keys.clear();
      this.flightRequest = false;
      this.flightRise = 0;
      this.jumpDeadline = undefined;
      clearTimeout(pressTimer);
      actionWheel.classList.remove("is-pressed");
      cancelActionGesture();
    };
    const movement = /^(Key[WASDZ]|Arrow(Up|Down|Left|Right))$/;
    addEventListener("keydown", (e) => {
      if (!canPlay() || e.altKey || e.ctrlKey || e.metaKey ||
        e.target instanceof Element && e.target.closest("input,textarea,select,[contenteditable],button,a")) return;
      if (e.code === "KeyG") {
        e.preventDefault();
        if (!e.repeat) soulRings();
      } else if (e.code === "KeyR" && this.flightMode) {
        e.preventDefault();
        this.freeLook = false;
      } else if (e.code === "KeyF") {
        e.preventDefault();
        if (!e.repeat) this.flightRequest = true;
      } else if (e.code === "Space") {
        e.preventDefault();
        this.keys.add(e.code);
        if (!this.flightMode && !e.repeat) tapJump();
      } else if (e.code === "KeyC" || e.code === "ShiftLeft" || e.code === "ShiftRight") {
        this.keys.add(e.code);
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
      if (!canPlay() || e.button !== 0) return;
      const [x, y] = point(e);
      const touch = e.pointerType === "touch";
      if (e.pointerType !== "mouse" && x < canvas.clientWidth * 0.42) {
        if (this.stickId != null) return;
        this.stickId = e.pointerId;
        this.anchorX = x;
        this.anchorY = y;
        stick.classList.add("active");
        trail.start(x, y);
      } else {
        const first = orbitPointers.values().next().value;
        if (first && (orbitPointers.size === 2 || !touch || !first.touch)) return;
        if (first) {
          first.tap = false;
          this.lastViewTap = null;
        }
        orbitPointers.set(e.pointerId, { x, y, startX: x, startY: y, start: e.timeStamp, touch, tap: !first });
      }
      canvas.setPointerCapture(e.pointerId);
    };
    canvas.onpointermove = (e) => {
      const orbit = orbitPointers.get(e.pointerId);
      if (e.pointerId !== this.stickId && !orbit) return;
      const [px, py] = point(e);
      if (e.pointerId === this.stickId) {
        const dx = px - this.anchorX;
        const dy = py - this.anchorY;
        const magnitude = Math.max(40, Math.hypot(dx, dy));
        this.stickX = dx / magnitude;
        this.stickY = dy / magnitude;
        trail.move(px, py, dx, dy);
        return;
      }
      if (orbitPointers.size === 1) {
        const pitchSensitivity = orbit.touch ? Math.PI / Math.max(1, canvas.clientHeight) : 0.006;
        if (this.flightMode) {
          if (orbit.tap && Math.hypot(px - orbit.startX, py - orbit.startY) < (orbit.touch ? 5 : 2)) return;
          if (!this.freeLook) this.holdFlightView(this.yaw, this.pitch);
          this.lookYaw -= (px - orbit.x) * .006;
          this.lookPitch = clampCameraPitch(this.lookPitch + (py - orbit.y) * pitchSensitivity);
          orbit.tap = false;
          this.lastViewTap = null;
        } else {
          this.yaw -= (px - orbit.x) * .006;
          this.pitch = clampCameraPitch(this.pitch + (py - orbit.y) * pitchSensitivity, this.overview);
        }
      } else {
        for (const other of orbitPointers.values()) {
          if (other === orbit) continue;
          const before = Math.hypot(orbit.x - other.x, orbit.y - other.y);
          const after = Math.hypot(px - other.x, py - other.y);
          if (before > 1 && after > 1) this.distance = clampCameraDistance(this.distance * before / after, this.overview);
        }
      }
      orbit.x = px;
      orbit.y = py;
    };
    const endPointer = (e) => {
      if (e.pointerId === this.stickId) resetStick();
      const orbit = orbitPointers.get(e.pointerId);
      if (orbit && this.flightMode && orbit.tap && e.type === "pointerup" && e.timeStamp - orbit.start < 300) {
        const [x, y] = point(e);
        const last = this.lastViewTap;
        if (last && last.touch === orbit.touch && e.timeStamp - last.time < 350 && Math.hypot(last.x - x, last.y - y) < 28) {
          this.freeLook = false;
          this.lastViewTap = null;
        } else this.lastViewTap = { x, y, touch: orbit.touch, time: e.timeStamp };
      } else if (orbit) this.lastViewTap = null;
      orbitPointers.delete(e.pointerId);
    };
    canvas.onpointerup = endPointer;
    canvas.onpointercancel = endPointer;
    canvas.onlostpointercapture = endPointer;
    canvas.onwheel = (e) => {
      if (!canPlay()) return;
      e.preventDefault();
      this.distance = clampCameraDistance(this.distance + Math.sign(e.deltaY) * (this.overview ? this.distance * 0.08 : 0.8), this.overview);
    };
  }
  holdFlightView(yaw, pitch) {
    this.freeLook = true;
    this.lookYaw = yaw;
    this.lookPitch = pitch;
  }
  resetFlightView() {
    this.freeLook = false;
    this.followWeight = 1;
    this.lastViewTap = null;
  }
  updateFlightView(flight, dt) {
    // Pointer events accumulate in world space, even if a whole swipe falls between frames.
    const yawDelta = this.freeLook ? this.lookYaw - this.yaw : wrap(flight.heading + Math.PI / 2 - this.yaw);
    const pitch = this.freeLook ? this.lookPitch : .13 + Math.max(-.12, Math.min(.12, -flight.vy * .012));
    const blend = -Math.expm1(-dt * (this.freeLook ? 32 : 4.5));
    this.yaw += yawDelta * blend;
    this.pitch += (pitch - this.pitch) * blend;
    this.followWeight += (Number(!this.freeLook) - this.followWeight) * -Math.expm1(-dt * 7);
  }
  tryJump(now, start) {
    if (this.jumpDeadline === undefined) return;
    // A slow render must not expire the input before simulation first sees it.
    this.jumpDeadline ??= now + 160;
    if (now > this.jumpDeadline || start()) this.jumpDeadline = undefined;
  }
  sampleFlight(out, now, mode, heading) {
    const forward = this.axis("KeyW", "ArrowUp") - this.axis("KeyS", "ArrowDown");
    const side = this.axis("KeyD", "ArrowRight") - this.axis("KeyA", "ArrowLeft");
    const throttle = forward || flightAxis(-this.stickY);
    const stickTurn = flightAxis(this.stickX);
    const turn = side || stickTurn * (.68 + .32 * Math.abs(stickTurn));
    const push = -this.stickY;
    if (mode === 1 && this.stickId != null && push >= .85) {
      this.boostSince ??= now;
      if (now - this.boostSince >= 180) this.flightBoost = true;
    } else {
      this.boostSince = undefined;
      if (mode !== 1 || push < .70) this.flightBoost = false;
    }
    out.turn = Math.round(turn * 127);
    out.throttle = Math.round(throttle * 127);
    out.rise = Math.round((mode ? this.flightRise || (Number(this.keys.has("Space")) - Number(this.keys.has("KeyC"))) : 0) * 127);
    out.yaw = Math.round(wrap(heading) * 10000);
    out.flags = (this.flightRequest ? (mode ? LAND : TAKEOFF) : 0) |
      (throttle > 0 && (this.flightBoost || this.axis("ShiftLeft", "ShiftRight")) ? BOOST : 0);
  }
  axis(a, b) {
    return Number(this.keys.has(a) || this.keys.has(b));
  }
  sample(out, movementPace) {
    const keyX = this.axis("KeyD", "ArrowRight") - this.axis("KeyA", "ArrowLeft");
    const keyZ = this.axis("KeyS", "ArrowDown") - this.axis("KeyW", "ArrowUp");
    const keyboard = keyX !== 0 || keyZ !== 0;
    const x = keyboard ? keyX : this.stickX, z = keyboard ? keyZ : this.stickY;
    const mag = Math.hypot(x, z);
    const keyStrength = this.keys.has("KeyZ") ? .26 : 1;
    out.strength = keyboard ? keyStrength : Math.min(1, mag);
    const speed = mag > 0 ? movementPace(out.strength) / mag : 0;
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    out.x = (x * c + z * s) * speed;
    out.z = (-x * s + z * c) * speed;
  }
}

const flightAxis = (value) => Math.sign(value) * Math.max(0, (Math.abs(value) - .08) / .92);
