import { FixedStepAccumulator } from "./fixed-step.ts";
import { capsuleRayExit, type ClothCapsule } from "./cloth.ts";

export type ClothEdge = Readonly<{
  a: number;
  b: number;
  compliance: number;
  /** Allow folding/compression, resisting extension only. */
  maxLengthOnly?: boolean;
  /** Sample this edge's midpoint for body contact. */
  contact?: boolean;
  /** Geodesic tethers can exceed the straight bind-space distance. */
  restLength?: number;
}>;
export type ClothSurfaceOptions = {
  /** Packed xyz positions. Length units are owned by the caller. */
  rest: Float32Array;
  pinned: Uint8Array;
  edges: readonly ClothEdge[];
  capsules: readonly ClothCapsule[];
  clearance?: number;
  /** Velocity decay per second, independent of display refresh rate. */
  damping?: number;
  /** Weak fabric shape memory, in inverse seconds squared. */
  shapeMemory?: number;
  iterations?: number;
  /** Fixed simulation frequency. Smaller steps improve moving-body contact. */
  simulationHz?: number;
  /** Maximum endpoint correction per contact pass, in caller length units. */
  maxContactCorrection?: number;
  /** Optional reset escape rays in the current inertial frame, one per vertex.
   * The host may update this buffer before seeking into an arbitrary body pose. */
  resetDirections?: Float32Array;
};

/** Build extension limits for structural, shear and soft bending edges.
 * Compression represents folds below grid resolution. A wrapped grid shares
 * side-seam particles between its front and back panels. */
export function clothGridEdges(columns: number, rows: number, wrap = false): ClothEdge[] {
  if (!Number.isInteger(columns) || columns < 3 || !Number.isInteger(rows) || rows < 2)
    throw new RangeError("Cloth grids need at least three columns and two rows");
  const edges: ClothEdge[] = [];
  const add = (a: number, column: number, row: number, compliance: number, contact: boolean) => {
    if (row < rows && (wrap || column < columns))
      edges.push({ a, b: row * columns + column % columns, compliance, contact, maxLengthOnly: true });
  };
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const a = row * columns + column;
      add(a, column + 1, row, 0, true);
      add(a, column, row + 1, 0, true);
      add(a, column + 1, row + 1, 2e-6, true);
      if (row + 1 < rows && (wrap || column + 1 < columns))
        edges.push({ a: row * columns + (column + 1) % columns, b: a + columns, compliance: 2e-6, contact: true, maxLengthOnly: true });
      add(a, column + 2, row, .001, false);
      add(a, column, row + 2, .001, false);
    }
  }
  return edges;
}

/** Coarse unilateral constraints carry motion across and down the sheet quickly.
 * Limits follow the sewn path so the garment remains free to fold. */
export function clothGridTethers(columns: number, rows: number, rest: Float32Array): ClothEdge[] {
  if (!Number.isInteger(columns) || columns < 3 || !Number.isInteger(rows) || rows < 2 ||
      rest.length !== columns*rows*3)
    throw new RangeError("Invalid cloth tether grid");
  const edges: ClothEdge[] = [];
  for (const span of [8,4,2]) {
    for (let row = span; row < rows; row++) {
      for (let col = 0; col < columns; col++) {
        let restLength = 0;
        for (let y = row-span; y < row; y++) {
          const a = (y*columns+col)*3, b = a+columns*3;
          restLength += Math.hypot(rest[b]-rest[a],rest[b+1]-rest[a+1],rest[b+2]-rest[a+2]);
        }
        edges.push({ a: (row-span)*columns+col, b: row*columns+col,
          compliance: 0, maxLengthOnly: true, restLength });
      }
    }
    for (let row = 0; row < rows; row++) {
      for (let col = span; col < columns; col++) {
        let restLength = 0;
        for (let x = col-span; x < col; x++) {
          const a = (row*columns+x)*3, b = a+3;
          restLength += Math.hypot(rest[b]-rest[a],rest[b+1]-rest[a+1],rest[b+2]-rest[a+2]);
        }
        edges.push({ a: row*columns+col-span, b: row*columns+col,
          compliance: 0, maxLengthOnly: true, restLength });
      }
    }
  }
  return edges;
}

