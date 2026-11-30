/** Shader displacement, normal and shore effects can share this metre/second model. */
export const gerstnerGLSL = `
vec3 gerstner(vec2 point,float time,vec2 direction,float amplitude,float wavelength,float speed,float steepness){
  vec2 dir=normalize(direction);
  float phase=(6.28318530718/wavelength)*(dot(dir,point)-speed*time);
  vec2 offset=steepness*amplitude*dir*cos(phase);
  return vec3(offset.x,amplitude*sin(phase),offset.y);
}`;
