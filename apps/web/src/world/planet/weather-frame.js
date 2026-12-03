export const WEATHER = 19;
export const weatherFields = ["cover", "rain", "snow", "mist", "dust", "wind", "windX", "windZ", "elevation"];

export function decodeWeather(view) {
  const weatherLength = 6 + weatherFields.length * 4;
  const hasTemperature = view.byteLength === weatherLength + 4;
  if ((!hasTemperature && view.byteLength !== weatherLength) || view.getUint8(0) !== WEATHER || view.getUint8(1) > 1) return;
  const frame = { sampledAt: view.getUint32(2, true), snap: view.getUint8(1) === 1 };
  for (const [index, field] of weatherFields.entries()) {
    const value = view.getFloat32(6 + index * 4, true);
    if (!Number.isFinite(value) || (index < 5 && (value < 0 || value > 1))) return;
    frame[field] = value;
  }
  if (hasTemperature) {
    const temperature = view.getFloat32(weatherLength, true);
    if (!Number.isFinite(temperature)) return;
    frame.temperature = temperature;
  }
  return frame;
}
