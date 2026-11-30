import wardrobe from "../../../../content/avatar-wardrobe.json";
import type { OutfitId } from "./hero-parts";

export const skirtSectors = 32;
export const skirtRows = 13;

export function skirtLength(outfit: OutfitId) {
  const cut = wardrobe[outfit].cut;
  return cut === "hanfu" ? 35.5 : cut === "uniform" ? 15.5 : cut === "long-coat" ? 20.8 : 16.8;
}

/** Front and back half-panels share both side seams and every waist particle.
 * The same pattern is used for render vertices and the simulation rest mesh. */
export function skirtPoint(theta: number, flex: number, length: number) {
  const flare = flex*(.69+.31*flex);
  const long = length > 30;
  const pleat = (.29*Math.cos(12*theta+.20*flex)+.09*Math.cos(24*theta))*flex;
  const hem = flex*flex*(.25*Math.cos(6*theta+.3)+.12*Math.sin(3*theta));
  return [-1+(8.15+(long ? 5.3 : 4.15)*flare+pleat)*Math.cos(theta),
    55-length*flex+hem, (5.25+(long ? 3.3 : 2.45)*flare+pleat)*Math.sin(theta)] as const;
}
