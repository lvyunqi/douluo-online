import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Mesh,
  ShaderMaterial,
} from "three";
import type { EnvironmentUniforms } from "./environment";

export type MountainRange = {
  seed: number;
  nearHeight: number;
  farHeight: number;
  ruggedness: number;
  forest: string;
  stone: string;
};

const sectors = 128,
  rows = 18,
  reach = 364;
const smooth = (t: number) => t * t * (3 - 2 * t);

function hash(x: number, z: number, seed: number) {
  const n = Math.imul(x, 374761393) ^ Math.imul(z, 668265263) ^ seed;
  return ((Math.imul(n ^ (n >>> 13), 1274126177) ^ (n >>> 16)) >>> 0) / 2 ** 32;
}

// Integer periods keep the entire ring continuous at the closing meridian.
function noise(turn: number, row: number, period: number, seed: number) {
  const x = turn * period,
    j = Math.floor(x),
    a = j % period,
    b = (a + 1) % period,
    z = Math.floor(row),
    u = smooth(x - j),
    v = smooth(row - z);
  const lo = hash(a, z, seed),
    hi = hash(a, z + 1, seed),
    front = lo + (hash(b, z, seed) - lo) * u,
    back = hi + (hash(b, z + 1, seed) - hi) * u;
  return front + (back - front) * v;
}

// A crest has a wide foot on the valley side and a sharper reverse slope.
function crest(radius: number, peak: number, foot: number, back: number) {
  const delta = radius - peak;
  return Math.max(0, 1 - Math.abs(delta / (delta < 0 ? foot : back))) ** 1.35;
}

export function mountainGeometry(
  mapWidth: number,
  mapDepth: number,
  { seed, nearHeight, farHeight, ruggedness }: MountainRange,
) {
  const positions = new Float32Array(sectors * (rows + 1) * 3);
  const pigment = new Int8Array(sectors * (rows + 1));
  const indices = new Uint16Array(sectors * rows * 6);
  const halfX = mapWidth * 0.5,
    halfZ = mapDepth * 0.5;
  for (let i = 0; i < sectors; i++) {
    const turn = i / sectors,
      angle = turn * Math.PI * 2,
      x = Math.cos(angle),
      z = Math.sin(angle),
      round = 1 / Math.sqrt(Math.sqrt(x ** 4 + z ** 4));
    const foothill = noise(turn, 0, 7, seed),
      massif = noise(turn, 1, 9, seed),
      fold = 1 - Math.abs(2 * noise(turn, 2, 26, seed) - 1);
    const near = 126 + 45 * foothill,
      far = 246 + 48 * massif,
      folds = 0.22 * fold * ruggedness,
      nearPeak = nearHeight * (0.16 + 0.82 * foothill ** 1.4 + folds),
      farPeak = farHeight * (0.22 + 0.79 * massif ** 1.35 + folds);
    for (let j = 0; j <= rows; j++) {
      const radius = (j * reach) / rows;
      const nearRidge = crest(radius, near, near - 21, 104),
        farRidge = crest(radius, far, 141, reach - far);
      const skirt = smooth(Math.min(1, radius / 84));
      const erosion = noise(turn, radius / 44, 34, seed + 1) - 0.5;
      const height =
        Math.max(nearRidge * nearPeak, farRidge * farPeak) *
        (1 + erosion * 0.4 * ruggedness) * skirt;
      const k = j * sectors + i;
      positions[k * 3] = halfX + x * ((halfX + 119) * round + radius);
      positions[k * 3 + 1] = height - 2.2;
      positions[k * 3 + 2] = halfZ + z * ((halfZ + 90) * round + radius);
      pigment[k] = Math.round(127 * (erosion + fold * 0.35 - 0.17));
    }
  }
  let at = 0;
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < sectors; i++) {
      const row = j * sectors,
        a = row + i,
        b = a + sectors,
        next = row + ((i + 1) % sectors);
      indices[at++] = a;
      indices[at++] = next;
      indices[at++] = b;
      indices[at++] = b;
      indices[at++] = next;
      indices[at++] = next + sectors;
    }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("pigment", new BufferAttribute(pigment, 1, true));
  geometry.setIndex(new BufferAttribute(indices, 1));
  geometry.computeVertexNormals();
  const source = geometry.getAttribute("normal").array;
  const normals = new Int8Array(source.length);
  for (let i = 0; i < source.length; i++)
    normals[i] = Math.round(source[i] * 127);
  geometry.setAttribute("normal", new BufferAttribute(normals, 3, true));
  geometry.computeBoundingSphere();
  return geometry;
}

export function mountainMesh(
  width: number,
  depth: number,
  range: MountainRange,
  light: EnvironmentUniforms,
) {
  const { uFogColor, uDaylight, uKeyDirection, uDirectVisibility, uKeyColor } =
    light;
  return new Mesh(
    mountainGeometry(width, depth, range),
    new ShaderMaterial({
      uniforms: {
        uFogColor,
        uDaylight,
        uKeyDirection,
        uDirectVisibility,
        uKeyColor,
        forest: { value: new Color(range.forest) },
        stone: { value: new Color(range.stone) },
      },
      vertexShader: `
        attribute float pigment;
        uniform vec3 uKeyDirection;
        varying vec3 terrain;
        varying float direct,altitude,depth;
        void main(){
          vec4 world=modelMatrix*vec4(position,1.);
          vec4 view=viewMatrix*world;
          vec3 n=normalize(normalMatrix*normal);
          direct=max(0.,dot(n,mat3(viewMatrix)*uKeyDirection));
          altitude=world.y;
          depth=-view.z;
          terrain=vec3(pigment,normal.y,position.y);
          gl_Position=projectionMatrix*view;
        }`,
      fragmentShader: `
        uniform vec3 forest,stone,uFogColor,uKeyColor;
        uniform float uDaylight,uDirectVisibility;
        varying vec3 terrain;
        varying float direct,altitude,depth;
        void main(){
          float rock=smoothstep(.15,.78,1.-terrain.y+terrain.z*.0025+terrain.x*.46);
          float terraces=smoothstep(-.38,.38,sin(terrain.z*.17+terrain.x*6.));
          vec3 base=mix(forest,stone,rock)*(.89+.12*terraces+.13*terrain.x);
          float sun=smoothstep(.13,.83,direct)*uDirectVisibility;
          vec3 color=base*(mix(vec3(.24,.38,.65),vec3(.66,.74,.83),uDaylight)+sun*uKeyColor*.64);
          float far=smoothstep(160.,990.,depth);
          float foot=1.-smoothstep(0.,81.,altitude);
          vec3 mist=uFogColor*mix(vec3(.18,.23,.32),vec3(.84,.89,.94),uDaylight);
          color=mix(color,mist,clamp(.10+far*.59+foot*.31,0.,.93));
          gl_FragColor=vec4(color,1.);
          #include <colorspace_fragment>
        }`,
    }),
  );
}
