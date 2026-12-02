import { DataTexture, FloatType, Matrix4, NearestFilter, RGBAFormat, Vector3 } from "three";
import { ClothSurface, clothGridEdges, clothGridTethers, createClothSurfaceShader } from "@worldforge/web";
import { heroBindPoint, heroJoints, unit } from "../hero-motion";
import type { Point, SkinFit } from "./mesh";
import type { OutfitId } from "./hero-parts";
import { skirtAngle, skirtLength, skirtPoint, skirtRows, skirtSectors, skirtPanelColumns } from "./skirt-band";
import { clothCapsules, clothClearance } from "./cloth-collision";

type BindPoint = (joint: number) => Point;
const legJoints = heroJoints.legs.flat();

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
  private readonly resetDirections = new Float32Array(skirtSectors*skirtRows*3);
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

  constructor(private readonly joints: Float32Array, bindPoint: BindPoint = heroBindPoint, private readonly fit?: SkinFit,
    private readonly profile?: "player" | "peer") {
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
          const at = skirtPoint(skirtAngle(col),row/(skirtRows-1),skirtLength(outfit));
          this.point.set(...(this.fit?.(at,heroJoints.pelvis) ?? at)).multiplyScalar(unit).toArray(rest,id*3);
          pinned[id] = row === 0 ? 1 : 0;
        }
      }
      const edges = [0,skirtPanelColumns].flatMap(offset => {
        const panel = new Float32Array(skirtPanelColumns*skirtRows*3);
        for (let row = 0; row < skirtRows; row++)
          panel.set(rest.subarray((row*skirtSectors+offset)*3,(row*skirtSectors+offset+skirtPanelColumns)*3),row*skirtPanelColumns*3);
        return [...clothGridTethers(skirtPanelColumns,skirtRows,panel),...clothGridEdges(skirtPanelColumns,skirtRows)]
          .map(edge => ({ ...edge,
            a: Math.floor(edge.a/skirtPanelColumns)*skirtSectors+edge.a%skirtPanelColumns+offset,
            b: Math.floor(edge.b/skirtPanelColumns)*skirtSectors+edge.b%skirtPanelColumns+offset }));
      });
      garment = { rest, solver: new ClothSurface({ rest, pinned,
        edges, capsules: clothCapsules,
        resetDirections: this.resetDirections, maxContactCorrection: .12,
        clearance: clothClearance+.04, damping: 3.5, shapeMemory: 9,
        simulationHz: this.profile === "peer" ? 30 : 120, iterations: this.profile === "peer" ? 3 : 8 }) };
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
    if (reset || this.replaced) {
      this.point.fromArray(this.targets,8*3);
      const x = this.point.x-this.targets[24*3], y = this.point.y-this.targets[24*3+1], z = this.point.z-this.targets[24*3+2];
      this.point.set(x,y,z).normalize();
      for (let i = 0; i < skirtSectors*skirtRows; i++) {
        const sign = i%skirtSectors < skirtPanelColumns ? 1 : -1;
        this.resetDirections[i*3] = this.point.x*sign;
        this.resetDirections[i*3+1] = this.point.y*sign;
        this.resetDirections[i*3+2] = this.point.z*sign;
      }
    }
    for (let i = 0; i < legJoints.length; i++) {
      this.frame.fromArray(this.joints,legJoints[i]*16);
      this.legs[i].copy(this.bind[i]).applyMatrix4(this.frame).applyMatrix4(this.root).toArray(this.colliders,i*3);
    }
    // The rounded thigh cap belongs below the hip crease. Extending a full
    // capsule to the hip pivot falsely puts the pinned waistband inside it.
    for (const side of [0,3]) {
      this.point.subVectors(this.legs[side+1],this.legs[side]);
      this.legs[side].addScaledVector(this.point,1.65/this.point.length()).toArray(this.colliders,side*3);
    }
    this.acceleration[0] = wind*(2.8+1.1*Math.sin(seconds*1.4));
    this.acceleration[2] = wind*(1.8+.7*Math.sin(seconds*.93));
    // Catching up cosmetic cloth after a long display frame can stall the next
    // input and snapshot. Always project against the current pose and legs.
    const simulatedDt = this.profile ? Math.min(dt, 1/30) : dt;
    const positions = solver.update(simulatedDt,this.targets,this.colliders,this.acceleration,reset || this.replaced);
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
      constraints: this.current?.solver.constraintCount ?? 0,
      maxStretch: this.current?.solver.maxStretch ?? 1,
      solveMs: this.solveMs,
      colliders: this.legs.map(point => point.clone().applyMatrix4(this.inverseRoot).toArray()),
      capsules: clothCapsules,
    };
  }

  dispose() { this.texture.dispose(); this.garments.clear(); }
}

export const clothVertex = createClothSurfaceShader(skirtSectors,skirtRows,skirtPanelColumns);
