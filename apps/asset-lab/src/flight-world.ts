import {
  AdditiveBlending, BackSide, BoxGeometry, BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage,
  DataTexture, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshLambertMaterial, PlaneGeometry,
  Points, RedFormat, Scene, ShaderMaterial, SphereGeometry, Vector3, Vector4,
} from "three";
import { cameraBoxFraction, createVisualRandom, packQuantizedMesh, QuantizedHeightfield, ResourceScope, SurfaceStock, TerrainLod, WakeTrail } from "@game-engine/web";
import { CloudAtlas, gerstnerGLSL, InteractionTexture, interactionGLSL, quantizedGeometry, TerrainSurface } from "@game-engine/web/three";

const origin = [-96, -96] as const;
const extent = 192;
const waterHeight = 0;
const river = (z: number) => 12 + 13 * Math.sin(z * 0.039) + 5 * Math.sin(z * 0.082);
const peak = (x: number, z: number, px: number, pz: number, sx: number, sz: number, height: number) =>
  height * Math.exp(-(((x - px) / sx) ** 2 + ((z - pz) / sz) ** 2));
const terrainHeight = (x: number, z: number) => {
  const channel = Math.exp(-(((x - river(z)) / 12.5) ** 2));
  const plains = 2.1 + (0.7 * Math.sin(x * .105 + 1) * Math.sin(z * .082) + .35 * Math.cos(z * .17 + x * .14)) * (1 - channel);
  const ridges = peak(x, z, -75, -46, 19, 28, 23) + peak(x, z, -62, -81, 13, 16, 32)
    + peak(x, z, 67, -34, 19, 27, 34) + peak(x, z, 81, 7, 16, 14, 27)
    + peak(x, z, 81, 70, 22, 28, 21) + peak(x, z, -70, 68, 18, 20, 17);
  return plains - channel * 4.4 + ridges * (1 - channel * .9);
};

export const field = new QuantizedHeightfield(128, origin, extent / 128, terrainHeight);
export const floor = (x: number, z: number) => Math.max(waterHeight, field.sample(x, z));
export const start = [-26, 8.6, 46, 0.06] as const;
const padX = -25, padZ = -34, padY = floor(padX, padZ) + 0.75;
export const pad = [padX, padY + 0.64, padZ, 0] as const;

type Box = readonly [number, number, number, number, number, number];
type Building = { bounds: Box; color: string };

const hut = (x: number, z: number, width: number, depth: number, height: number, color: string): Building => {
  const ground = floor(x, z) - 0.52;
  return { bounds: [x - width / 2, ground, z - depth / 2, x + width / 2, ground + height, z + depth / 2], color };
};
const buildings: readonly Building[] = [
  hut(-37, -39, 8.4, 6.3, 7.6, "#ab7757"), hut(-40, -29, 5.6, 4.7, 5.1, "#bd9166"),
  hut(-29, -47, 5.2, 5.2, 6.5, "#897463"), hut(-15, -44, 6.6, 8, 4.3, "#c99369"),
  hut(36, 26, 6.6, 6.8, 6.1, "#a68a6e"), hut(47, 38, 6.2, 6.2, 10.5, "#926d58"),
  { bounds: [padX - 3.9, padY - 1.1, padZ - 3.9, padX + 3.9, padY, padZ + 3.9], color: "#795f45" },
];
export const boxes = buildings.map(({ bounds }) => bounds);

