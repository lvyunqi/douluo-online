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
const stampSize = 24;
const stampCount = 4;

function pigmentField(x: number, z: number, map: number) {
  return (
    0.5 +
    0.2 * Math.sin(0.034 * x + 0.020 * z + map + 0.9 * Math.sin(0.031 * z)) +
    0.18 * Math.sin(0.081 * x - 0.036 * z + 0.64 * Math.sin(0.047 * x)) +
    0.12 * Math.cos(0.137 * z + 0.051 * x + map)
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
  // The coarse field carries the painted value bands into the distance.
  for (let z = 0; z < ground.height; z++)
    for (let x = 0; x < ground.width; x++) {
      const value = pigmentField(x * 4 - 128, z * 4 - 96, map);
      const color = bands[Math.min(4, Math.floor(value * 5))];
      const i = (z * ground.width + x) * 4;
      pixels.data[i] = color >> 16;
      pixels.data[i + 1] = (color >> 8) & 255;
      pixels.data[i + 2] = color & 255;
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
    g.fillStyle = light > 0.53 ? "#c0ce6b78" : "#37685078";
    for (let dab = 0; dab < 3; dab++) {
      const px = Math.round(x + r() * 11);
      const pz = Math.round(z + (r() - 0.5) * 7);
      const height = 2 + 5 * r();
      g.beginPath();
      g.moveTo(px - 1.8, pz + 0.8);
      g.lineTo(px + 0.3 + height * 0.36, pz - height);
      g.lineTo(px + 2.7, pz - height * 0.37);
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
    for (let blade = 0; blade < 7; blade++) {
      const root = x + 6 + blade * 1.6;
      const height = blade % 3 === 0 ? 16 + 6 * r() : 7 + 12 * r();
      const tip = root + (root - x - 11) * 0.62 + 2.1 * r();
      const width = 0.85 + 0.52 * r();
      context.fillStyle = ["#656565", "#919191", "#c2c2c2"][blade % 3];
      context.beginPath();
      context.moveTo(root - width, 23.5);
      context.quadraticCurveTo(root - width * 2.2, 18, tip, 23 - height);
      context.quadraticCurveTo(root + width * 0.2, 17.5, root + width, 23.5);
      context.fill();
    }
  }
  const texture = new CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = ClampToEdgeWrapping;
  texture.magFilter = NearestFilter;
  texture.minFilter = NearestMipmapLinearFilter;
  return texture;
}

function tuftCards() {
  const positions: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  for (let card = 0; card < 2; card++) {
    for (const height of [0, 0.52, 1])
      for (const side of [-0.5, 0.5]) {
        positions.push(card ? 0 : side, height, card ? side : 0);
        uv.push(side + 0.5, height);
      }
    const p = card * 6;
    for (const offset of [0, 2]) {
      const i = p + offset;
      indices.push(i, i + 1, i + 3, i, i + 3, i + 2);
    }
  }
  return {
    positions: new Float32BufferAttribute(positions, 3),
    uv: new Float32BufferAttribute(uv, 2),
    indices,
  };
}

export class MeadowGrass {
  readonly gain = { value: 1 };
  readonly material: ShaderMaterial;
  private readonly template = tuftCards();
  private tiles: Mesh<InstancedBufferGeometry, ShaderMaterial>[] = [];

  constructor(wind: PlantWind, environment: EnvironmentUniforms) {
    this.material = new ShaderMaterial({
      side: DoubleSide,
      forceSinglePass: true,
      transparent: true,
      depthWrite: false,
      blending: NoBlending,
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
          float angle=seed*6.2831853;
          vec2 axis=vec2(cos(angle),sin(angle));
          vec2 offset=mat2(axis.x,axis.y,-axis.y,axis.x)*position.xz;
          float height=tuft.z*(.8+.2*min(2.,meadowGain));
          float bend=position.y*position.y*(.12+.29*windAt(root.xz));
          vec3 world=root+vec3(offset.x*height,position.y*height,offset.y*height);
          world.xz+=vec2(1.,.45)*(bend*height);
          brushUv=vec2((floor(tuft.w)+(1.+uv.x*${stampSize - 2}.)/${stampSize}.)/${stampCount}.,uv.y);
          vec4 view=viewMatrix*vec4(world,1.);
          grassFade=(1.-smoothstep(178.,244.,-view.z))*(.35+.65*min(1.,meadowGain));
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
          gl_FragColor=vec4(grassLight*(.67+.78*brush.r)*(.78+.32*brushUv.y),1.);
          #include <colorspace_fragment>
        }`,
    });
  }

  build(map: number) {
    const r = random(field.seed + map * 151 + 4079);
    const tiles: typeof this.tiles = [];
    const { positions, uv, indices } = this.template;
    for (let z = -24; z < field.height + 24; z += tileSize)
      for (let x = -24; x < field.width + 24; x += tileSize) {
        const data: number[] = [],
          tones: number[] = [];
        for (let i = 0; i < 120; i++) {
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
          const size = (1.7 + 3.6 * r()) * (0.64 + tone * 0.52);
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
    this.tiles = tiles;
    return tiles;
  }

  update(camera: Vector3, gain: number) {
    this.gain.value = gain;
    for (const tile of this.tiles) {
      const sphere = tile.geometry.boundingSphere!;
      tile.visible = gain > 0 && camera.distanceToSquared(sphere.center) < 320 ** 2;
    }
  }
}
