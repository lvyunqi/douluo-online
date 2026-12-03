export const WEATHER = 19;
export const weatherFields = ["cover", "rain", "snow", "mist", "dust", "wind", "windX", "windZ", "elevation"];

export function decodeWeather(view) {
  if (view.byteLength !== 42 || view.getUint8(0) !== WEATHER || view.getUint8(1) > 1) return;
  const frame = { sampledAt: view.getUint32(2, true), snap: view.getUint8(1) === 1 };
  for (const [index, field] of weatherFields.entries()) {
    const value = view.getFloat32(6 + index * 4, true);
    if (!Number.isFinite(value) || (index < 5 && (value < 0 || value > 1))) return;
    frame[field] = value;
  }
  return frame;
}