function sky(scope: ResourceScope, world: Scene, atlas: CloudAtlas) {
  const material = scope.own(new ShaderMaterial({
    side: BackSide, depthWrite: false, depthTest: false,
    uniforms: {
      uCloud: { value: atlas.texture }, uOldCloud: { value: atlas.texture },
      uCloudReady: { value: 0 }, uCloudMix: { value: 1 }, uHasOld: { value: 0 },
      uDay: { value: 1 }, uDrift: { value: 0 }, uSun: { value: new Vector3() },
    },
    vertexShader: `
      varying vec3 vRay;
      void main(){vRay=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
    `,
    fragmentShader: `
      varying vec3 vRay;
      uniform float uCloudReady,uCloudMix,uHasOld,uDay,uDrift;
      uniform vec3 uSun;
      uniform sampler2D uCloud,uOldCloud;
      void main(){
        const float pi=3.14159265359;
        vec3 r=normalize(vRay);
        float elev=max(r.y,0.);
        vec3 horizon=mix(vec3(.19,.22,.37),vec3(.98,.87,.72),uDay);
        vec3 zenith=mix(vec3(.07,.09,.20),vec3(.33,.62,.80),uDay);
        vec3 color=mix(horizon,zenith,pow(elev,.40));
        float disk=max(0.,dot(r,uSun));
        color+=vec3(1.,.80,.45)*uDay*(.18*pow(disk,21.)+.36*smoothstep(.9991,.9998,disk));
        if(uCloudReady>.5 && r.y>0.){
          vec2 uv=vec2(fract(atan(r.z,r.x)/(2.*pi)+uDrift),asin(elev)/(pi*.5));
          vec4 old=uHasOld>.5 && uCloudMix<1.?texture2D(uOldCloud,uv):vec4(0.);
          vec4 cloud=mix(old,texture2D(uCloud,uv),uCloudMix);
          color=color*(1.-cloud.a)+cloud.rgb;
        }
        gl_FragColor=linearToOutputTexel(sRGBTransferEOTF(vec4(color,1.)));
      }`,
  }));
  const dome = new Mesh(scope.own(new SphereGeometry(230, 24, 12)), material);
  dome.frustumCulled = false;
  dome.renderOrder = -3;
  world.add(dome);
  return dome;
}

function grass(scope: ResourceScope, interaction: InteractionTexture, stock: SurfaceStock, stockMap: DataTexture, seed: number) {
  const rng = createVisualRandom(seed);
  const count = 4200;
  const attributes = new Float32Array(4 * count), variation = new Uint8Array(count * 3);
  let accepted = 0;
  for (let i = 0; i < count; i++) {
    const x = (rng() - .5) * 178, z = (rng() - .5) * 178;
    const y = field.sample(x, z);
    if (y < .03 || y > 12 || (Math.abs(x - padX) < 6 && Math.abs(z - padZ) < 6)) continue;
    if (buildings.some(({ bounds: b }) => x > b[0] && x < b[3] && z > b[2] && z < b[5])) continue;
    attributes.set([x, y, z, rng()], accepted * 4);
    // Tint, azimuth and gust phase are independent of the stable LOD rank.
    for (let j = 0; j < 3; j++) variation[accepted * 3 + j] = Math.floor(rng() * 256);
    if (variation[accepted * 3] >= Math.ceil(.77 * 255)) stock.seed(x, z, 8);
    accepted++;
  }
  const geometry = scope.own(new InstancedBufferGeometry());
  geometry.setAttribute("position", new BufferAttribute(new Float32Array([
    -.18,0,0,.20,0,0,.035,.77,0, -.20,0,.02,.10,0,-.12,-.24,.56,.11, .08,0,.12,.24,0,-.15,.37,.49,.16,
  ]), 3));
  geometry.setAttribute("aRoot", new InstancedBufferAttribute(attributes.subarray(0, accepted * 4), 4));
  geometry.setAttribute("aVariation", new InstancedBufferAttribute(variation.subarray(0, accepted * 3), 3, true));
  geometry.instanceCount = accepted;
  const material = scope.own(new ShaderMaterial({
    side: DoubleSide,
    uniforms: { ...interaction.uniforms, uTime: { value: 0 }, uDay: { value: 1 }, uReference: { value: 22 },
      uStock: { value: stockMap }, uStockRegion: { value: new Vector4(stock.x0, stock.z0, 1/(stock.cellWidth * stock.size), 0) } },
    vertexShader: `
      ${interactionGLSL}
      attribute vec4 aRoot;
      attribute vec3 aVariation;
      uniform float uTime,uReference;
      uniform sampler2D uStock;
      uniform vec4 uStockRegion;
      varying vec3 vColor;
      void main(){
        float d=distance(aRoot.xyz,cameraPosition);
        float ratio=max(1.,d/uReference);
        float size=pow(ratio,.75);
        float keep=1./(size*size);
        float fade=smoothstep(0.,keep*.32+.000001,keep-aRoot.w);
        if(fade<.001){gl_Position=vec4(2.,2.,2.,1.);return;}
        vec4 wake=readInteraction(aRoot.xz);
        float aTint=aVariation.x;
        float angle=aVariation.y*6.2831853, c=cos(angle),s=sin(angle);
        vec3 blade=position;
        blade.xz=mat2(c,-s,s,c)*blade.xz;
        float tip=blade.y*blade.y;
        float breeze=sin(uTime*2.4+aRoot.x*.17+aRoot.z*.13+aVariation.z*.9)*.25;
        blade.xz+=tip*(wake.rg*1.9+vec2(breeze,.12));
        float flowers=step(.77,aTint)*smoothstep(.32,.72,blade.y);
        if(flowers>0.) flowers*=texture2D(uStock,(aRoot.xz-uStockRegion.xy)*uStockRegion.z).r;
        vColor=mix(vec3(.22,.34,.12),vec3(.56,.64,.26),blade.y+aTint*.24);
        vColor=mix(vColor,mix(vec3(1.,.67,.31),vec3(.98,.72,.77),step(.885,aTint)),flowers);
        gl_Position=projectionMatrix*viewMatrix*vec4(aRoot.xyz+blade*.74*size*fade,1.);
      }`,
    fragmentShader: `
      varying vec3 vColor;
      uniform float uDay;
      void main(){gl_FragColor=linearToOutputTexel(sRGBTransferEOTF(vec4(vColor*(.56+.44*uDay),1.)));}
    `,
  }));
  const reeds = new Mesh(geometry, material);
  reeds.frustumCulled = false;
  return reeds;
}

