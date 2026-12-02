export const shrekPlaza = { x: 1990, z: 661, halfWidth: 64, halfLength: 56, corner: 11 };
export const shrekBoulevard = { north: 397, halfWidth: 31 };
export const shrekPedestalHeight = (radius) => radius * 0.76;

const { x, z, halfWidth, halfLength, corner } = shrekPlaza;
const pairs = [
  ["dai-mubai", "zhu-zhuqing", 494, 22, 20],
  ["oscar", "ning-rongrong", 532, 19, 21],
  ["ma-hongjun", "xiao-wu", 570, 23, 21],
];

export const shrekMonuments = pairs.flatMap(([left, right, row, leftHeight, rightHeight]) => [
  { id: left, x: x - 21, z: row, yaw: Math.PI - 0.62, height: leftHeight, radius: 6.3 },
  { id: right, x: x + 21, z: row, yaw: Math.PI + 0.62, height: rightHeight, radius: 6.3 },
]).concat({ id: "tang-san", x, z, yaw: Math.PI, height: 32, radius: 11.5 });

export function shrekSquareEdge(px, pz) {
  const dx = Math.abs(px - x), dz = Math.abs(pz - z);
  return Math.max(dx - halfWidth, dz - halfLength, (dx + dz - halfWidth - halfLength + corner) * Math.SQRT1_2);
}

export function shrekBoulevardEdge(px, pz) {
  return Math.max(Math.abs(px - x) - shrekBoulevard.halfWidth, shrekBoulevard.north - pz, pz - z);
}

export function shrekProcessionEdge(px, pz) {
  return Math.min(shrekSquareEdge(px, pz), shrekBoulevardEdge(px, pz));
}
