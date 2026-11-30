import { Matrix4, Vector3, Vector4 } from "three";
import { unit } from "../hero-motion";
import type { SkinFit } from "./mesh";
import { avatarJoints } from "./motion";

export const skirtSectors = 24;
export const skirtLength = 15.5;
const center = -1, waist = 55, pelvis = avatarJoints.pelvis;

export function skirtPoint(theta: number, flex: number, inner = 0) {
  const flare = flex * (.69 + .31 * flex);
  const pleat = (.29 * Math.cos(12*theta + .20*flex) + .09*Math.cos(24*theta)) * flex - inner;
  const hem = flex*flex*(.32*Math.cos(6*theta+.3) + .20*Math.sin(3*theta));
  return [center + (8.15 + 4.15*flare + pleat)*Math.cos(theta),
    waist - skirtLength*flex + hem, (5.25 + 2.45*flare + pleat)*Math.sin(theta)] as const;
}

/** Two closed control rings in pelvis space. x/y are radial displacement
 * and lift at mid-height, z/w at the hem. The shader interpolates between them. */
export class SkirtBand {
  readonly field = Array.from({length:skirtSectors}, () => new Vector4());
  private readonly target = new Float32Array(skirtSectors*4);
  private readonly state = new Float32Array(skirtSectors*4);
  private readonly velocity = new Float32Array(skirtSectors*4);
  private readonly inverse = new Matrix4();
  private readonly points = Array.from({length:6}, () => new Vector3());
  private readonly origin: Vector3;
  private readonly samples;
  private ready = false;

  constructor(fit?: SkinFit) {
    const fitted = (p: readonly [number, number, number]) => new Vector3(...(fit?.(p,pelvis) ?? p)).multiplyScalar(unit);
    this.origin = fitted([center,waist,0]);
    this.samples = Array.from({length:skirtSectors}, (_,i) => {
      const theta = i*2*Math.PI/skirtSectors;
      return [.5,1].map(v => {
        const p = fitted(skirtPoint(theta,v)).sub(this.origin);
        const r = Math.hypot(p.x,p.z);
        return {x:p.x/r,z:p.z/r,r,y:p.y,v};
      });
    });
  }

  reset() { this.ready=false; }

  sample(matrices: Float32Array, legs: readonly Vector3[], dt: number, reset: boolean) {
    this.inverse.fromArray(matrices,pelvis*16).invert();
    for (let i=0;i<6;i++) this.points[i].copy(legs[i]).applyMatrix4(this.inverse).sub(this.origin);
    for (let i=0;i<skirtSectors;i++) {
      for (let band=0;band<2;band++) {
        const {x,z,r,y,v} = this.samples[i][band];
        let push=0, lift=0;
        for (let side=0;side<6;side+=3) {
          // Overlapping spheres follow each bent leg. A smooth vertical and
          // angular falloff keeps a raised knee local to its part of the skirt.
          for (let section=0;section<2;section++) {
            const a=this.points[side+section], b=this.points[side+section+1];
            for (let j=0;j<=4;j++) {
              const u=j*.25;
              const px=a.x+(b.x-a.x)*u, py=a.y+(b.y-a.y)*u, pz=a.z+(b.z-a.z)*u;
              const radius=section===0 ? .83-.10*u : .71-.16*u;
              const dy=(py-y)/(radius+.38), cross=(px*z-pz*x)/(radius+.38);
              const weight=Math.max(0,1-dy*dy)*Math.max(0,1-cross*cross);
              const extension=Math.max(0,px*x+pz*z+radius-r);
              push=Math.max(push,extension*weight);
              const raised=Math.max(0,py-y);
              lift=Math.max(lift,Math.min(1.15,extension)*raised*weight*v);
            }
          }
        }
        const at=i*4+band*2;
        this.target[at]=push;
        this.target[at+1]=Math.min(.78*v,lift*.65+push*push/(2*Math.max(1,-y)));
      }
    }
    const snap=reset || !this.ready;
    const h=Math.min(.10,Math.max(0,dt)), omega=18, decay=Math.exp(-omega*h);
    for (let i=0;i<skirtSectors;i++) {
      const prev=(i+skirtSectors-1)%skirtSectors, next=(i+1)%skirtSectors;
      for (let c=0;c<4;c++) {
        const k=i*4+c;
        const target=.60*this.target[k]+.20*(this.target[prev*4+c]+this.target[next*4+c]);
        const offset=this.state[k]-target, term=this.velocity[k]+omega*offset;
        this.state[k]=snap ? target : target+(offset+term*h)*decay;
        this.velocity[k]=snap ? 0 : (this.velocity[k]-omega*term*h)*decay;
        // Contact has priority on entry. Release inherits the damped velocity.
        const contact=c%2===0 ? this.target[k] : 0;
        const value=Math.max(contact,this.state[k]);
        if (value>this.state[k]) { this.state[k]=value; this.velocity[k]=Math.max(0,this.velocity[k]); }
        this.field[i].setComponent(c,value);
      }
    }
    this.ready=true;
  }
}
