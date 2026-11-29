// The ground painter, bridge and reflection mask share this watercourse.
const middle = 443,
  amplitude = 34,
  bend = 62;
export const stream = (z: number) => middle + Math.sin(z / bend) * amplitude;
export const streamMask = `
float streamWater(vec2 p){
  if(abs(p.x-${middle}.)>${amplitude + 10}.)return 0.;
  float bank=abs(p.x-(${middle}.+${amplitude}.*sin(p.y/${bend}.)));
  return 1.-smoothstep(6.5,8.7,bank);
}`;
