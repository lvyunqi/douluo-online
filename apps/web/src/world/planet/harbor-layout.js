import { lerp, smoothstep } from "../../reference/majo-world/core/util.js";

// Metres east and south of the Dongyang arrival point.
export const harbor = {
  quay: { start: 148, end: 168, halfWidth: 11, top: 1.62 },
  pier: { start: 165, end: 202, halfWidth: 2.9, top: 1.62 },
  shore: 173,
  channelEnd: 1200,
  z: -12,
  arrival: 164,
};

export function harborFooting(east, south) {
  const across = Math.abs(south - harbor.z);
  const { quay, pier } = harbor;
  if (east >= quay.start && east <= quay.end && across <= quay.halfWidth) return quay.top;
  if (east >= pier.start && east <= pier.end && across <= pier.halfWidth) return pier.top;
  return -Infinity;
}

function channel(east) {
  return harbor.z * smoothstep(43, 137, east);
}

export function harborGround(east, south, ground, plateau) {
  const { quay, shore } = harbor;
  const across = Math.abs(south - channel(east));
  const weight = smoothstep(36, 51, east) * (1 - smoothstep(850, harbor.channelEnd, east)) *
    (1 - smoothstep(13, 100, across));
  if (!weight) return ground;
  const descent = lerp(plateau, quay.top - 0.14, smoothstep(48, quay.start, east));
  const seabed = Math.min(35, 0.35 * Math.max(0, east - shore));
  return lerp(ground, descent - seabed, weight);
}

export function harborRoad(east, south) {
  if (east < 39 || east > harbor.quay.end) return Infinity;
  const across = Math.abs(south - channel(east));
  const widening = 7.5 * smoothstep(133, harbor.quay.start, east);
  return Math.max(0, (across - widening) / 2);
}

const { start, end, halfWidth, top } = harbor.pier;
const rail = (x, z, w, d) => ({ type: "pier-rail", x, z, w, d, yaw: 0, base: top, height: 1.08 });
export const harborRails = [
  rail((start + end) / 2, harbor.z - halfWidth + 0.14, end - start, 0.22),
  rail((start + end) / 2, harbor.z + halfWidth - 0.14, end - start, 0.22),
  rail(end - 0.14, harbor.z, 0.22, 2 * halfWidth),
];
