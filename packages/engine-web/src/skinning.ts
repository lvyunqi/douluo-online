/** A reusable dual-quaternion palette for rigid, column-major skin matrices. */
export class RigidSkinPalette {
  readonly values: Float32Array;
  readonly count: number;

  constructor(count: number) {
    if (!Number.isInteger(count) || count < 1) throw new RangeError("Invalid skin joint count");
    this.count = count;
    this.values = new Float32Array(count * 8);
    for (let i = 0; i < count; i++) this.values[i * 8 + 3] = 1;
  }

  update(matrices: ArrayLike<number>) {
    if (matrices.length !== this.count * 16) throw new RangeError("Skin matrix count mismatch");
    const out = this.values;
    for (let joint = 0; joint < this.count; joint++) {
      const at = joint * 16, slot = joint * 8;
      const m00 = matrices[at], m11 = matrices[at + 5], m22 = matrices[at + 10];
      const trace = m00 + m11 + m22;
      let x: number, y: number, z: number, w: number;
      if (trace > 0) {
        const s = 2 * Math.sqrt(trace + 1);
        x = (matrices[at + 6] - matrices[at + 9]) / s;
        y = (matrices[at + 8] - matrices[at + 2]) / s;
        z = (matrices[at + 1] - matrices[at + 4]) / s;
        w = s / 4;
      } else if (m00 > m11 && m00 > m22) {
        const s = 2 * Math.sqrt(1 + m00 - m11 - m22);
        x = s / 4;
        y = (matrices[at + 4] + matrices[at + 1]) / s;
        z = (matrices[at + 8] + matrices[at + 2]) / s;
        w = (matrices[at + 6] - matrices[at + 9]) / s;
      } else if (m11 > m22) {
        const s = 2 * Math.sqrt(1 + m11 - m00 - m22);
        x = (matrices[at + 4] + matrices[at + 1]) / s;
        y = s / 4;
        z = (matrices[at + 9] + matrices[at + 6]) / s;
        w = (matrices[at + 8] - matrices[at + 2]) / s;
      } else {
        const s = 2 * Math.sqrt(1 + m22 - m00 - m11);
        x = (matrices[at + 8] + matrices[at + 2]) / s;
        y = (matrices[at + 9] + matrices[at + 6]) / s;
        z = s / 4;
        w = (matrices[at + 1] - matrices[at + 4]) / s;
      }
      const inverseLength = 1 / Math.hypot(x, y, z, w);
      x *= inverseLength; y *= inverseLength; z *= inverseLength; w *= inverseLength;
      out[slot] = x; out[slot + 1] = y; out[slot + 2] = z; out[slot + 3] = w;
      const tx = matrices[at + 12] * 0.5, ty = matrices[at + 13] * 0.5, tz = matrices[at + 14] * 0.5;
      out[slot + 4] = tx * w + ty * z - tz * y;
      out[slot + 5] = ty * w + tz * x - tx * z;
      out[slot + 6] = tz * w + tx * y - ty * x;
      out[slot + 7] = -tx * x - ty * y - tz * z;
    }
  }
}

/** Two byte-indexed influences, shared by meshes, normals and attached splats. */
export function createRigidSkinningShader(count: number) {
  if (!Number.isInteger(count) || count < 1) throw new RangeError("Invalid skin joint count");
  return `attribute vec3 binding;
uniform vec4 skinDual[${count * 2}];
mat4 skin(){
  int a=int(binding.x)*2, b=int(binding.y)*2;
  vec4 ar=skinDual[a], br=skinDual[b];
  float weight=binding.z;
  #ifdef BYTE_WEIGHTS
    weight*=1./255.;
  #endif
  float hemisphere=dot(ar,br)<0.?-1.:1.;
  vec4 real=ar*(1.-weight)+br*(weight*hemisphere);
  vec4 dual=skinDual[a+1]*(1.-weight)+skinDual[b+1]*(weight*hemisphere);
  float inverseLength=inversesqrt(max(dot(real,real),1.e-12));
  real*=inverseLength;
  dual*=inverseLength;
  vec3 axis=real.xyz;
  vec3 translation=2.*(real.w*dual.xyz-dual.w*axis+cross(axis,dual.xyz));
  vec3 x=vec3(1.,0.,0.)+2.*cross(axis,cross(axis,vec3(1.,0.,0.))+real.w*vec3(1.,0.,0.));
  vec3 y=vec3(0.,1.,0.)+2.*cross(axis,cross(axis,vec3(0.,1.,0.))+real.w*vec3(0.,1.,0.));
  vec3 z=vec3(0.,0.,1.)+2.*cross(axis,cross(axis,vec3(0.,0.,1.))+real.w*vec3(0.,0.,1.));
  return mat4(vec4(x,0.),vec4(y,0.),vec4(z,0.),vec4(translation,1.));
}`;
}