function water(scope: ResourceScope, interaction: InteractionTexture) {
  // Curved strip hugs the analytic river bed. Wet pixels fade at shallow banks.
  const segments = 128, lanes = 12, stride = lanes + 1;
  const data = new Float32Array((segments + 1) * stride * 3);
  const depth = new Float32Array((segments + 1) * stride);
  const index = new Uint16Array(segments * lanes * 6);
  for (let i = 0; i <= segments; i++) {
    const z = origin[1] + extent * i / segments, mid = river(z);
    for (let j = 0; j <= lanes; j++) {
      const ID = i * stride + j, x = mid + (j / lanes - .5) * 30;
      data.set([x, waterHeight, z], ID * 3);
      depth[ID] = -field.sample(x, z);
      if (i < segments && j < lanes) index.set([ID, ID + stride, ID + 1, ID + 1, ID + stride, ID + stride + 1], (i * lanes + j) * 6);
    }
  }
  const geometry = scope.own(new BufferGeometry()
    .setAttribute("position", new BufferAttribute(data, 3))
    .setAttribute("aDepth", new BufferAttribute(depth, 1))
    .setIndex(new BufferAttribute(index, 1)));
  const material = scope.own(new ShaderMaterial({
    uniforms: { ...interaction.uniforms, uTime: { value: 0 }, uDay: { value: 1 } },
    vertexShader: `
      ${gerstnerGLSL}
      attribute float aDepth;
      uniform float uTime;
      varying vec3 vWorld;
      varying float vDepth;
      void main(){
        vec3 p=position;
        vec3 wave=gerstner(p.xz,uTime,vec2(.32,1.),.10,5.1,1.1,.28)
          +gerstner(p.xz,uTime,vec2(-1.,.48),.047,2.2,.77,.17);
        p+=wave*smoothstep(.0,.72,aDepth);
        vWorld=p;vDepth=aDepth;
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      ${interactionGLSL}
      uniform float uTime,uDay;
      varying vec3 vWorld;
      varying float vDepth;
      void main(){
        if(vDepth<.01) discard;
        vec4 disturbance=readInteraction(vWorld.xz);
        vec3 shallow=vec3(.32,.69,.62),deep=vec3(.13,.37,.47);
        float pattern=sin(vWorld.x*3.1+sin(vWorld.z*1.5+uTime*.9))*sin(vWorld.z*2.3-uTime*.4);
        vec3 color=mix(shallow,deep,smoothstep(.0,2.2,vDepth));
        color+=vec3(.24,.32,.21)*pow(max(0.,pattern),5.)*(1.-smoothstep(.1,1.6,vDepth))*.45;
        vec3 n=normalize(cross(dFdx(vWorld),dFdy(vWorld)));
        float fresnel=pow(1.-max(0.,dot(n,normalize(cameraPosition-vWorld))),3.4);
        color=mix(color,vec3(.53,.68,.76),fresnel*.38);
        float ripples=sin(length(vWorld.xz*.47)*16.-uTime*5.+pattern);
        float foam=min(1.,disturbance.a*.9+disturbance.b*.31*(.5+.5*ripples));
        foam=max(foam,(1.-smoothstep(.07,.44,vDepth))*(.46+.30*pattern));
        color=mix(color,vec3(.89,.94,.78),foam*.78);
        gl_FragColor=linearToOutputTexel(sRGBTransferEOTF(vec4(color*(.48+.52*uDay),1.)));
      }`,
  }));
  return new Mesh(geometry, material);
}

