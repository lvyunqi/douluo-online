import { Vector3 } from "three";
import { unit } from "../hero-motion";
import { avatarHeadFit, AvatarMesh, type Binding, type Point } from "./mesh";
import { avatarJoints } from "./motion";
import { hairSplat } from "./hair-splats";
import type { AvatarPart, Tip } from "./render";

const { head, hair, extra } = avatarJoints;
const cx = -1;
const peach = "#eaa174", light = "#f8bb83", dark = "#c17261", berry = "#a4475c", gold = "#ffcf83";

/** Sweep a flattened cross section along a cubic spine and paint the underside. */
function petal(mesh: AvatarMesh, tips: Tip[], path: readonly [Point, Point, Point, Point], width: number,
  thickness: number, tipBone: number, shade: string, under: string, broadEnd = false) {
  const [a, b, c, d] = path.map(p => new Vector3(...p));
  const ab = b.clone().sub(a), bc = c.clone().sub(b), cd = d.clone().sub(c);
  const center = new Vector3(), tangent = new Vector3(), right = new Vector3(), normal = new Vector3();
  const surface = new Vector3();
  const rows = 11, sides = 12;
  for (let row = 0; row <= rows; row++) {
    const t = row / rows, s = 1 - t;
    center.copy(a).multiplyScalar(s*s*s).addScaledVector(b,3*s*s*t).addScaledVector(c,3*s*t*t).addScaledVector(d,t*t*t);
    tangent.copy(ab).multiplyScalar(s*s).addScaledVector(bc,2*s*t).addScaledVector(cd,t*t).normalize();
    // The broad face lies against the scalp, including at the temples and nape.
    normal.set(center.x / 235, (center.y-104) / 318, (center.z+2.05) / 258).normalize();
    right.crossVectors(normal, tangent);
    if (right.lengthSq() < .0001) right.set(-tangent.y,tangent.x,0);
    right.normalize();
    normal.crossVectors(tangent, right).normalize();
    const radius = Math.max(.012, Math.pow(s, broadEnd ? .43 : .76) * (.64 + 1.02 * Math.sin(Math.PI*t)));
    const binding: Binding = tipBone === head ? head : [head, tipBone, t*t*.78];
    for (let col = 0; col < sides; col++) {
      const angle = col * 2 * Math.PI / sides;
      surface.copy(center).addScaledVector(right,width*radius*Math.cos(angle)).addScaledVector(normal,thickness*radius*Math.sin(angle));
      const point: Point = [surface.x + cx, surface.y, surface.z];
      const z = Math.sin(angle);
      const color = z > -.01 ? shade : z < -.48 ? under : dark;
      const v = mesh.vertex(point, color, binding);
      if (row > 0) {
        const next = col === sides - 1 ? v - col : v + 1;
        mesh.triangle(v - sides, next - sides, v);
        mesh.triangle(next - sides, next, v);
      }
      if (row % 3 === 0 && row > 0 && row < rows && col === 3) {
        tips.push(hairSplat(point,[tangent.x,tangent.y,tangent.z],binding,shade,.36,1.35,.18));
      }
    }
  }
}

