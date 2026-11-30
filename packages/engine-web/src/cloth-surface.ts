import { FixedStepAccumulator } from "./fixed-step.ts";
import type { ClothCapsule } from "./cloth.ts";

export type ClothEdge = Readonly<{ a: number; b: number; compliance: number }>;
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
};

/** Build structural, shear and soft bending constraints once at garment load.
 * A wrapped grid shares side-seam particles between its front and back panels. */
export function clothGridEdges(columns: number, rows: number, wrap = false): ClothEdge[] {
  if (!Number.isInteger(columns) || columns < 3 || !Number.isInteger(rows) || rows < 2)
    throw new RangeError("Cloth grids need at least three columns and two rows");
  const edges: ClothEdge[] = [];
  const add = (a: number, column: number, row: number, compliance: number) => {
    if (row < rows && (wrap || column < columns))
      edges.push({ a, b: row * columns + column % columns, compliance });
  };
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const a = row * columns + column;
      add(a, column + 1, row, 1e-7);
      add(a, column, row + 1, 1e-7);
      add(a, column + 1, row + 1, 2e-6);
      if (row + 1 < rows && (wrap || column + 1 < columns))
        edges.push({ a: row * columns + (column + 1) % columns, b: a + columns, compliance: 2e-6 });
      add(a, column + 2, row, .001);
      add(a, column, row + 2, .001);
    }
  }
  return edges;
}

