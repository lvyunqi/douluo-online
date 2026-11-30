import { DataTexture, FloatType, Matrix4, NearestFilter, RGBAFormat, Vector3 } from "three";
import { ClothSurface, clothGridEdges, createClothSurfaceShader } from "@game-engine/web";
import { heroBindPoint, heroJoints, unit } from "../hero-motion";
import type { Point, SkinFit } from "./mesh";
import type { OutfitId } from "./hero-parts";
import { skirtLength, skirtPoint, skirtRows, skirtSectors } from "./skirt-band";
import { clothCapsules, clothClearance } from "./cloth-collision";

type BindPoint = (joint: number) => Point;
const legJoints = heroJoints.legs.flat();
const edges = clothGridEdges(skirtSectors,skirtRows,true);

/** Adapts a garment pattern and animated body to the shared engine solver.
 * Simulation uses an inertial frame. Only the waist follows the pelvis. */
export class AvatarCloth {
  private readonly legs = legJoints.map(() => new Vector3());
  private readonly bind: Vector3[];
  private readonly frame = new Matrix4();
  private readonly root = new Matrix4();
  private readonly inverseRoot = new Matrix4();
  private readonly point = new Vector3();
  private readonly targets = new Float32Array(skirtSectors*skirtRows*3);
  private readonly colliders = new Float32Array(legJoints.length*3);
  private readonly texels = new Float32Array(skirtSectors*skirtRows*4);
  private readonly acceleration: [number,number,number] = [0,-75,0];
  private readonly garments = new Map<OutfitId,{ rest: Float32Array; solver: ClothSurface }>();
  private current?: { rest: Float32Array; solver: ClothSurface };
  private replaced = true;
  private solveMs = 0;
  readonly texture = new DataTexture(this.texels,skirtSectors,skirtRows,RGBAFormat,FloatType);
  readonly uniforms = { clothSurface: { value: this.texture } };
  active = false;

  constructor(private readonly joints: Float32Array, bindPoint: BindPoint = heroBindPoint, private readonly fit?: SkinFit) {
    this.bind = legJoints.map(id => new Vector3(...bindPoint(id)).multiplyScalar(unit));
    this.texture.minFilter = this.texture.magFilter = NearestFilter;
    this.texture.generateMipmaps = false;
  }

  setOutfit(outfit: OutfitId, active: boolean) {
    this.active = active;
    if (!active) { this.current = undefined; return; }
    let garment = this.garments.get(outfit);
    if (!garment) {
      const rest = new Float32Array(this.targets.length);
      const pinned = new Uint8Array(skirtSectors*skirtRows);
      for (let row = 0; row < skirtRows; row++) {
        for (let col = 0; col < skirtSectors; col++) {
          const id = row*skirtSectors+col;
          const at = skirtPoint(col*2*Math.PI/skirtSectors,row/(skirtRows-1),skirtLength(outfit));
          this.point.set(...(this.fit?.(at,heroJoints.pelvis) ?? at)).multiplyScalar(unit).toArray(rest,id*3);
          pinned[id] = row === 0 ? 1 : 0;
        }
      }
      garment = { rest, solver: new ClothSurface({ rest, pinned, edges, capsules: clothCapsules,
        clearance: clothClearance+.085, damping: 3.5, shapeMemory: 9, iterations: 8 }) };
      this.garments.set(outfit,garment);
    }
    if (this.current !== garment) this.replaced = true;
    this.current = garment;
  }

  sample(seconds: number, wind: number, dt: number, reset: boolean, heading = 0, lift = 0) {
    if (!this.current || !this.active) return;
    const start = performance.now();
    this.root.makeRotationY(heading).setPosition(0,lift,0);
    this.inverseRoot.copy(this.root).invert();
    this.frame.fromArray(this.joints,heroJoints.pelvis*16).premultiply(this.root);
    const { rest, solver } = this.current;
    for (let k = 0; k < rest.length; k += 3)
      this.point.fromArray(rest,k).applyMatrix4(this.frame).toArray(this.targets,k);
    for (let i = 0; i < legJoints.length; i++) {
      this.frame.fromArray(this.joints,legJoints[i]*16);
      this.legs[i].copy(this.bind[i]).applyMatrix4(this.frame).applyMatrix4(this.root).toArray(this.colliders,i*3);
    }
    // The rounded thigh cap belongs below the hip crease. Extending a full
    // capsule to the hip pivot falsely puts the pinned waistband inside it.
    for (const side of [0,3]) {
      this.point.subVectors(this.legs[side+1],this.legs[side]);
      this.legs[side].addScaledVector(this.point,.9/this.point.length()).toArray(this.colliders,side*3);
    }
    this.acceleration[0] = wind*(2.8+1.1*Math.sin(seconds*1.4));
    this.acceleration[2] = wind*(1.8+.7*Math.sin(seconds*.93));
    const positions = solver.update(dt,this.targets,this.colliders,this.acceleration,reset || this.replaced);
    this.replaced = false;
    for (let i = 0; i < positions.length/3; i++)
      this.point.fromArray(positions,i*3).applyMatrix4(this.inverseRoot).toArray(this.texels,i*4);
    this.texture.needsUpdate = true;
    this.solveMs = performance.now()-start;
  }

  inspect() {
    return {
      solver: this.active ? "engine-xpbd-surface" : "skinning",
      particles: this.active ? skirtSectors*skirtRows : 0,
      constraints: this.active ? edges.length : 0,
      maxStretch: this.current?.solver.maxStretch ?? 1,
      solveMs: this.solveMs,
      colliders: this.legs.map(point => point.clone().applyMatrix4(this.inverseRoot).toArray()),
    };
  }

  dispose() { this.texture.dispose(); this.garments.clear(); }
}

export const clothVertex = createClothSurfaceShader(skirtSectors,skirtRows);