function town(scope: ResourceScope, scene: Scene) {
  const prototype = new BoxGeometry(1, 1, 1);
  const packed = packQuantizedMesh({
    position: prototype.attributes.position.array, normal: prototype.attributes.normal.array,
    uv: prototype.attributes.uv.array, lodIndices: [prototype.index!.array],
  });
  prototype.dispose();
  const decoded = scope.own(quantizedGeometry(packed));
  const roofGeometry = scope.own(new BufferGeometry());
  roofGeometry.setAttribute("position", new BufferAttribute(new Float32Array([
    -.58,0,-.58, .58,0,-.58, 0,1,-.58, -.58,0,.58, .58,0,.58, 0,1,.58,
  ]), 3));
  roofGeometry.setIndex([0,3,2,2,3,5,2,5,1,1,5,4,0,2,1,3,4,5]);
  roofGeometry.computeVertexNormals();
  const roofMaterial = scope.own(new MeshLambertMaterial({ color: "#86534b", side: DoubleSide, flatShading: true }));
  const doorMaterial = scope.own(new MeshLambertMaterial({ color: "#504038" }));
  const windowMaterial = scope.own(new MeshLambertMaterial({ color: "#f3cf82", emissive: "#88532a", emissiveIntensity: .28 }));
  const pane = scope.own(new PlaneGeometry());
  for (const [id, { bounds: b, color }] of buildings.entries()) {
    const material = scope.own(new MeshLambertMaterial({ color }));
    const mesh = new Mesh(decoded, material);
    const landing = id === buildings.length - 1;
    for (let i = 0; i < 3; i++) {
      const top = i === 1 && !landing ? b[4] - 1.55 : b[i + 3];
      const size = top - b[i];
      mesh.position.setComponent(i, (top + b[i]) * .5 + packed.center[i] * size);
      mesh.scale.setComponent(i, packed.extent[i] / 32767 * size);
    }
    scene.add(mesh);
    if (landing) continue;
    const x = (b[0] + b[3]) * .5, z = (b[2] + b[5]) * .5, width = b[3] - b[0], length = b[5] - b[2];
    const roof = new Mesh(roofGeometry, roofMaterial);
    roof.position.set(x, b[4] - 1.55, z);
    roof.scale.set(width, 1.55, length);
    scene.add(roof);
    const door = new Mesh(pane, doorMaterial);
    door.position.set(x, b[1] + 1.48, b[5] + .013);
    door.scale.set(.94, 1.94, 1);
    scene.add(door);
    for (const side of [-1, 1]) {
      const window = new Mesh(pane, windowMaterial);
      window.position.set(x + width * .26 * side, Math.min(b[1] + 2.58, b[4] - 2.08), b[5] + .015);
      window.scale.set(.58, .72, 1);
      scene.add(window);
    }
  }
  const mark = new Mesh(scope.own(new PlaneGeometry(2.9, 2.9)), scope.own(new ShaderMaterial({
    vertexShader: `varying vec2 vP;void main(){vP=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 vP;
      void main(){
        float r=length(vP);
        if(r>.94)discard;
        float band = 1.-smoothstep(.035,.06,abs(r-.71));
        float sign = 1.-smoothstep(.05,.075,min(abs(vP.x),abs(vP.y)));
        float shape = max(band,sign*(1.-step(.38,r)));
        gl_FragColor=linearToOutputTexel(sRGBTransferEOTF(vec4(mix(vec3(.30,.24,.16),vec3(1.,.77,.40),shape),1.)));
      }`,
  })));
  mark.rotation.x = -Math.PI / 2;
  mark.position.set(padX, padY + .015, padZ);
  scene.add(mark);
  return packed.buffer.byteLength;
}