/** Fixed-120-Hz XPBD cloth. Only roots are kinematic. Contacts are unilateral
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
  private readonly colliders: Float32Array;
  private readonly lengths: Float32Array;
  private readonly multipliers: Float32Array;
  private readonly clock = new FixedStepAccumulator(1000 / 120, 8);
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
    if (rest.length === 0 || rest.length !== pinned.length * 3 || !rest.every(Number.isFinite) ||
        ![this.clearance, this.damping, this.memory].every(value => Number.isFinite(value) && value >= 0) ||
        !Number.isInteger(this.iterations) || this.iterations < 1)
      throw new RangeError("Invalid cloth surface configuration");
    this.positions = rest.slice();
    this.rendered = rest.slice();
    this.previous = rest.slice();
    this.beforeStep = rest.slice();
    this.oldTargets = rest.slice();
    this.targets = rest.slice();
    this.lengths = new Float32Array(edges.length);
    this.multipliers = new Float32Array(edges.length);
    edges.forEach(({ a, b, compliance }, i) => {
      if (![a, b].every(id => Number.isInteger(id) && id >= 0 && id < pinned.length) || a === b ||
          !Number.isFinite(compliance) || compliance < 0)
        throw new RangeError("Invalid cloth edge");
      this.lengths[i] = Math.hypot(rest[a*3]-rest[b*3], rest[a*3+1]-rest[b*3+1], rest[a*3+2]-rest[b*3+2]);
    });
    let colliderCount = 0;
    for (const { a, b, radius } of capsules) {
      if (![a,b].every(id => Number.isInteger(id) && id >= 0) || !Number.isFinite(radius) || radius <= 0)
        throw new RangeError("Invalid cloth capsule");
      colliderCount = Math.max(colliderCount, a+1, b+1);
    }
    this.oldColliders = new Float32Array(colliderCount * 3);
    this.colliders = new Float32Array(colliderCount * 3);
  }

  private constrain() {
    const p = this.positions, { pinned, edges } = this.options;
    for (let i = 0; i < edges.length; i++) {
      const { a, b, compliance } = edges[i];
      const wa = pinned[a] ? 0 : 1, wb = pinned[b] ? 0 : 1;
      const weight = wa + wb;
      if (weight === 0) continue;
      const ai = a*3, bi = b*3;
      const dx = p[ai]-p[bi], dy = p[ai+1]-p[bi+1], dz = p[ai+2]-p[bi+2];
      const length = Math.sqrt(dx*dx+dy*dy+dz*dz);
      if (length < 1e-8) continue;
      const alpha = compliance * 120 * 120;
      const delta = (this.lengths[i]-length-alpha*this.multipliers[i]) / (weight+alpha);
      this.multipliers[i] += delta;
      const scale = delta/length;
      p[ai] += wa*dx*scale; p[ai+1] += wa*dy*scale; p[ai+2] += wa*dz*scale;
      p[bi] -= wb*dx*scale; p[bi+1] -= wb*dy*scale; p[bi+2] -= wb*dz*scale;
    }
  }

  private contact(positions: Float32Array, colliders: Float32Array, updateVelocity: boolean) {
    const { pinned, capsules } = this.options;
    for (let i = 0; i < pinned.length; i++) {
      if (pinned[i]) continue;
      const k = i*3;
      for (const { a, b, radius } of capsules) {
        const ai = a*3, bi = b*3;
        const sx = colliders[bi]-colliders[ai], sy = colliders[bi+1]-colliders[ai+1], sz = colliders[bi+2]-colliders[ai+2];
        const x = positions[k]-colliders[ai], y = positions[k+1]-colliders[ai+1], z = positions[k+2]-colliders[ai+2];
        const along = Math.max(0,Math.min(1,(x*sx+y*sy+z*sz)/(sx*sx+sy*sy+sz*sz || 1)));
        let nx = x-along*sx, ny = y-along*sy, nz = z-along*sz;
        const distance2 = nx*nx+ny*ny+nz*nz, support = radius+this.clearance;
        if (distance2 >= support*support) continue;
        const distance = Math.sqrt(distance2);
        // A collapsed contact has a deterministic radial escape direction.
        if (distance < 1e-8) { nx = 0; ny = 0; nz = 1; }
        else { nx /= distance; ny /= distance; nz /= distance; }
        const push = support-distance;
        positions[k] += nx*push; positions[k+1] += ny*push; positions[k+2] += nz*push;
        if (updateVelocity) {
          // Positional separation must not become an artificial outward kick.
          this.previous[k] += nx*push;
          this.previous[k+1] += ny*push;
          this.previous[k+2] += nz*push;
          const normal = (positions[k]-this.previous[k])*nx +
            (positions[k+1]-this.previous[k+1])*ny + (positions[k+2]-this.previous[k+2])*nz;
          if (normal < 0) {
            this.previous[k] += normal*nx; this.previous[k+1] += normal*ny; this.previous[k+2] += normal*nz;
          }
        }
      }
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
      p.set(targets); this.targets.set(targets); this.colliders.set(colliders);
      this.multipliers.fill(0);
      for (let iteration = 0; iteration < this.iterations*4; iteration++) {
        this.constrain(); this.contact(p,colliders,false);
      }
      this.previous.set(p); this.beforeStep.set(p); this.rendered.set(p);
      this.clock.reset(); this.ready = true;
    } else {
      const frame = this.clock.advance(dt*1000,this.frame);
      const h = 1/120, decay = Math.exp(-this.damping*h);
      for (let step = 0; step < frame.steps; step++) {
        // Sample body inputs at each fixed-step boundary within this display
        // frame. This also handles display frames with no physics step.
        const blend = Math.max(0,1-(frame.steps-step-1+frame.alpha)*h/Math.max(dt,h/1e6));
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
          this.constrain(); this.contact(p,this.colliders,true);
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
      // Interpolation is also constrained against the current animated body.
      this.contact(this.rendered,colliders,false);
    }
    this.oldTargets.set(targets); this.oldColliders.set(colliders);
    return this.rendered;
  }

  get maxStretch() {
    let result = 1;
    const p = this.rendered;
    this.options.edges.forEach(({ a, b, compliance }, i) => {
      if (compliance > 1e-7) return;
      const length = Math.hypot(p[a*3]-p[b*3],p[a*3+1]-p[b*3+1],p[a*3+2]-p[b*3+2]);
      result = Math.max(result,length/this.lengths[i]);
    });
    return result;
  }
}

/** GPU skin and splat passes sample the same simulated surface. Normalized
 * clothPin encodes row, wrapped column and outer(1)/inner(.5) surface. */
export function createClothSurfaceShader(columns: number, rows: number) {
  return `
attribute vec3 clothPin;
uniform sampler2D clothSurface;
vec3 clothPoint(vec2 grid){
  vec2 uv=vec2((mod(grid.x+${columns}.,${columns}.)+.5)/${columns}.,(clamp(grid.y,0.,${rows-1}.)+.5)/${rows}.);
  return texture2D(clothSurface,uv).xyz;
}
vec2 clothGrid(){return floor(vec2(clothPin.y*${columns}.,clothPin.x*${rows-1}.)+.5);}
vec3 clothNormal(vec3 fallback){
  if(clothPin.z<=0.) return fallback;
  vec2 grid=clothGrid();
  vec3 across=clothPoint(grid+vec2(1.,0.))-clothPoint(grid-vec2(1.,0.));
  vec3 down=clothPoint(grid+vec2(0.,1.))-clothPoint(grid-vec2(0.,1.));
  return normalize(cross(across,down))*(clothPin.z>.75 ? 1. : -1.);
}
vec3 drape(vec3 p,vec3 resting){
  if(clothPin.z<=0.) return p;
  return clothPoint(clothGrid())+clothNormal(vec3(0.,0.,1.))*.014;
}`;
}
