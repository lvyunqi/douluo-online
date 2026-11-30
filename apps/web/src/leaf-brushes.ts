import {
  BufferGeometry,
  Float32BufferAttribute,
  DataTexture,
  RedFormat,
  LinearMipMapLinearFilter,
  NearestFilter,
  RepeatWrapping,
  InstancedMesh,
  Object3D,
  ShaderMaterial,
  Color,
  DoubleSide,
  Vector3,
  Uint8BufferAttribute,
  Matrix4,
  Sphere,
  type Frustum,
} from "three";
import { random } from "./painted-mesh";
import { gaussianWeight } from "@game-engine/render-gaussian";
import { treeSpecies, type TreeId, type TreeSpecies } from "./botany";
import { crownWind, type PlantWind } from "./plant-wind";
import type { EnvironmentUniforms } from "./environment";
import { casterLayer, forestShadowGLSL } from "./environment-shadows";
import type { TreeCamera } from "./tree-camera";

export const treeClip = `uniform float uTreeClearanceSq;
void clipNearLens(vec3 fromEye){if(dot(fromEye,fromEye)<uTreeClearanceSq)discard;}`;
type Form = TreeSpecies["form"];
export interface Crown {
  x: number;
  y: number;
  z: number;
  width: number;
  halfHeight: number;
  yaw: number;
  id: TreeId;
}

type CrownBatch = {
  records: CrownRecord[];
  near: InstancedMesh;
  far: InstancedMesh;
  caster: InstancedMesh;
  material: ShaderMaterial;
  nearIds: number[];
  farIds: number[];
  casterIds: number[];
  nearCount: number;
  farCount: number;
  uploadNear: boolean;
  uploadFar: boolean;
};

type CrownRecord = {
  matrix: Matrix4;
  bounds: Sphere;
  casterBounds: Sphere;
  near: boolean;
  batch: CrownBatch;
  index: number;
};

type CrownBucket = { bounds: Sphere; records: CrownRecord[] };