export class FlightSurfaceParticles {
  readonly points: Points;
  private readonly positions: Float32Array;
  private readonly velocities: Float32Array;
  private readonly attribute: BufferAttribute;
  private readonly visible: BufferAttribute;
  private readonly age: Float32Array;
  private readonly water: Uint8Array;
  private random = createVisualRandom(9830);
  private readonly wind = { x: 0, y: 0, z: 0 };
  private head = 0;
  private carry = 0;
  private readonly stock: SurfaceStock;
  private readonly count: number;

  constructor(scope: ResourceScope, stock: SurfaceStock, count = 400) {
    this.stock = stock;
    this.count = count;
    this.positions = new Float32Array(count * 3);
    this.velocities = new Float32Array(count * 3);
    this.age = new Float32Array(count);
    this.water = new Uint8Array(count);
    this.attribute = new BufferAttribute(this.positions, 3).setUsage(DynamicDrawUsage);
    this.visible = new BufferAttribute(new Float32Array(count), 1).setUsage(DynamicDrawUsage);
    const geometry = scope.own(new BufferGeometry().setAttribute("position", this.attribute).setAttribute("aLife", this.visible));
    const material = scope.own(new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending,
      vertexShader: `
        attribute float aLife;
        varying float vLife;
        void main(){
          vLife=aLife;
          vec4 p=modelViewMatrix*vec4(position,1.);
          gl_Position=aLife!=0.?projectionMatrix*p:vec4(2.,2.,2.,1.);
          gl_PointSize=clamp(52./max(1.,-p.z),1.5,8.);
        }`,
      fragmentShader: `
        varying float vLife;
        void main(){
          vec2 p=gl_PointCoord-.5;
          float petal=1.-smoothstep(.06,.25,p.x*p.x+2.*p.y*p.y);
          vec3 color=vLife<0.?vec3(.63,.86,.98):vec3(1.,.64+.24*vLife,.41+.21*vLife);
          gl_FragColor=vec4(color,petal*min(1.,abs(vLife)*3.)*.8);
        }`,
    }));
    this.points = new Points(geometry, material);
    this.points.frustumCulled = false;
  }

  reset() {
    this.age.fill(0); this.visible.array.fill(0); this.visible.needsUpdate = true; this.head = this.carry = 0;
    this.random = createVisualRandom(9830);
  }

  step(dt: number, x: number, y: number, z: number, speed: number, wake: WakeTrail) {
    const ground = floor(x, z);
    if (speed > 3 && y - ground < 5) this.carry += (17 + 2.5 * speed) * dt;
    while (this.carry >= 1) {
      this.carry--;
      const a = x + (this.random() - .5) * 4, b = z + (this.random() - .5) * 4;
      const land = field.sample(a, b);
      const isWater = land < waterHeight;
      if (!isWater && !this.stock.take(a, b)) continue;
      const i = this.head, j = i * 3;
      this.head = (i + 1) % this.count;
      this.water[i] = Number(isWater);
      this.positions.set([a, Math.max(waterHeight, land) + .17, b], j);
      this.velocities.set([(this.random() - .5) * .8, 1.1 + this.random() * 1.7, (this.random() - .5) * .8], j);
      this.age[i] = isWater ? .45 + this.random() * .4 : 1.7 + this.random();
    }
    const scale = -Math.expm1(-dt * 3.5);
    for (let i = 0; i < this.count; i++) {
      if (this.age[i] <= 0) continue;
      this.age[i] -= dt;
      (this.visible.array as Float32Array)[i] = Math.max(0, this.age[i]) * (this.water[i] ? -1 : .4);
      const j = i * 3, p = this.positions, v = this.velocities, w = this.wind;
      wake.sample(p[j], p[j + 1], p[j + 2], w);
      v[j] += (w.x + .45 - v[j]) * scale;
      v[j + 1] += (w.y - v[j + 1] - .32) * scale;
      if (this.water[i]) v[j + 1] -= 7 * dt;
      v[j + 2] += (w.z - v[j + 2]) * scale;
      p[j] += v[j] * dt;
      p[j + 1] += v[j + 1] * dt;
      p[j + 2] += v[j + 2] * dt;
      if (p[j + 1] < floor(p[j], p[j + 2])) {
        this.age[i] = 0;
        (this.visible.array as Float32Array)[i] = 0;
      }
    }
    this.attribute.needsUpdate = this.visible.needsUpdate = true;
  }
}

