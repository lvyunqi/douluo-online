import { gravityFromApex } from "@game-engine/web";

type Point = readonly [x: number, y: number];
type Ledge = readonly [x: number, y: number, width: number, height: number];

export interface Level {
  name: string;
  width: number;
  spawn: Point;
  ledges: readonly Ledge[];
  lights: readonly Point[];
  exit: Point;
  colors: readonly [string, string, string, string, string, string];
}

export const frameWidth = 384;
export const frameHeight = 216;
export const stepSeconds = 1 / 60;
export const heroWidth = 10;
export const heroHeight = 14;
const speed = 102;
const airtime = 0.72;
const gravity = gravityFromApex(38, airtime);
const launch = -gravity * airtime * 0.5;

export class Runner {
  x = 0;
  y = 0;
  previousX = 0;
  previousY = 0;
  vy = 0;
  face = 1;
  grounded = false;
  deaths = 0;

  spawn(level: Level) {
    this.x = this.previousX = level.spawn[0];
    this.y = this.previousY = level.spawn[1];
    this.vy = 0;
    this.face = 1;
    this.grounded = false;
  }

  step(level: Level, direction: number, jump: boolean) {
    this.previousX = this.x;
    this.previousY = this.y;
    if (direction) this.face = direction;
    let x = Math.max(0, Math.min(level.width - heroWidth, this.x + direction * speed * stepSeconds));
    for (const [left, top, width, height] of level.ledges) {
      if (this.y + heroHeight <= top || this.y >= top + height) continue;
      const right = left + width;
      if (direction > 0 && this.x + heroWidth <= left && x + heroWidth > left)
        x = left - heroWidth;
      if (direction < 0 && this.x >= right && x < right) x = right;
    }
    this.x = x;

    if (jump && this.grounded) this.vy = launch;
    const nextSpeed = this.vy + gravity * stepSeconds;
    let y = this.y + (this.vy + nextSpeed) * 0.5 * stepSeconds;
    this.vy = nextSpeed;
    this.grounded = false;
    for (const [left, top, width, height] of level.ledges) {
      if (x + heroWidth <= left || x >= left + width) continue;
      const floor = top - heroHeight;
      const ceiling = top + height;
      if (this.y <= floor && y >= floor) {
        y = floor;
        this.vy = 0;
        this.grounded = true;
      } else if (this.y >= ceiling && y <= ceiling) {
        y = ceiling;
        this.vy = 0;
      }
    }
    this.y = y;
    if (y > frameHeight + 20) {
      this.deaths++;
      this.spawn(level);
    }
  }
}
