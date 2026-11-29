import layout from "../../../content/hero-skin.json";

export const headSlot = layout.slots.findIndex(({ name }) => name === "head");
export const skinWidth = layout.width,
  skinHeight = layout.height;
export const templateName = `hero-template-v${layout.version}.png`;
export const handRig = layout.handRig;
type Tile = {
  name: string;
  rect: number[];
  views: number[][];
  sides?: number[];
};
type Format = {
  width: number;
  height: number;
  tiles: Tile[];
  fullHeads: boolean;
};

// Before v3 a weapon column sat between the right arm and the head.
// Keep only body slots, preserving every original per-direction tile.
function historical(width: 460 | 1056): Format {
  const fullHeads = width === 1056;
  const compactX = [0, 28, 56, 140, 212, 252, 280, 360, 424, 424, 424];
  return {
    width,
    height: 440,
    fullHeads,
    tiles: layout.slots.map(({ name, rect }, i) => {
      const col = i < headSlot ? i : i + 1;
      const x = fullHeads ? col * 88 : compactX[i];
      const y = !fullHeads && i > headSlot ? (i - headSlot - 1) * 28 : 0;
      const region =
        fullHeads && i > headSlot
          ? layout.slots[headSlot].rect
          : i === 5 || i === 6
            ? [...rect.slice(0, 3), i === 5 ? 37 : 38]
            : rect;
      return {
        name,
        rect: region,
        views: Array.from({ length: 5 }, (_, row) => [x, y + row * 88]),
      };
    }),
  };
}
const formats = [
  {
    width: skinWidth,
    height: skinHeight,
    tiles: layout.slots,
    fullHeads: false,
  },
  historical(460),
  historical(1056),
];
export function skinFormat(width: number): Format {
  const format = formats.find((f) => f.width === width);
  if (!format) throw Error("无法识别皮肤布局");
  return format;
}
export const supportsSkin = (width: number, height: number) =>
  formats.some((f) => f.width === width && f.height === height);