export function createFlightWorld(scope: ResourceScope, scene: Scene, small: boolean, seed: number) {
  const interaction = scope.own(new InteractionTexture(small ? 128 : 256, small ? 45 : 65));
  const clouds = scope.own(new CloudAtlas(small ? 192 : 384, small ? 96 : 192));
  const skyDome = sky(scope, scene, clouds);
  const terrain = scope.own(new TerrainSurface(new TerrainLod(field, 8, small ? 1.12 : 1.7)));
  const stock = new SurfaceStock(48, extent / 48, ...origin);
  const stockMap = scope.own(new DataTexture(stock.remaining, stock.size, stock.size, RedFormat));
  const plants = grass(scope, interaction, stock, stockMap, seed);
  const flow = water(scope, interaction);
  scene.add(terrain.group, plants, flow);
  return { interaction, clouds, skyDome, terrain, plants, flow, stock, stockMap, packedBytes: town(scope, scene) };
}

export function createGlider(scope: ResourceScope, sharp: Scene) {
  const glider = new Group();
  const geometry = scope.own(new BufferGeometry());
  // Swept wings, a tapered body and a raised tail keep the orientation visible.
  const vertices = new Float32Array([
    0,.16,-1.35, 0,-.14,-1.12, -.33,.03,.34, .33,.03,.34, 0,.18,1.03,
    -1.68,.17,.58, 1.68,.17,.58, -.48,.16,1.12, .48,.16,1.12, 0,.42,.82,
  ]);
  geometry.setAttribute("position", new BufferAttribute(vertices, 3));
  geometry.setIndex([0,1,2,0,3,1,0,2,5,0,6,3,2,4,5,3,6,4,2,1,4,1,3,4,4,9,7,4,8,9,4,7,8]);
  geometry.computeVertexNormals();
  glider.add(new Mesh(geometry, scope.own(new MeshLambertMaterial({ color: new Color("#e6b579"), side: DoubleSide }))));
  const gem = new Mesh(scope.own(new SphereGeometry(.19, 12, 6)),
    scope.own(new MeshLambertMaterial({ color: new Color("#e1a384"), emissive: new Color("#d87238"), emissiveIntensity: .55 })));
  gem.position.set(0, .21, -.11);
  glider.add(gem);
  sharp.add(glider);
  return glider;
}

// Camera sweep against world AABBs. It shares the solid layout with the fixed sim.
type Point = { x: number; y: number; z: number };
export function cameraFit(focus: Readonly<Point>, camera: Point) {
  let lift = 0;
  for (let i = 2; i <= 12; i++) {
    const t = i / 12, x = focus.x + (camera.x - focus.x) * t, z = focus.z + (camera.z - focus.z) * t;
    const y = focus.y + (camera.y - focus.y) * t;
    lift = Math.max(lift, (floor(x, z) + .5 - y) / t);
  }
  camera.y += Math.min(3.5, lift);
  const safe = cameraBoxFraction(focus, camera, boxes);
  for (let i = 2; i <= 12; i++) {
    const t = i / 12;
    if (t >= safe) break;
    const x = focus.x + (camera.x - focus.x) * t, z = focus.z + (camera.z - focus.z) * t;
    if (focus.y + (camera.y - focus.y) * t < floor(x, z) + .35) return (i - 1) / 12;
  }
  return safe;
}