export function buildApricotHair(feathered: boolean): AvatarPart {
  const mesh = new AvatarMesh(unit,false,avatarHeadFit);
  const tips: Tip[] = [];
  // A continuous crown with sweeping, shallow ridges. All sectors share the
  // same vertices at the sides, including the brushed surface under the locks.
  const dome = (phi: number, theta: number, lift = 0): Point => {
    const sin = Math.sin(phi);
    const part = 10*theta + 1.9*Math.cos(phi) + .42*Math.sin(2*theta);
    const ridge = sin*sin*(.45*Math.cos(part)+.13*Math.cos(2*part));
    return [cx+(15.3+ridge+lift)*sin*Math.cos(theta), 104.6+(17.45+ridge+lift)*Math.cos(phi),
      -2.05+(16.35+ridge+lift)*sin*Math.sin(theta)];
  };
  mesh.rings(19,80,(row,theta) => {
    const front=Math.max(0,Math.sin(theta));
    const v=1-row/18;
    const nape = (1-front)*(.085*Math.cos(5*theta+.4)+.055*Math.sin(8*theta))*v**3;
    const phi=.012+(2.51-1.20*front-.012)*v+nape;
    const groove=Math.cos(10*theta+1.9*Math.cos(phi)+.42*Math.sin(2*theta))*Math.sin(phi);
    const color = row===0 ? dark : groove < -.86 ? "#d9916d" : groove > .70 ? "#eda77a" : peach;
    return mesh.vertex(dome(phi,theta),color,head);
  });
  const lock = (path: readonly [Point,Point,Point,Point], w: number, h: number,
    joint: number = head, color=peach, under=berry, round=false) => petal(mesh,tips,path,w,h,joint,color,under,round);
  for (const [i,k] of [-1,1].entries()) {
    const ear = hair[i][0], fringe = extra.fringe[i];
    // An overlapping temple layer starts inside the crown and wraps behind
    // the ear, so the side silhouette stays filled as the fringe moves.
    lock([[5.7*k,120.2,-3.4],[13.1*k,116.0,-5.9],[16.6*k,102.4,-5.5],[12.5*k,93.9,-4.0]],4.6,2.1,ear,peach,berry,true);
    // Back and nape locks stay visible from behind and turn away from the collar.
    lock([[6*k,113,-11],[12*k,108,-13],[15*k,94,-10],[10*k,89,-7]],4.2,2.6,ear,peach,berry,true);
    lock([[6*k,106,-12],[12*k,101,-12],[7*k,88,-6],[13*k,87,-3]],3.45,1.8,fringe,dark,berry);
    lock([[2*k,119,-8],[7*k,113,-14.4],[9*k,103,-16.3],[3*k,96,-13]],3.88,1.65,ear,peach,berry,true);
    lock([[8*k,117,3],[15.4*k,110,2],[16.1*k,95,3],[10.4*k,92,5]],3.75,1.72,fringe,peach,berry,true);
    lock([[10.4*k,115,6],[15.1*k,110.0,6.7],[21.0*k,104.3,6.6],[23.2*k,108.0,6.1]],2.15,1.12,ear,gold,berry);
    lock([[8.0*k,118.3,6.9],[12.6*k,116,8.8],[17.3*k,106.3,8.3],[21.4*k,107.9,7.2]],2.84,1.08,ear,peach,berry);
    lock([[6.7*k,115.8,6.8],[11.7*k,112,8.6],[13.1*k,102,8.8],[9.3*k,99.2,8.2]],3.15,1.52,fringe,peach,berry);
    if (feathered) {
      lock([[10.5*k,109,4],[16.3*k,102.5,4],[20.5*k,97.7,3],[22.1*k,102.7,2.7]],2.78,1.14,ear,dark,berry,true);
    }
  }
  lock([[-2.4,120,5.8],[-6.4,117,9.4],[-9.5,108,10.7],[-10.2,104.5,9.3]],3.15,1.65,extra.fringe[0],peach);
  lock([[4.0,119.2,5.8],[8.1,116.3,8.9],[8.4,110.0,11.1],[10.2,105.1,9.7]],3.10,1.50,extra.fringe[1],peach);
  lock([[-4.0,120.0,6.2],[-6.2,116.8,10.1],[-6.8,109.4,11.8],[-4.9,104.4,11.6]],3.0,1.67,head,light);
  lock([[-.75,120.6,6.5],[-1.6,116.6,11.3],[-.2,105.6,13.2],[feathered ? 4.0 : 2.25,103.7,12.35]],4.10,1.86,head,peach,berry,true);
  // Painted crown reflections sit on the scalp and stay put when the camera orbits.
  for (const [theta,phi,width,height] of [[1.42,.41,.16,.066],[1.12,.48,.195,.075]]) {
    const mid=mesh.vertex(dome(phi,theta,.25),"#ffedbf",head);
    const rim=Array.from({length:14},(_,i) => {
      const angle=2*Math.PI*i/14;
      return mesh.vertex(dome(phi+height*Math.sin(angle),theta+width*Math.cos(angle),.25),"#ffedbf",head);
    });
    for (let i=0;i<rim.length;i++) mesh.triangle(mid,rim[i],rim[(i+1)%rim.length]);
  }
  return { geometry: mesh.finish(), tips };
}
