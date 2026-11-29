// Fixed point positions match the native world (64 units per map pixel).
type Movement = (
  map: number,
  x: number,
  y: number,
  dx: number,
  dy: number,
) => number;
const capacity = 64;
export class Prediction {
  private axes = new Int8Array(capacity * 2);
  private maps = new Uint8Array(capacity);
  sent = 0;
  ack = 0;
  tick = 0;
  x = 0;
  y = 0;
  previousX = 0;
  previousY = 0;
  offsetX = 0;
  offsetY = 0;
  dx = 0;
  dy = 0;
  constructor(private move: Movement) {}
  get pending() {
    return (this.sent - this.ack) & 65535;
  }
  private advance(map: number, dx: number, dy: number) {
    const packed = this.move(map, this.x, this.y, dx, dy);
    this.x = packed & 65535;
    this.y = packed >>> 16;
  }
  beginTick() {
    this.previousX = this.x;
    this.previousY = this.y;
    this.dx = this.dy = 0;
  }
  command(map: number, dx: number, dy: number) {
    this.sent = (this.sent + 1) & 65535;
    const slot = this.sent % capacity;
    this.maps[slot] = map;
    this.axes[slot * 2] = dx;
    this.axes[slot * 2 + 1] = dy;
    this.advance(map, dx, dy);
    this.dx = this.x - this.previousX;
    this.dy = this.y - this.previousY;
    return this.sent;
  }
  reconcile(
    map: number,
    x: number,
    y: number,
    ack: number,
    tick: number,
    reset: boolean,
  ) {
    if (((ack - this.ack) & 65535) > this.pending)
      throw Error("输入确认序号无效");
    const oldX = this.x,
      oldY = this.y;
    this.ack = ack;
    this.tick = tick;
    this.x = x;
    this.y = y;
    for (let i = 1; i <= this.pending; i++) {
      const slot = (ack + i) % capacity;
      if (reset) this.maps[slot] = 255;
      if (this.maps[slot] === map)
        this.advance(map, this.axes[slot * 2], this.axes[slot * 2 + 1]);
    }
    const ex = oldX - this.x,
      ey = oldY - this.y;
    if (reset || Math.abs(ex) + Math.abs(ey) > 8 * 64) {
      this.beginTick();
      this.offsetX = this.offsetY = 0;
    } else {
      this.previousX -= ex;
      this.previousY -= ey;
      this.offsetX += ex;
      this.offsetY += ey;
    }
  }
  get full() {
    return this.pending >= capacity;
  }
}
