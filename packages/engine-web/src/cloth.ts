export type ClothPoint = Readonly<{ x: number; y: number; z: number }>;
export type ClothCapsule = Readonly<{ a: number; b: number; radius: number }>;
export type ClothFieldSample = Readonly<{ point: ClothPoint; direction: ClothPoint; flex: number }>;

function sphereExit(x: number, y: number, z: number, dx: number, dy: number, dz: number, radius: number) {
  const projection = x*dx + y*dy + z*dz;
  const discriminant = projection*projection - (x*x + y*y + z*z - radius*radius);
  return discriminant < 0 ? 0 : Math.max(0, -projection + Math.sqrt(discriminant));
}

/** Furthest capsule exit along a unit ray, including both spherical caps.
 * Taking the maximum over colliders preserves the cloth's outside ordering. */
export function capsuleRayExit(p: ClothPoint, direction: ClothPoint, a: ClothPoint, b: ClothPoint, radius: number) {
  const x = p.x-a.x, y = p.y-a.y, z = p.z-a.z;
  const bx = b.x-a.x, by = b.y-a.y, bz = b.z-a.z;
  const { x: dx, y: dy, z: dz } = direction;
  let exit = Math.max(
    sphereExit(x,y,z,dx,dy,dz,radius),
    sphereExit(p.x-b.x,p.y-b.y,p.z-b.z,dx,dy,dz,radius),
  );
  const length2 = bx*bx + by*by + bz*bz;
  const along = bx*dx + by*dy + bz*dz;
  const origin = bx*x + by*y + bz*z;
  const A = length2-along*along;
  const B = length2*(x*dx+y*dy+z*dz)-origin*along;
  const C = length2*(x*x+y*y+z*z-radius*radius)-origin*origin;
  const discriminant = B*B-A*C;
  if (A > 1e-8*length2 && discriminant >= 0) {
    const t = (-B+Math.sqrt(discriminant))/A;
    const axis = origin+t*along;
    if (axis >= 0 && axis <= length2) exit = Math.max(exit,t);
  }
  return exit;
}

// Same equations for the final GPU constraint, after skinning and wind.
export const capsuleCollisionGLSL = `
float sphereExit(vec3 p, vec3 direction, float radius){
  float projection=dot(p,direction);
  float h=projection*projection-dot(p,p)+radius*radius;
  if(h<0.) return 0.;
  return max(0.,-projection+sqrt(h));
}
float capsuleExit(vec3 p, vec3 direction, vec3 a, vec3 b, float radius){
  vec3 span=b-a, origin=p-a;
  float result=max(sphereExit(origin,direction,radius),sphereExit(p-b,direction,radius));
  float length2=dot(span,span), along=dot(span,direction), axial=dot(span,origin);
  float A=length2-along*along;
  float B=length2*dot(origin,direction)-axial*along;
  float C=length2*(dot(origin,origin)-radius*radius)-axial*axial;
  float h=B*B-A*C;
  if(A>1e-8*length2 && h>=0.){
    float t=(-B+sqrt(h))/A;
    float axis=axial+t*along;
    if(axis>=0. && axis<=length2) result=max(result,t);
  }
  return result;
}
// Continue the front-facing support beyond the projected silhouette. This
// avoids adjacent cloth vertices snapping to opposite sides of a bent limb.
float capsuleClothPush(vec3 p, vec3 direction, vec3 a, vec3 b, float radius, float smoothing){
  float exact=capsuleExit(p,direction,a,b,radius);
  if(smoothing<=0.) return exact;
  vec3 span=b-a;
  float along=dot(span,direction);
  vec3 transverse=span-direction*along;
  vec3 origin=p-a;
  origin-=direction*dot(origin,direction);
  float length2=dot(transverse,transverse);
  float t=clamp(dot(origin,transverse)/max(length2,1e-8),0.,1.);
  float distance=length(origin-transverse*t);
  float influence=1.-smoothstep(radius,radius+smoothing,distance);
  float endpoint=max(dot(a-p,direction),dot(b-p,direction))+radius;
  float tangent=dot(a+span*t-p,direction)+radius*sqrt(1.+along*along/max(length2,1e-8));
  return max(exact,max(0.,min(endpoint,tangent))*influence);
}`;

export type ClothFieldOptions = {
  sectors: number;
  /** Sector-major ordering. Each sector has the same number of height samples. */
  samples: readonly ClothFieldSample[];
  capsules: readonly ClothCapsule[];
  clearance?: number;
  damping?: number;
  liftLimit?: number;
};

/** Closed-cloth contact field. Displacement pairs are radial push and lift.
 * The caller owns coordinate transforms, garment surfaces, wind and GPU upload. */
export class ClothContactField {
  readonly displacement: Float32Array;
  private readonly target: Float32Array;
  private readonly velocity: Float32Array;
  private readonly components: number;
  private readonly clearance: number;
  private readonly damping: number;
  private readonly liftLimit: number;
  private readonly options: ClothFieldOptions;
  private ready = false;

