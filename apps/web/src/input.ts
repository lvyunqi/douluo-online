import { gamePoint } from "./landscape";
export class Controls {
  private keys = new Set<string>();
  private sx = 0;
  private sy = 0;
  private stickId = -1;
  private attackId = -1;
  private edges = 0;
  private stick: HTMLElement;
  private thumb: HTMLElement;
  private bounds?: DOMRect;
  private baseX = 0;
  private baseY = 0;
  private travel = 1;
  constructor(
    private world: HTMLCanvasElement,
    stick: HTMLElement,
    attack: HTMLButtonElement,
    jump: HTMLButtonElement,
    private allow: () => boolean,
    onInteract: () => void,
  ) {
    this.stick = stick;
    this.thumb = stick.firstElementChild as HTMLElement;
    window.addEventListener("keydown", (e) => {
      if (!allow() || e.altKey || e.ctrlKey || e.metaKey) return;
      if (
        ![
          "KeyW",
          "KeyS",
          "KeyA",
          "KeyD",
          "ArrowUp",
          "ArrowDown",
          "ArrowLeft",
          "ArrowRight",
          "Space",
          "KeyE",
          "KeyJ",
          "ShiftLeft",
          "ShiftRight",
        ].includes(e.code)
      )
        return;
      if (
        e.code === "Space" &&
        document.activeElement instanceof HTMLButtonElement
      )
        return;
      e.preventDefault();
      this.keys.add(e.code);
      if (!e.repeat && e.code === "KeyE") onInteract();
      if (!e.repeat && e.code === "Space") this.edges |= 1;
      if (!e.repeat && e.code === "KeyJ") this.edges |= 4;
    });
    window.addEventListener("keyup", (e) => {
      this.keys.delete(e.code);
    });
    world.addEventListener("pointermove", (e) => this.moveStick(e));
    // Narrow desktop layouts also expose the dial as a mouse control.
    stick.addEventListener("pointerdown", (e) => this.beginStick(e, true));
    attack.addEventListener("pointerdown", (e) => {
      if (this.attackId !== -1 || !allow()) return;
      e.preventDefault();
      this.attackId = e.pointerId;
      attack.setPointerCapture(e.pointerId);
      this.edges |= 1;
    });
    attack.addEventListener("click", (e) => {
      if (e.detail === 0 && allow()) this.edges |= 1;
    });
    jump.addEventListener("pointerdown", (e) => {
      if (!allow() || e.button !== 0) return;
      e.preventDefault();
      this.edges |= 4;
    });
    jump.addEventListener("click", (e) => {
      if (e.detail === 0 && allow()) this.edges |= 4;
    });
    for (const event of [
      "pointerup",
      "pointercancel",
      "lostpointercapture",
    ] as const) {
      world.addEventListener(event, (e) => {
        if (e.pointerId === this.stickId) this.clearStick();
      });
      attack.addEventListener(event, (e) => {
        if (e.pointerId === this.attackId) this.attackId = -1;
      });
    }
    window.addEventListener("blur", () => this.clear());
  }
  beginStick(e: PointerEvent, onDial = false) {
    if (e.button !== 0 || (!onDial && e.pointerType === "mouse")) return false;
    const bounds = this.world.getBoundingClientRect();
    const [x, y] = gamePoint(e.clientX, e.clientY, bounds);
    if (!onDial && x >= this.world.clientWidth * 0.5) return false;
    // A second touch in the movement zone cannot steal the stick or orbit the camera.
    if (this.stickId !== -1 || !this.allow()) return true;
    this.stickId = e.pointerId;
    this.bounds = bounds;
    this.baseX = x;
    this.baseY = y;
    this.stick.classList.add("held");
    this.travel = Math.max(1, this.stick.offsetWidth * 0.32);
    this.stick.style.left = x + "px";
    this.stick.style.top = y + "px";
    this.world.setPointerCapture(e.pointerId);
    return true;
  }
  private moveStick(e: PointerEvent) {
    if (e.pointerId !== this.stickId || !this.bounds) return;
    const [x, y] = gamePoint(e.clientX, e.clientY, this.bounds);
    let dx = x - this.baseX,
      dy = y - this.baseY;
    const distance = Math.hypot(dx, dy);
    if (distance > this.travel) {
      const scale = this.travel / distance;
      dx *= scale;
      dy *= scale;
    }
    const length = Math.min(distance, this.travel);
    const dead = this.travel * 0.13;
    const gain =
      length > dead ? (length - dead) / (length * (this.travel - dead)) : 0;
    this.sx = dx * gain;
    this.sy = dy * gain;
    this.thumb.style.transform = `translate(${dx}px,${dy}px)`;
  }
  private clearStick() {
    this.stickId = -1;
    this.bounds = undefined;
    this.stick.classList.remove("held");
    this.stick.style.left = this.stick.style.top = "";
    this.sx = this.sy = 0;
    this.thumb.style.transform = "";
  }
  clear() {
    this.keys.clear();
    this.edges = 0;
    this.attackId = -1;
    this.clearStick();
  }
  interact() {
    this.edges |= 2;
  }
  axis(
    positive: string,
    altPos: string,
    negative: string,
    altNeg: string,
    analog: number,
  ) {
    return Math.round(
      127 *
        Math.max(
          -1,
          Math.min(
            1,
            (Number(this.keys.has(positive) || this.keys.has(altPos)) -
              Number(this.keys.has(negative) || this.keys.has(altNeg))) *
              (this.keys.has("ShiftLeft") || this.keys.has("ShiftRight")
                ? 1
                : 0.47) +
              analog,
          ),
        ),
    );
  }
  get x() {
    return this.axis("KeyD", "ArrowRight", "KeyA", "ArrowLeft", this.sx);
  }
  get y() {
    return this.axis("KeyS", "ArrowDown", "KeyW", "ArrowUp", this.sy);
  }
  consume() {
    const b =
      this.edges | (this.keys.has("Space") || this.attackId >= 0 ? 1 : 0);
    this.edges = 0;
    return b;
  }
  get magnitudeLimit() {
    return this.stickId < 0 &&
      !this.keys.has("ShiftLeft") &&
      !this.keys.has("ShiftRight")
      ? 60
      : 127;
  }
}
