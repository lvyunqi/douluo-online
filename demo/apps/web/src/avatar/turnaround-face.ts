export type FacePoint = readonly [number, number, number];
export type FaceRadii = readonly [number, number, number];
export type EllipsoidWriter = (
  part: string,
  center: FacePoint,
  radii: FaceRadii,
  color: string,
  segments?: number,
) => void;
export type HeadSection = readonly [imageY: number, centerX: number, radiusX: number, sideFrontPixel: number, sideBackPixel: number];
export type HeadSurfaceWriter = (sections: readonly HeadSection[], columns: number) => void;

/**
 * Facial volumes authored in the turnaround sheet's image space.
 * X and Y are front-view pixels. Z is depth in pixels, positive toward the
 * front camera. The face intentionally stays bald like the supplied base mesh.
 */
export function makeTurnaroundFace(write: EllipsoidWriter, writeHead: HeadSurfaceWriter) {
  const skin = "#efd0c2";
  const cheekLight = "#f2d8cc";
  const socket = "#c49387";
  const sclera = "#fff7ee";
  const iris = "#80634e";
  const pupil = "#252328";
  const lash = "#302b32";
  const lip = "#bd827b";
  const lipLight = "#dcaaa0";

  writeHead([
    [20, 318, 2, 759, 771],
    [25, 318, 14, 747, 785],
    [32, 318, 24, 738, 794],
    [42, 318, 34, 729, 802],
    [55, 318, 41, 722, 809],
    [70, 318, 44, 718, 813],
    [84, 318, 44, 716, 814],
    [98, 318, 41, 717, 811],
    [111, 318, 35, 722, 804],
    [123, 318, 27, 730, 794],
    [135, 318, 17, 742, 784],
    [145, 318, 6, 754, 774],
    [150, 318, 1, 762, 768],
  ], 32);

  // Ears sit just beyond the jaw and follow the profile depth of the drawing.
  write("ear-l", [273, 91, 1], [5.5, 9.5, 6], skin, 14);
  write("ear-r", [363, 91, 1], [5.5, 9.5, 6], skin, 14);
  write("ear-fold-l", [273, 92, 5], [2.1, 5.2, 1.3], socket, 10);
  write("ear-fold-r", [363, 92, 5], [2.1, 5.2, 1.3], socket, 10);

  // The reference has large, narrow almond eyes with warm brown irises.
  for (const side of [-1, 1] as const) {
    const x = 318 + side * 20.5;
    const suffix = side < 0 ? "l" : "r";
    write(`eye-socket-${suffix}`, [x, 80, 43], [11.6, 6.4, 1.8], socket, 14);
    write(`eye-white-${suffix}`, [x, 80, 45], [9.8, 4.8, 1.65], sclera, 14);
    write(`eye-iris-${suffix}`, [x + side * 0.4, 80.2, 47], [4.25, 4.5, 1.45], iris, 12);
    write(`eye-pupil-${suffix}`, [x + side * 0.4, 80.2, 48.2], [2.05, 3.2, 0.9], pupil, 10);
    write(`eye-glint-${suffix}`, [x - 1.0, 78.3, 49], [1.15, 1.45, 0.55], "#ffffff", 8);
    write(`upper-lash-${suffix}`, [x, 75, 44.5], [10.4, 1.0, 1.0], lash, 12);
    write(`lower-lash-${suffix}`, [x, 85, 44.5], [8.5, 0.6, 0.65], "#8a6663", 12);
    write(`brow-${suffix}`, [x, 68.2, 38], [9.5, 1.35, 1.5], "#604f4a", 12);
  }

  // Nose bridge and tip project toward +Z, matching the profile view.
  write("nose-bridge", [318, 91, 45], [2.4, 8, 2.4], skin, 14);
  write("nose-tip", [318, 99, 49], [3.4, 2.4, 2.6], cheekLight, 12);
  write("nose-wing-l", [314.8, 101, 48], [1.5, 1.2, 1.1], skin, 10);
  write("nose-wing-r", [321.2, 101, 48], [1.5, 1.2, 1.1], skin, 10);
  write("nostril-l", [316, 101.8, 49.2], [0.8, 0.45, 0.5], "#936e68", 8);
  write("nostril-r", [320, 101.8, 49.2], [0.8, 0.45, 0.5], "#936e68", 8);

  // Small, quiet lips keep the young adult proportions of the reference.
  write("upper-lip", [318, 111, 45], [5.3, 1.05, 0.7], lip, 12);
  write("lower-lip", [318, 113, 45.4], [4.8, 1.15, 0.7], lipLight, 12);
}
