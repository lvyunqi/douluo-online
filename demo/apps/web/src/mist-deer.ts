import type { StrandPart } from "./strand-splats";

// Rest nodes are in the same coordinates as figure("beast"). The root sits on
// the antler fork or rump; species can share the solver with different anchors.
export const mistDeerStrands: StrandPart[] = [
  ...[-1, 1].map(
    (s): StrandPart => ({
      nodes: [
        [s * 4.4, 18.4, 5.3],
        [s * 4.9, 17.2, 5.1],
        [s * 5.1, 15.7, 4.7],
        [s * 5.4, 14.4, 4.0],
        [s * 5.8, 13.5, 3.1],
      ],
      damping: 5.5,
      stiffness: 18,
      response: 1.1,
      radius: 0.46,
      tipRadius: 0.22,
      color: "#a3b799",
      tipColor: "#f4dba4",
    }),
  ),
  {
    nodes: [
      [0, 9.3, -4.9],
      [0, 9.9, -5.8],
      [0, 9.5, -7.1],
      [0.2, 8.9, -8.1],
    ],
    damping: 7,
    stiffness: 42,
    response: 0.65,
    radius: 1.24,
    tipRadius: 0.46,
    color: "#987f66",
    tipColor: "#efdab3",
  },
];