/** Fixed-step XPBD cloth. Only roots are kinematic. Contacts are unilateral
 * closest-point projections, retaining tangential motion without leg binding.
 * Arrays and constraints are allocated at creation, and reused during playback. */
export class ClothSurface {
  readonly positions: Float32Array;
  readonly rendered: Float32Array;
  private readonly previous: Float32Array;
  private readonly beforeStep: Float32Array;
  private readonly oldTargets: Float32Array;
  private readonly targets: Float32Array;
  private readonly oldColliders: Float32Array;
  private readonly beforeColliders: Float32Array;
  private readonly colliders: Float32Array;
  private readonly lengths: Float32Array;
  private readonly multipliers: Float32Array;
  private readonly contactEdges: readonly ClothEdge[];
  private readonly rayPoint = { x: 0, y: 0, z: 0 };
  private readonly rayDirection = { x: 0, y: 0, z: 1 };
  private readonly rayStart = { x: 0, y: 0, z: 0 };
  private readonly rayEnd = { x: 0, y: 0, z: 0 };
  private readonly clock: FixedStepAccumulator;
  private readonly stepHz: number;
  private readonly frame = { steps: 0, alpha: 0, droppedSteps: 0 };
  private readonly clearance: number;
  private readonly damping: number;
  private readonly memory: number;
  private readonly iterations: number;
  private readonly options: ClothSurfaceOptions;
  private ready = false;

  constructor(options: ClothSurfaceOptions) {
    this.options = options;
    const { rest, pinned, edges, capsules } = options;
    this.clearance = options.clearance ?? .08;
    this.damping = options.damping ?? 3;
    this.memory = options.shapeMemory ?? 10;
    this.iterations = options.iterations ?? 8;
    this.stepHz = options.simulationHz ?? 120;
    if (rest.length === 0 || rest.length !== pinned.length * 3 || !rest.every(Number.isFinite) ||
        ![this.clearance, this.damping, this.memory].every(value => Number.isFinite(value) && value >= 0) ||
        (options.maxContactCorrection !== undefined && (!Number.isFinite(options.maxContactCorrection) || options.maxContactCorrection <= 0)) ||
        !Number.isInteger(this.iterations) || this.iterations < 1 ||
        !Number.isInteger(this.stepHz) || this.stepHz < 30 || this.stepHz > 480)
      throw new RangeError("Invalid cloth surface configuration");
    this.clock = new FixedStepAccumulator(1000 / this.stepHz, 16);
    this.positions = rest.slice();
    this.rendered = rest.slice();
    this.previous = rest.slice();
    this.beforeStep = rest.slice();
    this.oldTargets = rest.slice();
    this.targets = rest.slice();
    this.lengths = new Float32Array(edges.length);
    this.multipliers = new Float32Array(edges.length);
    this.contactEdges = edges.filter(edge => edge.contact);
    edges.forEach(({ a, b, compliance }, i) => {
      if (![a, b].every(id => Number.isInteger(id) && id >= 0 && id < pinned.length) || a === b ||
          !Number.isFinite(compliance) || compliance < 0)
        throw new RangeError("Invalid cloth edge");
      this.lengths[i] = edges[i].restLength ?? Math.hypot(rest[a*3]-rest[b*3], rest[a*3+1]-rest[b*3+1], rest[a*3+2]-rest[b*3+2]);
      if (!Number.isFinite(this.lengths[i]) || this.lengths[i] <= 0) throw new RangeError("Invalid cloth edge length");
    });
    if (options.resetDirections && options.resetDirections.length !== rest.length)
      throw new RangeError("Invalid cloth reset directions");
    let colliderCount = 0;
    for (const { a, b, radius } of capsules) {
      if (![a,b].every(id => Number.isInteger(id) && id >= 0) || !Number.isFinite(radius) || radius <= 0)
        throw new RangeError("Invalid cloth capsule");
      colliderCount = Math.max(colliderCount, a+1, b+1);
    }
    this.oldColliders = new Float32Array(colliderCount * 3);
    this.beforeColliders = new Float32Array(colliderCount * 3);
    this.colliders = new Float32Array(colliderCount * 3);
  }

