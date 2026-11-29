// The ground painter, bridge and reflection mask share this watercourse.
const middle = 443,
  amplitude = 34,
  bend = 62;
export const stream = (z: number) => middle + Math.sin(z / bend) * amplitude;
export const streamMask = `
float streamOffset(vec2 p){
  if(abs(p.x-${middle}.)>${amplitude + 10}.)return 16.;
  return p.x-(${middle}.+${amplitude}.*sin(p.y/${bend}.));
}
// Cross-stream coordinate follows each bend. Both wave trains advect downstream.
vec2 streamWave(float across,float along,float seconds){
  float front=along*.68-seconds*2.4+across*.34;
  float secondary=along*.31-seconds*1.45-across*.53;
  return vec2(sin(front+.72*sin(secondary)),cos(secondary));
}`;
