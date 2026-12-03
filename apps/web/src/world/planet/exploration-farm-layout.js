// Village-local coordinates in metres. Positive Z points toward the approach.
// The renderer and ground-cover mask share these beds, including the clear margin.
const layouts = {
  // Millbrook already borders the original rice paddies. Use the open ground behind the houses.
  millbrook: [[-18, -37, 22, 15, "barley"], [18, -36, 20, 14, "greens"]],
  field: [
    [-18, 29, 25, 22, "barley"], [18, 27, 21, 18, "greens"], [-34, -2, 14, 34, "barley"],
  ],
  forest: [
    [18, 29, 22, 21, "greens"], [34, -1, 15, 27, "roots"],
  ],
  desert: [
    [13, 31, 14, 22, "irrigated"], [30, 28, 15, 15, "irrigated"],
  ],
  snow: [
    [16, 31, 12, 13, "winter"], [30, 24, 12, 11, "winter"],
  ],
  coast: [
    [33, 4, 14, 19, "greens"], [16, -29, 12, 15, "roots"],
  ],
};

export const farmMaskMargin = 2.5;

export function villagePlots({ id, kind, theme }) {
  if (kind === "harbor") return layouts.coast;
  if (id === "exploration-millbrook") return layouts.millbrook;
  return kind === "village" ? layouts[theme] ?? layouts.field : [];
}
