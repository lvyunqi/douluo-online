import {
  CanvasTexture,
  ClampToEdgeWrapping,
  DoubleSide,
  Float32BufferAttribute,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  NearestFilter,
  NearestMipmapLinearFilter,
  NoBlending,
  ShaderMaterial,
  Sphere,
  Vector3,
} from "three";
import type { EnvironmentUniforms } from "./environment";
import { forestShadowGLSL } from "./environment-shadows";
import { random } from "./painted-mesh";
import { windShader, type PlantWind } from "./plant-wind";
import { field } from "./state";
import { stream, trail } from "./stream";

const floorPalette = [
  ["#517d53", "#628c51", "#749d54", "#8cac58", "#a1b867"],
  ["#466e58", "#537c55", "#628b52", "#759b58", "#8ba663"],
];
const tileSize = 72;
const stampSize = 32;
const stampCount = 4;

// Render low plants after opaque geometry. Their fine contours do not need
// their own depth or ink, but walls, trees and actors can still occlude them.
export const groundPlantMaterial = {
  transparent: true,
  forceSinglePass: true,
  depthWrite: false,
  blending: NoBlending,
};

function pigmentCorner(x: number, z: number, map: number) {
  let hash = Math.imul(x + 31 * map, 0x1f123bb5) ^ Math.imul(z, 0x5f356495);
  hash = Math.imul(hash ^ (hash >>> 15), 0x2c1b3c6d);
  return ((hash ^ (hash >>> 15)) >>> 0) / 0x100000000;
}

function pigmentNoise(x: number, z: number, map: number) {
  const ix = Math.floor(x),
    iz = Math.floor(z);
  const dx = x - ix,
    dz = z - iz;
  const u = dx * dx * (3 - 2 * dx),
    v = dz * dz * (3 - 2 * dz);
  const a = pigmentCorner(ix, iz, map),
    b = pigmentCorner(ix, iz + 1, map);
  const lo = a + u * (pigmentCorner(ix + 1, iz, map) - a);
  const hi = b + u * (pigmentCorner(ix + 1, iz + 1, map) - b);
  return lo + (hi - lo) * v;
}

function pigmentField(x: number, z: number, map: number) {
  const warp = pigmentNoise(z * 0.023, x * 0.019, map + 7) - 0.5;
  return (
    0.69 * pigmentNoise(x * 0.016 + warp * 0.83, z * 0.021 + warp * 0.46, map) +
    0.31 * pigmentNoise(x * 0.057 - z * 0.012, z * 0.049 + x * 0.017, map + 3)
  );
}

export function paintGrassFloor(g: CanvasRenderingContext2D, map: number) {
  const palette = floorPalette[map];
  const bands = palette.map((hex) => Number.parseInt(hex.slice(1), 16));
  const ground = document.createElement("canvas");
  ground.width = 224;
  ground.height = 144;
  const brush = ground.getContext("2d")!;
  const pixels = brush.createImageData(ground.width, ground.height);
  // The coarse field carries the painted values into the distance.
  for (let z = 0; z < ground.height; z++)
    for (let x = 0; x < ground.width; x++) {
      const pigment = pigmentField(x * 4 - 128, z * 4 - 96, map);
      const value = Math.max(0, Math.min(3.999, 5.3 * pigment - 0.66));
      const index = Math.floor(value);
      const a = bands[index],
        b = bands[index + 1];
      const mix = value - index;
      const i = (z * ground.width + x) * 4;
      for (let channel = 0; channel < 3; channel++) {
        const shift = (2 - channel) * 8;
        const low = (a >> shift) & 255,
          high = (b >> shift) & 255;
        pixels.data[i + channel] = low + (high - low) * mix;
      }
      pixels.data[i + 3] = 255;
    }
  brush.putImageData(pixels, 0, 0);
  g.drawImage(ground, -128, -96, 896, 576);

  const r = random(842 + map);
  // Tapered marks share a prevailing lean. Nearby dabs use related hues so
  // the brush clusters read as cohesive patches instead of individual dots.
  for (let patch = 0; patch < 4400; patch++) {
    const x = Math.round(r() * 896) - 128;
    const z = Math.round(r() * 576) - 96;
    const light = pigmentField(x, z, map);
    g.fillStyle = light > 0.55 ? "#c4cf7463" : "#396b535c";
    const lean = 0.11 + r() * 0.47;
    for (let dab = 0; dab < 3; dab++) {
      const px = Math.round(x + r() * 11);
      const pz = Math.round(z + (r() - 0.5) * 7);
      const height = 2 + 5 * r();
      g.beginPath();
      g.moveTo(px - 1.8, pz + 0.8);
      g.lineTo(px + 0.3 + height * lean, pz - height);
      g.lineTo(px + 2.1, pz - height * 0.37);
      g.lineTo(px + 1.4, pz + 1.2);
      g.fill();
    }
  }
}

