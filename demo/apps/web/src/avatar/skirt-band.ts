import wardrobe from "../../../../content/avatar-wardrobe.json";
import type { OutfitId } from "./hero-parts";

export const skirtSectors = 32;
export const skirtRows = 9;
export const skirtPanelColumns = skirtSectors / 2;

/** Overlapping front/back panels leave their sides free below the belt. */
export function skirtAngle(column: number) {
  const panel = Math.floor(column / skirtPanelColumns);
  return panel*Math.PI-.12+(Math.PI+.24)*(column%skirtPanelColumns)/(skirtPanelColumns-1);
}

export function skirtLength(outfit: OutfitId) {
  const cut = wardrobe[outfit].cut;
  return cut === "hanfu" ? 35.5 : cut === "uniform" ? 15.5 : cut === "long-coat" ? 20.8 : 16.8;
}

/** The render mesh and simulation share this eased, pleated sewing pattern. */
export function skirtPoint(theta: number, flex: number, length: number) {
  const flare = flex*(.69+.31*flex);
  const long = length > 30;
  const pleat = (.29*Math.cos(12*theta+.20*flex)+.09*Math.cos(24*theta))*flex;
  const hem = flex*flex*(.25*Math.cos(6*theta+.3)+.12*Math.sin(3*theta));
  const ease = (1-Math.exp(-length*flex/4))*(1-flex);
  return [-1+(8.15+4.2*ease+(long ? 5.3 : 4.15)*flare+pleat)*Math.cos(theta),
    55-length*flex+hem, (5.25+ease+(long ? 3.3 : 2.45)*flare+pleat)*Math.sin(theta)] as const;
}