  private constrain(p: Float32Array, reverse = false) {
    const { pinned, edges } = this.options;
    const direction = reverse ? -1 : 1;
    for (let i = reverse ? edges.length-1 : 0; i >= 0 && i < edges.length; i += direction) {
      const { a, b, compliance, maxLengthOnly } = edges[i];
      const wa = pinned[a] ? 0 : 1, wb = pinned[b] ? 0 : 1;
      const weight = wa + wb;
      if (weight === 0) continue;
      const ai = a*3, bi = b*3;
      const dx = p[ai]-p[bi], dy = p[ai+1]-p[bi+1], dz = p[ai+2]-p[bi+2];
      const length = Math.sqrt(dx*dx+dy*dy+dz*dz);
      if (length < 1e-8) continue;
      // A coarse edge represents fabric that can buckle below grid resolution.
      // Forcing a compressed edge apart wedges the sheet against moving legs.
      if (maxLengthOnly && length < this.lengths[i]) { this.multipliers[i] = 0; continue; }
      const alpha = compliance * this.stepHz * this.stepHz;
      const delta = (this.lengths[i]-length-alpha*this.multipliers[i]) / (weight+alpha);
      this.multipliers[i] += delta;
      const scale = delta/length;
      p[ai] += wa*dx*scale; p[ai+1] += wa*dy*scale; p[ai+2] += wa*dz*scale;
      p[bi] -= wb*dx*scale; p[bi+1] -= wb*dy*scale; p[bi+2] -= wb*dz*scale;
    }
  }

  private moveContact(p: Float32Array, at: number, nx: number, ny: number, nz: number, push: number, velocity: boolean, bodyNormal: number) {
    p[at] += nx*push; p[at+1] += ny*push; p[at+2] += nz*push;
    if (!velocity) return;
    this.previous[at] += nx*push; this.previous[at+1] += ny*push; this.previous[at+2] += nz*push;
    const normal = (p[at]-this.previous[at])*nx + (p[at+1]-this.previous[at+1])*ny + (p[at+2]-this.previous[at+2])*nz;
    if (normal < bodyNormal) {
      const impulse = normal-bodyNormal;
      this.previous[at] += impulse*nx; this.previous[at+1] += impulse*ny; this.previous[at+2] += impulse*nz;
    }
  }

  private contactSample(positions: Float32Array, colliders: Float32Array, a: number, b: number, t: number, velocity: boolean) {
    const { pinned, capsules } = this.options;
    const ua = 1-t, ub = t, wa = pinned[a] ? 0 : ua, wb = pinned[b] ? 0 : ub;
    const weight = wa*ua+wb*ub;
    if (weight === 0) return;
    const ai = a*3, bi = b*3;
    for (const capsule of capsules) {
      const ca = capsule.a*3, cb = capsule.b*3;
      const sx = colliders[cb]-colliders[ca], sy = colliders[cb+1]-colliders[ca+1], sz = colliders[cb+2]-colliders[ca+2];
      const x = positions[ai]*ua+positions[bi]*ub-colliders[ca];
      const y = positions[ai+1]*ua+positions[bi+1]*ub-colliders[ca+1];
      const z = positions[ai+2]*ua+positions[bi+2]*ub-colliders[ca+2];
      const along = Math.max(0,Math.min(1,(x*sx+y*sy+z*sz)/(sx*sx+sy*sy+sz*sz || 1)));
      let nx = x-along*sx, ny = y-along*sy, nz = z-along*sz;
      const distance2 = nx*nx+ny*ny+nz*nz, support = capsule.radius+this.clearance;
      if (distance2 >= support*support) continue;
      const distance = Math.sqrt(distance2);
      if (distance < 1e-8) { nx = 0; ny = 0; nz = 1; }
      else { nx /= distance; ny /= distance; nz /= distance; }
      const correction = Math.min((support-distance)/weight,(this.options.maxContactCorrection ?? Infinity)/Math.max(wa,wb));
      // Transfer only normal body motion. Tangential velocity remains free,
      // while a striking knee gives the cloth momentum to lift away again.
      const before = this.beforeColliders;
      const bodyNormal = velocity ?
        ((colliders[ca]-before[ca])*(1-along)+(colliders[cb]-before[cb])*along)*nx+
        ((colliders[ca+1]-before[ca+1])*(1-along)+(colliders[cb+1]-before[cb+1])*along)*ny+
        ((colliders[ca+2]-before[ca+2])*(1-along)+(colliders[cb+2]-before[cb+2])*along)*nz : 0;
      this.moveContact(positions,ai,nx,ny,nz,wa*correction,velocity,bodyNormal);
      if (wb > 0) this.moveContact(positions,bi,nx,ny,nz,wb*correction,velocity,bodyNormal);
    }
  }

