import { field } from "./state";

// The ground painter, bridge and reflection mask share this watercourse.
const middle = 443,
  amplitude = 34,
  bend = 62;
export const stream = (z: number) => middle + Math.sin(z / bend) * amplitude;
export const trail = (x: number) => 201 + Math.sin(x / 66) * 12;
export const bridgeX = stream(trail(468)),
  bridgeZ = trail(bridgeX);
export const onBridge = (x: number, z: number) =>
  Math.abs(x - bridgeX) < 20.9 && Math.abs(z - bridgeZ) <= 6;
export const bankWidth = (z: number) => 9.2 + 1.1 * Math.sin(z * 0.14);
export const inStream = (x: number, z: number) =>
  Math.abs(x - middle) < amplitude + 11 &&
  Math.abs(x - stream(z)) < bankWidth(z);
export function springSite(map: number) {
  const waterfall = field.maps[map].waterfall;
  if (waterfall) {
    const { z, height, width, feedX, feedZ } = waterfall;
    return {
      x: stream(z), z, side: 0, height, width,
      feed: [feedX, feedZ], spray: true,
    };
  }
  const z = map ? 164 : bridgeZ + 23;
  const side = map ? -1 : 1;
  return {
    x: stream(z) + side * 4.5, z, side, height: 5.5, width: 0.82,
    feed: [side * 6.8, -2.2], spray: false,
  };
}
export const streamMask = `
float bankWidth(float z){return 9.2+1.1*sin(z*.14);}
float streamOffset(vec2 p){
  if(abs(p.x-${middle}.)>${amplitude + 11}.)return 16.;
  return p.x-(${middle}.+${amplitude}.*sin(p.y/${bend}.));
}
// Cross-stream coordinate follows each bend. Both wave trains advect downstream.
vec2 streamWave(float across,float along,float seconds){
  float front=along*.68-seconds*2.4+across*.34;
  float secondary=along*.31-seconds*1.45-across*.53;
  return vec2(sin(front+.72*sin(secondary)),cos(secondary));
}`;