  constructor(options: ClothFieldOptions) {
    this.options = options;
    const { sectors, samples, capsules } = options;
    this.clearance = options.clearance ?? 0;
    this.damping = options.damping ?? 18;
    this.liftLimit = options.liftLimit ?? 0;
    if (!Number.isInteger(sectors) || sectors < 3 || samples.length === 0 || samples.length % sectors !== 0)
      throw new RangeError("Cloth samples must form complete rings of at least three sectors");
    if (![this.clearance, this.damping, this.liftLimit].every(Number.isFinite) ||
        this.clearance < 0 || this.damping <= 0 || this.liftLimit < 0)
      throw new RangeError("Invalid cloth contact settings");
    for (const {point, direction, flex} of samples) {
      if (![point.x,point.y,point.z,direction.x,direction.y,direction.z,flex].every(Number.isFinite) ||
          Math.abs(Math.hypot(direction.x,direction.y,direction.z)-1) > 1e-5 || flex < 0 || flex > 1)
        throw new RangeError("Cloth samples require finite positions, unit directions and flex in [0,1]");
    }
    for (const {a,b,radius} of capsules) {
      if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0 || !Number.isFinite(radius) || radius <= 0)
        throw new RangeError("Invalid cloth capsule");
    }
    this.components = samples.length / sectors * 2;
    this.displacement = new Float32Array(samples.length * 2);
    this.target = new Float32Array(this.displacement.length);
    this.velocity = new Float32Array(this.displacement.length);
  }

  reset() { this.ready = false; }

  update(points: readonly ClothPoint[], dt: number, reset = false) {
    if (!Number.isFinite(dt)) throw new RangeError("Cloth delta time must be finite");
    const {sectors,samples,capsules} = this.options;
    for (let i=0; i<samples.length; i++) {
      const {point,direction,flex} = samples[i];
      let push=0;
      for (const {a,b,radius} of capsules)
        push=Math.max(push,capsuleRayExit(point,direction,points[a],points[b],radius+this.clearance));
      this.target[i*2]=flex === 0 ? 0 : push;
      this.target[i*2+1]=Math.min(this.liftLimit*flex,push*push/(2*Math.max(1,-point.y)));
    }
    const snap=reset || !this.ready;
    const h=Math.min(.1,Math.max(0,dt)), omega=this.damping, decay=Math.exp(-omega*h);
    for (let sector=0; sector<sectors; sector++) {
      const prev=(sector+sectors-1)%sectors, next=(sector+1)%sectors;
      for (let c=0; c<this.components; c++) {
        const k=sector*this.components+c;
        const target=.60*this.target[k]+.20*(this.target[prev*this.components+c]+this.target[next*this.components+c]);
        const offset=this.displacement[k]-target, term=this.velocity[k]+omega*offset;
        let value=snap ? target : target+(offset+term*h)*decay;
        let speed=snap ? 0 : (this.velocity[k]-omega*term*h)*decay;
        // A projected contact starts at rest. Release then retains spring velocity.
        const contact=c%2 === 0 ? this.target[k] : 0;
        if (value < contact) { value=contact; speed=0; }
        if (samples[Math.floor(k/2)].flex === 0) { value=0; speed=0; }
        this.displacement[k]=value;
        this.velocity[k]=speed;
      }
    }
    this.ready=true;
    return this.displacement;
  }
}

export type ClothShaderOptions = {
  sectors: number;
  capsules: readonly ClothCapsule[];
  clearance: number;
  /** Transverse release width for continuous open-panel contact. Same length units. */
  contactSmoothing?: number;
  /** GLSL expression for the current cloth attachment's skinning matrix. */
  frameMatrix: string;
};

/** Two support rings plus a final capsule constraint, shared by mesh and splats.
 * clothPin encodes flexibility, circumferential phase/front side, closed/open. */
export function createClothDeformationShader({sectors,capsules,clearance,contactSmoothing=.5,frameMatrix}: ClothShaderOptions) {
  const points=Math.max(...capsules.flatMap(({a,b})=>[a,b]))+1;
  return `
attribute vec3 clothPin;
uniform vec3 clothLegs[${points}];
uniform vec3 clothOrigin;
uniform float clothTime, clothWind;
uniform vec4 skirtField[${sectors}];
${capsuleCollisionGLSL}
vec3 clearCloth(vec3 p, vec3 outward, float smoothing){
  float push=0.;
  ${capsules.map(({a,b,radius}) => `push=max(push,capsuleClothPush(p,outward,clothLegs[${a}],clothLegs[${b}],${radius+clearance},smoothing));`).join("\n  ")}
  return p+outward*push;
}
vec3 drape(vec3 p, vec3 resting){
  float flex=clothPin.x;
  if(flex<=0.) return p;
  mat4 frame=${frameMatrix};
  vec3 right=normalize(frame[0].xyz), front=normalize(frame[2].xyz);
  if(clothPin.z>.5){
    float sector=clothPin.y*${sectors}.;
    int a=int(floor(sector))%${sectors}, b=(a+1)%${sectors};
    vec4 field=mix(skirtField[a],skirtField[b],fract(sector));
    vec2 delta=flex<.5 ? field.xy*(2.*flex) : mix(field.xy,field.zw,2.*flex-1.);
    vec3 radial=normalize(right*(resting.x-clothOrigin.x)+front*(resting.z-clothOrigin.z));
    vec3 up=normalize(frame[1].xyz);
    float theta=clothPin.y*6.2831853;
    float breeze=clothWind*flex*flex*(.095*sin(theta+1.75*clothTime)+.045*sin(3.*theta-2.2*clothTime));
    p+=radial*(delta.x+breeze)+up*(delta.y+.4*breeze);
    return clearCloth(p,radial,${contactSmoothing.toFixed(6)});
  }
  vec3 outward=front*(clothPin.y>.5 ? 1. : -1.);
  float wave=sin(clothTime*2.094395+resting.x*.83-flex*2.)
    +.36*sin(clothTime*4.123340-resting.x*1.2-flex*3.);
  p+=(front*wave+right*.26*sin(clothTime*2.585268+flex*3.))*clothWind*flex*flex*.48;
  return clearCloth(p,outward,${contactSmoothing.toFixed(6)});
}`;
}