  private contact(positions: Float32Array, colliders: Float32Array, updateVelocity: boolean) {
    if (this.options.capsules.length === 0) return;
    for (const { a, b } of this.contactEdges) this.contactSample(positions,colliders,a,b,.5,updateVelocity);
    const { pinned } = this.options;
    for (let i = 0; i < pinned.length; i++) {
      if (pinned[i]) continue;
      this.contactSample(positions,colliders,i,i,0,updateVelocity);
    }
  }

  private untangle(p: Float32Array, colliders: Float32Array) {
    const { resetDirections, pinned, capsules } = this.options;
    if (!resetDirections) return;
    const point = this.rayPoint, direction = this.rayDirection, a = this.rayStart, b = this.rayEnd;
    for (let i = 0; i < pinned.length; i++) {
      if (pinned[i]) continue;
      const k = i*3;
      point.x = p[k]; point.y = p[k+1]; point.z = p[k+2];
      direction.x = resetDirections[k]; direction.y = resetDirections[k+1]; direction.z = resetDirections[k+2];
      let push = 0;
      for (const capsule of capsules) {
        const ai = capsule.a*3, bi = capsule.b*3;
        a.x = colliders[ai]; a.y = colliders[ai+1]; a.z = colliders[ai+2];
        b.x = colliders[bi]; b.y = colliders[bi+1]; b.z = colliders[bi+2];
        push = Math.max(push,capsuleRayExit(point,direction,a,b,capsule.radius+this.clearance));
      }
      p[k] += direction.x*push; p[k+1] += direction.y*push; p[k+2] += direction.z*push;
    }
  }

