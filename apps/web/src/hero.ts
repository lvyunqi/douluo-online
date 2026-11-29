import heroUrl from "./assets/tide-swordswoman.png?inline";
import mapleUrl from "./assets/maple-swordswoman.png?no-inline";
import type { Atlas } from "./art";
import {
  FOOT_Y,
  TILE_W,
  TILE_H,
  WALK,
  STRIKE,
  partsAt,
  skinWidth,
  skinHeight,
} from "./hero-rig";
export { poseAt, WALK, STRIKE } from "./hero-rig";
export const heroine = new Image();
heroine.src = heroUrl;
export const artReady = heroine.decode();
export let localSkin = heroine,
  skinName = "潮蓝",
  skinRevision = 0;
let request = 0;
export async function changeSkin(choice: "潮蓝" | "枫衣" | File) {
  const ticket = ++request;
  let image = heroine;
  if (choice !== "潮蓝") {
    image = new Image();
    const file = choice instanceof File;
    if (file) {
      const header = new DataView(await choice.slice(0, 24).arrayBuffer());
      if (
        header.byteLength !== 24 ||
        header.getUint32(0) !== 0x89504e47 ||
        header.getUint32(4) !== 0x0d0a1a0a ||
        header.getUint32(12) !== 0x49484452 ||
        header.getUint32(16) !== skinWidth ||
        header.getUint32(20) !== skinHeight
      )
        throw Error(`请选择 ${skinWidth} × ${skinHeight} 的 PNG 部件图集。`);
    }
    const url = file ? URL.createObjectURL(choice) : mapleUrl;
    try {
      image.src = url;
      await image.decode();
      if (
        image.naturalWidth !== skinWidth ||
        image.naturalHeight !== skinHeight
      )
        throw Error("皮肤图集需要 " + skinWidth + " × " + skinHeight + " 像素");
    } finally {
      if (file) URL.revokeObjectURL(url);
    }
  } else await artReady;
  if (ticket !== request) return false;
  localSkin = image;
  skinName = choice instanceof File ? choice.name : choice;
  skinRevision++;
  return true;
}
export function facing(bodyAngle: number, cameraYaw: number) {
  const relative = Math.atan2(
      Math.sin(bodyAngle - cameraYaw),
      Math.cos(bodyAngle - cameraYaw),
    ),
    octant = Math.round((relative * 4) / Math.PI);
  return { row: Math.abs(octant), flip: octant < 0 };
}
function paintParts(
  g: CanvasRenderingContext2D,
  skin: HTMLImageElement,
  row: number,
  pose: number,
) {
  if (!skin.naturalWidth) return;
  for (const { joint: j, sx, sy, x, y, w, h } of partsAt(row, pose)) {
    g.save();
    g.transform(j.a, j.b, -j.b, j.a, j.x, j.y);
    g.drawImage(skin, sx, sy, w, h, x, y, w, h);
    g.restore();
  }
}
export function paintHero(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  height: number,
  row = 0,
  pose = 0,
  flip = false,
  skin = localSkin,
) {
  const scale = height / TILE_H;
  g.save();
  g.imageSmoothingEnabled = false;
  g.translate(Math.round(x), Math.round(y));
  g.scale(flip ? -scale : scale, scale);
  g.translate(-TILE_W / 2, -FOOT_Y);
  paintParts(g, skin, row, pose);
  g.restore();
}
export function portrait(g: CanvasRenderingContext2D, pose = 0) {
  const c = g.canvas;
  g.clearRect(0, 0, c.width, c.height);
  g.save();
  g.imageSmoothingEnabled = false;
  g.scale(c.width / 56, c.height / 56);
  g.translate(-22, -3);
  paintParts(g, localSkin, 0, pose);
  g.restore();
}
export function heroSheet(atlas: Atlas) {
  const c = document.createElement("canvas");
  c.width = TILE_W * 4;
  c.height = TILE_H + 58;
  const g = c.getContext("2d")!;
  [
    [0, 0],
    [1, 3],
    [2, STRIKE + 5],
    [4, WALK + 4],
  ].forEach(([row, pose], i) =>
    paintHero(g, TILE_W * (i + 0.5), FOOT_Y, TILE_H, row, pose),
  );
  for (const [i, key] of ["guide", "beast", "lamp", "gate", "ruin"].entries())
    atlas.draw(g, key, ((i + 0.5) * c.width) / 5, c.height - 6);
  return c;
}
