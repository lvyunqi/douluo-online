import heroUrl from "./assets/tide-swordswoman.png?inline";
import type { Atlas } from "./art";
export const TILE_W = 104,
  TILE_H = 140,
  COLS = 6,
  ROWS = 5;
export const heroine = new Image();
heroine.src = heroUrl;
export const artReady = heroine.decode();
export function facing(bodyAngle: number, cameraYaw: number) {
  const relative = Math.atan2(
    Math.sin(bodyAngle - cameraYaw),
    Math.cos(bodyAngle - cameraYaw),
  );
  const octant = Math.round((relative * 4) / Math.PI);
  return { row: Math.abs(octant), flip: octant < 0 };
}
export function poseAt(
  now: number,
  id: number,
  walking: boolean,
  swingAt: number,
) {
  if (now - swingAt >= 0 && now - swingAt < 200) return 3;
  if (walking) return (Math.floor(now / 150) % 2) + 1;
  const t = (now + id * 773) % 3800;
  return t > 2640 && t < 2780 ? 4 : t > 2800 && t < 3670 ? 5 : 0;
}
export function paintHero(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  height: number,
  row = 0,
  pose = 0,
  flip = false,
) {
  if (!heroine.naturalWidth) return;
  const w = (height * TILE_W) / TILE_H;
  g.save();
  g.imageSmoothingEnabled = false;
  g.translate(Math.round(x), Math.round(y));
  if (flip) g.scale(-1, 1);
  g.drawImage(
    heroine,
    pose * TILE_W,
    row * TILE_H,
    TILE_W,
    TILE_H,
    -w * 0.5,
    (-height * 134) / TILE_H,
    w,
    height,
  );
  g.restore();
}
export function portrait(g: CanvasRenderingContext2D, pose = 0) {
  if (!heroine.naturalWidth) return;
  const c = g.canvas;
  g.clearRect(0, 0, c.width, c.height);
  g.imageSmoothingEnabled = false;
  g.drawImage(heroine, TILE_W * pose + 22, 3, 56, 56, 0, 0, c.width, c.height);
}
export function heroSheet(atlas: Atlas) {
  const c = document.createElement("canvas");
  c.width = TILE_W * 4;
  c.height = TILE_H + 58;
  const g = c.getContext("2d")!;
  [
    [0, 0],
    [1, 5],
    [2, 3],
    [4, 1],
  ].forEach(([row, frame], i) =>
    paintHero(g, TILE_W * (i + 0.5), 134, TILE_H, row, frame),
  );
  g.imageSmoothingEnabled = false;
  for (const [i, key] of ["guide", "beast", "lamp", "gate", "ruin"].entries())
    atlas.draw(g, key, ((i + 0.5) * c.width) / 5, c.height - 6);
  return c;
}