  /** Inputs use a common inertial coordinate frame, in length units and seconds.
   * Reset for teleport, seek or garment replacement. Ordinary clip changes keep momentum. */
  update(dt: number, targets: Float32Array, colliders: Float32Array,
    acceleration: readonly [number, number, number], reset = false) {
    if (!Number.isFinite(dt) || targets.length !== this.positions.length || colliders.length !== this.colliders.length ||
        !acceleration.every(Number.isFinite))
      throw new RangeError("Invalid cloth frame");
    const p = this.positions, { pinned } = this.options;
    if (reset || !this.ready) {
      p.set(targets); this.targets.set(targets); this.colliders.set(colliders); this.beforeColliders.set(colliders);
      this.untangle(p,colliders);
      this.multipliers.fill(0);
      for (let iteration = 0; iteration < this.iterations*16; iteration++) {
        this.constrain(p,iteration%2 === 1); this.contact(p,colliders,false);
      }
      this.previous.set(p); this.beforeStep.set(p); this.rendered.set(p);
      this.clock.reset(); this.ready = true;
    } else {
      const frame = this.clock.advance(dt*1000,this.frame);
      const h = 1/this.stepHz, decay = Math.exp(-this.damping*h);
      for (let step = 0; step < frame.steps; step++) {
        // Sample body inputs at each fixed-step boundary within this display
        // frame. This also handles display frames with no physics step.
        const blend = Math.max(0,1-(frame.steps-step-1+frame.alpha)*h/Math.max(dt,h/1e6));
        this.beforeColliders.set(this.colliders);
        for (let k = 0; k < targets.length; k++) this.targets[k] = this.oldTargets[k]+(targets[k]-this.oldTargets[k])*blend;
        for (let k = 0; k < colliders.length; k++) this.colliders[k] = this.oldColliders[k]+(colliders[k]-this.oldColliders[k])*blend;
        this.beforeStep.set(p);
        for (let i = 0; i < pinned.length; i++) {
          const k = i*3;
          for (let axis = 0; axis < 3; axis++) {
            const at = k+axis, value = p[at];
            p[at] = pinned[i] ? this.targets[at] : value+(value-this.previous[at])*decay+
              (acceleration[axis]+this.memory*(this.targets[at]-value))*h*h;
            this.previous[at] = value;
          }
        }
        this.multipliers.fill(0);
        for (let iteration = 0; iteration < this.iterations; iteration++) {
          this.constrain(p,iteration%2 === 1); this.contact(p,this.colliders,true);
        }
        this.contact(p,this.colliders,true);
      }
      for (let i = 0; i < pinned.length; i++) {
        for (let axis = 0; axis < 3; axis++) {
          const k = i*3+axis;
          // Predict less than one fixed step to match the current body pose.
          // A whole-step delayed cloth surface would collide with the next
          // body pose and create stretched edges during fast limb motion.
          this.rendered[k] = pinned[i] ? targets[k] : p[k]+(p[k]-this.beforeStep[k])*frame.alpha;
        }
      }
      // Prediction meets the current body with connected-sheet constraints.
      // Projecting individual vertices alone stretches the visible triangles.
      this.multipliers.fill(0);
      for (let pass = 0; pass < this.iterations; pass++) {
        this.constrain(this.rendered,pass%2 === 1); this.contact(this.rendered,colliders,false);
      }
    }
    this.oldTargets.set(targets); this.oldColliders.set(colliders);
    return this.rendered;
  }

  get maxStretch() {
    let result = 1;
    const p = this.rendered;
    this.options.edges.forEach(({ a, b, compliance, restLength }, i) => {
      if (compliance > 1e-7 || restLength !== undefined) return;
      const length = Math.hypot(p[a*3]-p[b*3],p[a*3+1]-p[b*3+1],p[a*3+2]-p[b*3+2]);
      result = Math.max(result,length/this.lengths[i]);
    });
    return result;
  }

  get constraintCount() { return this.options.edges.length; }
}

/** GPU skin and splat passes sample the same simulated surface. Normalized
 * clothPin encodes row, wrapped column and outer(1)/inner(.5) surface. */
export function createClothSurfaceShader(columns: number, rows: number, panelColumns = 0) {
  return `
attribute vec3 clothPin;
uniform sampler2D clothSurface;
vec3 clothPoint(vec2 grid){
  ${panelColumns ? `float base=floor(floor(clothPin.y*${columns}.+.5)/${panelColumns}.)*${panelColumns}.;
  float column=clamp(grid.x,base,base+${panelColumns-1}.);` : `float column=mod(grid.x+${columns}.,${columns}.);`}
  vec2 uv=vec2((column+.5)/${columns}.,(clamp(grid.y,0.,${rows-1}.)+.5)/${rows}.);
  return texture2D(clothSurface,uv).xyz;
}
vec2 clothGrid(){return floor(vec2(clothPin.y*${columns}.,clothPin.x*${rows-1}.)+.5);}
vec3 clothNormal(vec3 fallback){
  if(clothPin.z<=0.) return fallback;
  vec2 grid=clothGrid();
  vec3 across=clothPoint(grid+vec2(1.,0.))-clothPoint(grid-vec2(1.,0.));
  vec3 down=clothPoint(grid+vec2(0.,1.))-clothPoint(grid-vec2(0.,1.));
  vec3 n=cross(across,down);
  return (dot(n,n)>1e-12 ? normalize(n) : fallback)*(clothPin.z>.75 ? 1. : -1.);
}
vec3 drape(vec3 p,vec3 resting){
  if(clothPin.z<=0.) return p;
  return clothPoint(clothGrid())+clothNormal(vec3(0.,0.,1.))*.014;
}`;
}