function grassStamps() {
  const canvas = document.createElement("canvas");
  canvas.width = stampSize * stampCount;
  canvas.height = stampSize;
  const context = canvas.getContext("2d")!;
  const r = random(2951);
  for (let stamp = 0; stamp < stampCount; stamp++) {
    const x = stamp * stampSize;
    for (let blade = 0; blade < 8; blade++) {
      const root = x + 8 + blade * 2.05 + r() - 0.5;
      const height = blade % 3 === 0 ? 20 + 9 * r() : 8 + 16 * r();
      const tip = root + (root - x - 16) * (0.48 + 0.49 * r()) + 1.8 * r();
      const width = 0.69 + 0.83 * r();
      const bottom = 31.5 - r() * 1.2;
      context.fillStyle = ["#656565", "#919191", "#c2c2c2"][blade % 3];
      context.beginPath();
      context.moveTo(root - width * 0.5, bottom);
      context.quadraticCurveTo(root - width * 2.7, bottom - height * 0.46, tip, bottom - height);
      context.quadraticCurveTo(root + width * 0.78, bottom - height * 0.5, root + width, bottom);
      context.fill();
    }
  }
  const texture = new CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = ClampToEdgeWrapping;
  texture.magFilter = NearestFilter;
  texture.minFilter = NearestMipmapLinearFilter;
  return texture;
}

function tuftCard() {
  const positions: number[] = [],
    uv: number[] = [];
  for (const height of [0, 0.52, 1])
    for (const side of [-0.5, 0.5]) {
      positions.push(side, height, 0);
      uv.push(side + 0.5, height);
    }
  return {
    positions: new Float32BufferAttribute(positions, 3),
    uv: new Float32BufferAttribute(uv, 2),
    indices: [0, 1, 3, 0, 3, 2, 2, 3, 5, 2, 5, 4],
  };
}

export class MeadowGrass {
  readonly gain = { value: 1 };
  readonly material: ShaderMaterial;
  private readonly template = tuftCard();
  private tiles: Mesh<InstancedBufferGeometry, ShaderMaterial>[] = [];