// Splat ellipsoids into a small local lattice. Surface nets take one vertex per
// crossed cell at the mean of its edge intersections. Adjacent clumps share a
// single opaque boundary even when seen from underneath or from another azimuth.
function crownSurface(form: Form, detailed: boolean) {
  const n = detailed ? 19 : 14,
    slice = n * n,
    spacing = 2.8 / (n - 1),
    field = new Float32Array(n * slice);
  const rng = random(form === "round" ? 731 : form === "tier" ? 492 : 829);
  const add = (
    x: number,
    y: number,
    z: number,
    rx: number,
    ry: number,
    rz: number,
    weight: number,
  ) => {
    const start = (p: number, r: number) =>
      Math.max(1, Math.floor((p - 2.8 * r + 1.4) / spacing));
    const end = (p: number, r: number) =>
      Math.min(n - 2, Math.ceil((p + 2.8 * r + 1.4) / spacing));
    const xmax = end(x, rx),
      ymax = end(y, ry),
      zmax = end(z, rz);
    for (let k = start(z, rz); k <= zmax; k++)
      for (let j = start(y, ry); j <= ymax; j++)
        for (let i = start(x, rx); i <= xmax; i++)
          field[i + n * j + slice * k] +=
            weight *
            gaussianWeight(
              (i * spacing - 1.4 - x) / rx,
              (j * spacing - 1.4 - y) / ry,
              (k * spacing - 1.4 - z) / rz,
            );
  };
  if (form === "round") {
    add(0, 0, 0, 0.36, 0.43, 0.36, 1.2);
    for (let k = 0; k < 14; k++) {
      const y = 1 - (2 * (k + 0.5)) / 14,
        reach = Math.sqrt(1 - y * y) * (0.65 + 0.2 * rng()),
        a = k * 2.4;
      const x = reach * Math.cos(a),
        z = reach * Math.sin(a),
        v = 0.2 + 0.085 * rng();
      add(x, y * 0.74, z, v, 0.19 + 0.13 * rng(), v, 1.08);
      for (let j = 0; j < 5; j++) {
        const b = a + (rng() - 0.5) * 2.6;
        add(
          x + 0.26 * Math.cos(b),
          y * 0.75 + (rng() - 0.5) * 0.43,
          z + 0.26 * Math.sin(b),
          0.115,
          0.078,
          0.115,
          0.9,
        );
      }
    }
  } else {
    const tiers = form === "spire" ? 5 : 4;
    for (let k = 0; k < tiers; k++) {
      const u = k / (tiers - 1),
        y = -0.74 + 1.64 * u,
        radius = 1 - 0.86 * u;
      add(0, y + 0.14, 0, radius * 0.35, 0.22, radius * 0.35, 1.42);
      for (let j = 0; j < 9; j++) {
        const a = (j * 2 * Math.PI) / 9 + k * 1.71,
          reach = radius * (0.65 + 0.18 * rng());
        add(
          reach * Math.cos(a),
          y - 0.05 + 0.09 * rng(),
          reach * Math.sin(a),
          radius * 0.26,
          0.084 + 0.045 * radius,
          radius * 0.26,
          1.12,
        );
        add(
          (reach + radius * 0.18) * Math.cos(a),
          y - 0.17,
          (reach + radius * 0.18) * Math.sin(a),
          radius * 0.15,
          0.09,
          radius * 0.15,
          0.9,
        );
      }
    }
  }
  const threshold = 0.55,
    stride = [1, n, slice],
    corner = [0, 1, n, n + 1, slice, slice + 1, slice + n, slice + n + 1];
  const cell = new Int32Array(field.length).fill(-1),
    pos: number[] = [],
    index: number[] = [];
  for (let z = 0; z < n - 1; z++)
    for (let y = 0; y < n - 1; y++)
      for (let x = 0; x < n - 1; x++) {
        const at = x + n * y + slice * z;
        let mask = 0;
        for (let k = 0; k < 8; k++)
          if (field[at + corner[k]] >= threshold) mask |= 1 << k;
        if (mask === 0 || mask === 255) continue;
        let px = 0,
          py = 0,
          pz = 0,
          count = 0;
        for (let k = 0; k < 8; k++)
          for (let axis = 0; axis < 3; axis++) {
            const bit = 1 << axis,
              next = k | bit;
            if (k & bit || ((mask >> k) & 1) === ((mask >> next) & 1)) continue;
            const f = field[at + corner[k]],
              t = (threshold - f) / (field[at + corner[next]] - f);
            px += (k & 1) + (axis === 0 ? t : 0);
            py += ((k >> 1) & 1) + (axis === 1 ? t : 0);
            pz += ((k >> 2) & 1) + (axis === 2 ? t : 0);
            count++;
          }
        const v = (cell[at] = pos.length / 3);
        pos.push(
          (x + px / count) * spacing - 1.4,
          (y + py / count) * spacing - 1.4,
          (z + pz / count) * spacing - 1.4,
        );
        for (let axis = 0; axis < 3; axis++) {
          if ((mask & 1) === ((mask >> (1 << axis)) & 1)) continue;
          const a = stride[(axis + 1) % 3],
            b = stride[(axis + 2) % 3],
            p = cell[at - a],
            q = cell[at - a - b],
            r = cell[at - b];
          if (p < 0 || q < 0 || r < 0) continue;
          if (mask & 1) index.push(v, p, q, v, q, r);
          else index.push(v, r, q, v, q, p);
        }
      }
  let minY = Infinity,
    maxY = -Infinity,
    reach = 0;
  for (let i = 0; i < pos.length; i += 3) {
    reach = Math.max(reach, Math.hypot(pos[i], pos[i + 2]));
    minY = Math.min(minY, pos[i + 1]);
    maxY = Math.max(maxY, pos[i + 1]);
  }
  const bands = [0, 0, 0, 0];
  for (let i = 0; i < pos.length; i += 3) {
    pos[i] /= reach;
    pos[i + 2] /= reach;
    const t = (pos[i + 1] - minY) / (maxY - minY);
    pos[i + 1] = 2 * t - 1;
    const b = Math.min(3, Math.floor(4 * t));
    bands[b] = Math.max(bands[b], Math.hypot(pos[i], pos[i + 2]));
  }
  const geo = new BufferGeometry();
  geo.setAttribute("position", new Float32BufferAttribute(pos, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  const normals = Array.from(geo.getAttribute("normal").array),
    bend: number[] = new Array((pos.length / 3) * 2).fill(0);
  // Emit small fans from outward-facing points on the solid density surface.
  // Shafts sit just inside it; individual pointed ends leave sky gaps when
  // viewed edge-on. These triangles share the crown's opaque instanced draw.
  const count = pos.length / 3,
    base = new Vector3(),
    nrm = new Vector3(),
    axis = new Vector3(),
    across = new Vector3();
  const dir = new Vector3(),
    side = new Vector3(),
    root = new Vector3(),
    point = new Vector3();
  const addVertex = (
    u: number,
    v: number,
    bendWeight: number,
    phase: number,
  ) => {
    point.copy(root).addScaledVector(dir, u).addScaledVector(side, v);
    pos.push(point.x, point.y, point.z);
    normals.push(nrm.x, nrm.y, nrm.z);
    bend.push(Math.round(255 * bendWeight), Math.round(255 * phase));
    return pos.length / 3 - 1;
  };
  const broad = form === "round",
    shoots = detailed ? (broad ? 236 : 210) : broad ? 43 : 50;
  for (let k = 0; k < shoots; k++) {
    const i = Math.floor(rng() * count) * 3;
    base.fromArray(pos, i);
    nrm.fromArray(normals, i);
    if (base.dot(nrm) < 0.18 || base.y > 0.95) continue;
    axis.set(base.x, -0.32 - rng() * 0.56, base.z).normalize();
    across.set(axis.z, 0, -axis.x).normalize();
    const phase = rng(),
      fan = detailed ? (broad ? 4 : 5) : 3;
    const length = (broad ? 0.082 : 0.116) + rng() * 0.096;
    for (let j = 0; j < fan; j++) {
      const spread = (j / (fan - 1) - 0.5) * (1.4 + rng() * 0.62);
      dir
        .copy(axis)
        .addScaledVector(across, spread)
        .addScaledVector(nrm, 0.28)
        .normalize();
      side.copy(nrm).cross(dir).normalize();
      if (side.lengthSq() < 0.1) side.copy(across);
      root
        .copy(base)
        .addScaledVector(nrm, -0.032)
        .addScaledVector(across, 0.029 * spread);
      const end = length * (0.7 + 0.48 * rng()),
        wide = end * (broad ? 0.3 : 0.16);
      const a = addVertex(0, 0, 0, phase),
        b = addVertex(end * 0.42, -wide, 0.45, phase),
        c = addVertex(end, wide * 0.38, 1, phase),
        d = addVertex(end * 0.56, wide * 0.83, 0.45, phase);
      index.push(a, b, c, a, c, d);
    }
  }
  geo.setAttribute("position", new Float32BufferAttribute(pos, 3));
  geo.setAttribute("normal", new Float32BufferAttribute(normals, 3));
  geo.setAttribute("leafBend", new Uint8BufferAttribute(bend, 2, true));
  geo.setIndex(index);
  geo.computeBoundingSphere();
  return { geo, bands };
}

// Periodic height pigment. Each stroke has one stepped pixel outline. Sampling
// mip levels in the distance keeps the large dark and light masses readable.
function leafPigment() {
  const n = 64,
    pixels = new Uint8Array(n * n).fill(100),
    r = random(8293);
  for (let i = 0; i < 185; i++) {
    const x = Math.floor(r() * n),
      y = Math.floor(r() * n),
      w = 2 + Math.floor(r() * 5),
      h = 1 + Math.floor(r() * 3);
    const tone = Math.floor(32 + r() * 212);
    for (let dy = 0; dy < h; dy++)
      for (let dx = 0; dx < w; dx++) {
        const xx = (x + dx + dy) % n,
          yy = (y + dy + (dx > w * 0.6 ? 1 : 0)) % n;
        pixels[yy * n + xx] = tone;
      }
  }
  const tex = new DataTexture(pixels, n, n, RedFormat);
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.magFilter = NearestFilter;
  tex.minFilter = LinearMipMapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}
export class CrownLibrary {
  private readonly forms = new Map<string, ReturnType<typeof crownSurface>>();
  private readonly batches: CrownBatch[] = [];
  private readonly buckets: CrownBucket[] = [];
  private template(form: Form, detailed: boolean) {
    const key = form + Number(detailed);
    let shape = this.forms.get(key);
    if (!shape) this.forms.set(key, (shape = crownSurface(form, detailed)));
    return shape;
  }
  private readonly pigment = leafPigment();
  dispose() {
    this.clear();
    for (const { geo } of this.forms.values()) geo.dispose();
    this.forms.clear();
    this.pigment.dispose();
  }
  clear() {
    for (const { near, far, caster, material } of this.batches) {
      for (const mesh of [near, far, caster]) {
        mesh.removeFromParent();
        mesh.dispose();
      }
      material.dispose();
    }
    this.batches.length = 0;
    this.buckets.length = 0;
  }
  build(
    crowns: Crown[],
    camera: TreeCamera,
    wind: PlantWind,
    env: EnvironmentUniforms,
  ) {
    this.clear();
    const groups = new Map<TreeId, Crown[]>();
    for (const c of crowns) {
      let group = groups.get(c.id);
      if (!group) groups.set(c.id, (group = []));
      group.push(c);
    }
    const result: InstancedMesh[] = [];
    for (const [id, group] of groups) {
      const s = treeSpecies[id],
        shape = this.template(s.form, true),
        simple = this.template(s.form, false);
      const material = new ShaderMaterial({
        side: DoubleSide,
        uniforms: {
          ...env,
          breeze: wind.uniform,
          pigment: { value: this.pigment },
          palette: { value: s.leaf.map((hex) => new Color(hex)) },
        },
        vertexShader:
          crownWind +
          `
        varying vec3 wp,norm,local;varying float tipInk;
        void main(){
          local=position;wp=crownPosition(position);tipInk=leafBend.x*(.4+.6*leafBend.y);
          mat3 m=mat3(instanceMatrix);
          norm=normalize(m*(normal/vec3(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2]))));
          gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
        }`,
        fragmentShader:
          treeClip +
          forestShadowGLSL +
          `
        varying vec3 wp,norm,local;varying float tipInk;
        uniform float uDirectVisibility;uniform vec3 palette[5],uKeyDirection,uFogColor,uAmbientColor,uKeyColor;
        uniform float uLeafPigment;uniform sampler2D pigment;
        void main(){
          clipNearLens(wp-cameraPosition);
          float brush=texture2D(pigment,(local.xz+local.y*vec2(.44,.78))*1.16).r-.4;
          vec3 n=normalize(norm);
          float face=dot(n,uKeyDirection)*uDirectVisibility;
          float shade=forestShade(wp,1.45);
          float value=face*.55+local.y*.26+(brush*.44+tipInk*.21)*uLeafPigment-shade*.21;
          float aa=clamp(fwidth(value),.085,.15);
          vec3 deep=mix(palette[0]*vec3(.54,.69,.83),palette[0]*vec3(1.06,1.1,1.08),
            smoothstep(-.72-aa,-.72+aa,value));
          vec3 base=mix(deep,palette[1],smoothstep(-.30-aa,-.30+aa,value));
          base=mix(base,palette[2],smoothstep(.10-aa,.10+aa,value));
          base=mix(base,palette[3],smoothstep(.40-aa,.40+aa,value));
          base=mix(base,palette[4],.56*smoothstep(.68-aa,.68+aa,value));
          vec3 col=base*(uAmbientColor+uKeyColor*(.46+.44*max(face,0.)))*shadeTint(.48*shade);
          col=mix(col,uFogColor,.55*smoothstep(230.,740.,1./gl_FragCoord.w));
          gl_FragColor=vec4(col,1.);
          #include <colorspace_fragment>
        }`,
      });
      const near = new InstancedMesh(shape.geo, material, group.length);
      const far = new InstancedMesh(simple.geo, material, group.length);
      const caster = new InstancedMesh(simple.geo, material, group.length);
      near.count = far.count = caster.count = 0;
      near.frustumCulled = far.frustumCulled = caster.frustumCulled = false;
      caster.layers.set(casterLayer);
      const sphere = simple.geo.boundingSphere!;
      // Leave room for the shader's per-tree warp and maximum foliage sway.
      const casterRadius = 1.2 * (sphere.radius + sphere.center.length()) + 0.22;
      const batch: CrownBatch = {
        records: [],
        near,
        far,
        caster,
        material,
        nearIds: [],
        farIds: [],
        casterIds: [],
        nearCount: 0,
        farCount: 0,
        uploadNear: false,
        uploadFar: false,
      };
      const object = new Object3D();
      const records = group.map((c, i) => {
        object.position.set(c.x, c.y, c.z);
        object.rotation.y = c.yaw;
        object.scale.set(c.width, c.halfHeight, c.width);
        object.updateMatrix();
        shape.bands.forEach((radius, k) =>
          camera.add(
            c.x,
            c.y + (k * 0.5 - 0.75) * c.halfHeight,
            c.z,
            (radius + 0.15) * c.width * 1.13,
            c.halfHeight * 0.46,
          ),
        );
        const center = object.position.clone();
        const scale = Math.max(c.width, c.halfHeight);
        return {
          matrix: object.matrix.clone(),
          bounds: new Sphere(center, scale * 1.53),
          casterBounds: new Sphere(center, scale * casterRadius),
          near: false,
          batch,
          index: i,
        };
      });
      batch.records = records;
      result.push(near, far, caster);
      this.batches.push(batch);
    }

    // Index tree crowns once by their world-space centers. A conservative
    // bucket sphere rejects groups of trees before individual frustum tests.
    const cells = new Map<string, CrownRecord[]>();
    for (const batch of this.batches)
      for (const record of batch.records) {
        const x = Math.floor(record.bounds.center.x / 112);
        const z = Math.floor(record.bounds.center.z / 112);
        const key = `${x},${z}`;
        let records = cells.get(key);
        if (!records) cells.set(key, (records = []));
        records.push(record);
      }
    for (const records of cells.values()) {
      const min = new Vector3(Infinity, Infinity, Infinity);
      const max = new Vector3(-Infinity, -Infinity, -Infinity);
      for (const record of records) {
        const { center, radius } = record.bounds;
        min.x = Math.min(min.x, center.x - radius);
        min.y = Math.min(min.y, center.y - radius);
        min.z = Math.min(min.z, center.z - radius);
        max.x = Math.max(max.x, center.x + radius);
        max.y = Math.max(max.y, center.y + radius);
        max.z = Math.max(max.z, center.z + radius);
      }
      const center = min.add(max).multiplyScalar(0.5);
      let radius = 0;
      for (const record of records)
        radius = Math.max(
          radius,
          center.distanceTo(record.bounds.center) + record.bounds.radius,
        );
      this.buckets.push({ bounds: new Sphere(center, radius), records });
    }
    return result;
  }
  readonly cullCasters = (frustum: Frustum) => {
    for (const { records, caster, casterIds } of this.batches) {
      let count = 0;
      let dirty = false;
      for (const record of records) {
        if (!frustum.intersectsSphere(record.casterBounds)) continue;
        if (casterIds[count] !== record.index) {
          casterIds[count] = record.index;
          caster.setMatrixAt(count, record.matrix);
          dirty = true;
        }
        count++;
      }
      caster.count = count;
      caster.visible = count > 0;
      if (dirty) caster.instanceMatrix.needsUpdate = true;
    }
  };
  cull(frustum: Frustum, eye: Vector3) {
    for (const batch of this.batches) {
      batch.nearCount = batch.farCount = 0;
      batch.uploadNear = batch.uploadFar = false;
    }
    for (const bucket of this.buckets) {
      if (!frustum.intersectsSphere(bucket.bounds)) continue;
      for (const r of bucket.records) {
        if (!frustum.intersectsSphere(r.bounds)) continue;
        const b = r.batch;
        const limit = r.bounds.radius * (r.near ? 7.4 : 6.5);
        r.near = r.bounds.center.distanceToSquared(eye) < limit * limit;
        if (r.near) {
          const i = b.nearCount++;
          if (b.nearIds[i] !== r.index) {
            b.nearIds[i] = r.index;
            b.near.setMatrixAt(i, r.matrix);
            b.uploadNear = true;
          }
        } else {
          const i = b.farCount++;
          if (b.farIds[i] !== r.index) {
            b.farIds[i] = r.index;
            b.far.setMatrixAt(i, r.matrix);
            b.uploadFar = true;
          }
        }
      }
    }
    for (const batch of this.batches) {
      batch.near.count = batch.nearCount;
      batch.far.count = batch.farCount;
      batch.near.visible = batch.nearCount > 0;
      batch.far.visible = batch.farCount > 0;
      if (batch.uploadNear) batch.near.instanceMatrix.needsUpdate = true;
      if (batch.uploadFar) batch.far.instanceMatrix.needsUpdate = true;
    }
  }
}
