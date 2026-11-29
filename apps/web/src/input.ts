import { gameDelta } from "./landscape";
export class Controls {
  private keys = new Set<string>();
  private sx = 0;
  private sy = 0;
  private stickId = -1;
  private attackId = -1;
  private edges = 0;
  private stick: HTMLElement;
  private thumb: HTMLElement;
  constructor(
    stick: HTMLElement,
    attack: HTMLButtonElement,
    allow: () => boolean,
    onInteract: () => void,
    private onMovementEdge: () => void,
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
      if (!e.repeat && e.code !== "Space" && e.code !== "KeyE")
        this.onMovementEdge();
      if (!e.repeat && e.code === "KeyE") onInteract();
      if (!e.repeat && e.code === "Space") this.edges |= 1;
    });
    window.addEventListener("keyup", (e) => {
      if (this.keys.delete(e.code) && e.code !== "Space" && e.code !== "KeyE")
        this.onMovementEdge();
    });
    const move = (e: PointerEvent) => {
      if (e.pointerId !== this.stickId) return;
      const b = stick.getBoundingClientRect();
      const [x, y] = gameDelta(
        (e.clientX - b.left - b.width / 2) / (b.width * 0.35),
        (e.clientY - b.top - b.height / 2) / (b.height * 0.35),
      );
      const mag = Math.hypot(x, y),
        factor = mag < 0.13 ? 0 : (Math.min(1, mag) - 0.13) / (0.87 * mag);
      const wasMoving = !!(this.sx || this.sy);
      this.sx = x * factor;
      this.sy = y * factor;
      if (wasMoving !== !!(this.sx || this.sy)) this.onMovementEdge();
      this.thumb.style.transform =
        "translate(" +
        this.sx * b.width * 0.27 +
        "px," +
        this.sy * b.height * 0.27 +
        "px)";
    };
    stick.addEventListener("pointerdown", (e) => {
      if (this.stickId !== -1 || !allow()) return;
      this.stickId = e.pointerId;
      stick.setPointerCapture(e.pointerId);
      move(e);
    });
    stick.addEventListener("pointermove", move);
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
    for (const event of [
      "pointerup",
      "pointercancel",
      "lostpointercapture",
    ] as const) {
      stick.addEventListener(event, (e) => {
        if (e.pointerId === this.stickId) this.clearStick();
      });
      attack.addEventListener(event, (e) => {
        if (e.pointerId === this.attackId) this.attackId = -1;
      });
    }
    window.addEventListener("blur", () => this.clear());
  }
  private clearStick() {
    this.stickId = -1;
    this.sx = this.sy = 0;
    this.thumb.style.transform = "";
    this.onMovementEdge();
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
            Number(this.keys.has(positive) || this.keys.has(altPos)) -
              Number(this.keys.has(negative) || this.keys.has(altNeg)) +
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
}