  constructor(wind: PlantWind, environment: EnvironmentUniforms) {
    this.material = new ShaderMaterial({
      side: DoubleSide,
      ...groundPlantMaterial,
      uniforms: {
        ...environment,
        brushStamps: { value: grassStamps() },
        breeze: wind.uniform,
        meadowGain: this.gain,
      },
      vertexShader:
        windShader +
        forestShadowGLSL +
        `
        attribute vec4 tuft;
        attribute float pigment;
        varying vec2 brushUv;
        varying vec3 grassLight;
        varying float grassFade;
        uniform float meadowGain;
        uniform vec3 uAmbientColor,uKeyColor;
        void main(){
          vec3 root=vec3(tuft.x,0.,tuft.y);
          float seed=fract(tuft.w);
          vec2 axis=normalize(vec2(abs(fract(seed+.25)-.5)*4.-1.,1.-abs(seed-.5)*4.));
          vec2 across=vec2(-axis.y,axis.x);
          vec2 offset=axis*position.x+across*((.17+.14*seed)*position.y);
          float height=tuft.z*(.8+.2*min(2.,meadowGain));
          float bend=position.y*position.y*(.08+(.20+.12*seed)*windAt(root.xz));
          vec3 world=root+vec3(offset.x*height,position.y*height,offset.y*height);
          world.xz+=vec2(1.,.45)*(bend*height);
          brushUv=vec2((floor(tuft.w)+(1.+uv.x*${stampSize - 2}.)/${stampSize}.)/${stampCount}.,uv.y);
          vec4 view=viewMatrix*vec4(world,1.);
          grassFade=smoothstep(6.,17.,-view.z)*(1.-smoothstep(155.,218.,-view.z))
            *(.35+.65*min(1.,meadowGain));
          vec3 base=mix(vec3(.045,.152,.078),vec3(.269,.414,.103),pigment);
          grassLight=base*(uAmbientColor+uKeyColor*.67)*shadeTint(.74*forestShade(root,1.2));
          gl_Position=projectionMatrix*view;
        }`,
      fragmentShader: `
        uniform sampler2D brushStamps;
        varying vec2 brushUv;
        varying vec3 grassLight;
        varying float grassFade;
        void main(){
          vec4 brush=texture2D(brushStamps,brushUv);
          if(brush.a*grassFade<.40)discard;
          gl_FragColor=vec4(grassLight*(.64+.76*brush.r)*(.64+.46*brushUv.y),1.);
          #include <colorspace_fragment>
        }`,
    });
  }

  build(map: number) {
    this.clear();
    const r = random(field.seed + map * 151 + 4079);
    const tiles = this.tiles;
    const { positions, uv, indices } = this.template;
    for (let z = -24; z < field.height + 24; z += tileSize)
      for (let x = -24; x < field.width + 24; x += tileSize) {
        const data: number[] = [],
          tones: number[] = [];
        for (let i = 0; i < 96; i++) {
          const px = x + r() * tileSize;
          const pz = z + r() * tileSize;
          if (Math.abs(pz - trail(px)) < 15 || Math.abs(px - stream(pz)) < 11.7)
            continue;
          if (
            field.maps[map].props.some(
              ([, cx, cz, w, d]) => Math.abs(px - cx) < w + 2 && Math.abs(pz - cz) < d + 2,
            )
          )
            continue;
          const tone = pigmentField(px, pz, map);
          if (r() > 0.53 + tone * 0.44) continue;
          const size = (1.7 + 3.15 * r()) * (0.68 + tone * 0.47);
          data.push(px, pz, size, stampCount * r());
          tones.push(Math.min(1, Math.max(0, tone + (r() - 0.5) * 0.33)));
        }
        if (!tones.length) continue;
        const geometry = new InstancedBufferGeometry();
        geometry.setAttribute("position", positions);
        geometry.setAttribute("uv", uv);
        geometry.setIndex(indices);
        geometry.setAttribute(
          "tuft",
          new InstancedBufferAttribute(new Float32Array(data), 4),
        );
        geometry.setAttribute(
          "pigment",
          new InstancedBufferAttribute(
            Uint8Array.from(tones, (tone) => Math.round(tone * 255)),
            1,
            true,
          ),
        );
        geometry.instanceCount = tones.length;
        geometry.boundingSphere = new Sphere(
          new Vector3(x + tileSize / 2, 2, z + tileSize / 2),
          Math.SQRT2 * tileSize / 2 + 8,
        );
        const tile = new Mesh(geometry, this.material);
        tile.renderOrder = -1;
        tiles.push(tile);
      }
    return tiles;
  }

  clear() {
    for (const tile of this.tiles) {
      tile.removeFromParent();
      tile.geometry.dispose();
    }
    this.tiles.length = 0;
  }

  update(camera: Vector3, gain: number) {
    this.gain.value = gain;
    for (const tile of this.tiles) {
      const sphere = tile.geometry.boundingSphere!;
      tile.visible =
        gain > 0 && camera.distanceToSquared(sphere.center) < 290 ** 2;
    }
  }
}
