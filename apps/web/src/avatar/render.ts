import { BufferGeometry, Color, Group, InstancedBufferAttribute, Mesh, ShaderMaterial, Vector2, type Texture } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { gaussianMaterial, instancedQuad, orientedFootprint } from "@game-engine/render-gaussian";
import { skinningFor } from "../hero-model";
import { type Binding, type Point } from "./mesh";

export type Tip = { at: Point; bone: Binding; width: number; length: number; color: string };
export type AvatarPart = { geometry: BufferGeometry; covers?: readonly string[]; tips?: readonly Tip[] };
export type WardrobePaint = { wardrobeMap: { value: Texture | null }; wardrobeReady: { value: boolean } };

const toonVertex = `
attribute vec3 pigment;
varying vec3 color;
varying float sun;
#ifdef AVATAR_FACE
  attribute vec2 shapeX;
  attribute vec2 inkUv;
  attribute vec3 blinkDelta, smileDelta;
  varying vec2 vInkUv;
  uniform vec2 shape, expression;
#else
  attribute vec2 paintUv;
  varying vec2 vPaintUv;
#endif
void main(){
  vec3 p=position;
  #ifdef AVATAR_FACE
    p.x+=dot(shapeX,shape);
    p+=blinkDelta*expression.x+smileDelta*expression.y;
    vInkUv=inkUv;
  #else
    vPaintUv=paintUv;
  #endif
  mat4 bone=skin();
  vec3 n=normalize(mat3(modelMatrix)*mat3(bone)*normal);
  sun=dot(n,vec3(-0.390,0.779,0.491));
  color=pigment;
  gl_Position=projectionMatrix*modelViewMatrix*bone*vec4(p,1.);
}`;
const toonFragment = `
varying vec3 color;
varying float sun;
#ifdef AVATAR_FACE
  uniform sampler2D faceInk;
  varying vec2 vInkUv;
#else
  uniform sampler2D wardrobeMap;
  uniform bool wardrobeReady;
  varying vec2 vPaintUv;
#endif
void main(){
  vec3 albedo=color;
  #ifdef AVATAR_FACE
    // The broader warm channel softens the cheek and jaw terminator.
    vec3 light=smoothstep(vec3(-.44,-.32,-.23),vec3(.24,.25,.27),vec3(sun));
    vec3 shade=mix(vec3(.77,.68,.69),vec3(1.07,1.015,.96),light);
    if(vInkUv.x>=0.){
      vec4 ink=texture2D(faceInk,vInkUv);
      if(ink.a<.53) discard;
      albedo=ink.rgb;
      shade=mix(shade,vec3(.96),.62);
    }
  #else
    if(wardrobeReady && vPaintUv.x>0.){
      float strength=vPaintUv.x<.5 && vPaintUv.y<.5 ? .65 : .84;
      albedo=mix(color,texture2D(wardrobeMap,vPaintUv).rgb,strength);
    }
    float key=smoothstep(-.18,.055,sun);
    vec3 shade=mix(vec3(.62,.64,.73),vec3(1.06,1.015,.95),key);
    shade+=.085*smoothstep(.58,.92,sun);
  #endif
  gl_FragColor=vec4(albedo*shade,1.);
  #include <colorspace_fragment>
}`;

export class AvatarWardrobe {
  private readonly cache = new Map<string, BufferGeometry>();

  constructor(readonly body: Readonly<Record<string, AvatarPart>>) {}

  assemble(key: string, outfit: AvatarPart, hair: AvatarPart) {
    let geometry = this.cache.get(key);
    if (!geometry) {
      const base = Object.entries(this.body)
        .filter(([region]) => !outfit.covers?.includes(region))
        .map(([, part]) => part.geometry);
      const merged = mergeGeometries([...base, outfit.geometry, hair.geometry]);
      if (!merged) throw new Error("Incompatible avatar part attributes");
      geometry = merged;
      geometry.computeBoundingSphere();
      geometry.boundingSphere!.radius *= 1.22;
      this.cache.set(key, geometry);
    }
    return geometry;
  }

  dispose() {
    this.cache.forEach((geometry) => geometry.dispose());
    this.cache.clear();
  }
}

export class AvatarSurface {
  readonly group = new Group();
  readonly shape = new Vector2();
  readonly expression = new Vector2();
  private readonly empty = new BufferGeometry();
  readonly shell: Mesh<BufferGeometry, ShaderMaterial>;
  readonly face: Mesh<BufferGeometry, ShaderMaterial>;
  readonly accents;

  constructor(joints: Float32Array, face: BufferGeometry, faceInk: Texture, paint: WardrobePaint, private readonly units: number) {
    const skinning = skinningFor(joints.length / 16);
    const material = (withFace: boolean) => new ShaderMaterial({
      defines: { BYTE_WEIGHTS: 1, ...(withFace ? { AVATAR_FACE: 1 } : {}) },
      uniforms: {
        joints: { value: joints }, shape: { value: this.shape }, expression: { value: this.expression }, faceInk: { value: faceInk },
        ...paint,
      },
      vertexShader: skinning + toonVertex,
      fragmentShader: toonFragment,
    });
    this.shell = new Mesh(this.empty, material(false));
    this.face = new Mesh(face, material(true));
    this.accents = new Mesh(instancedQuad(), gaussianMaterial("surface", {
      depthWrite: false,
      uniforms: { joints: { value: joints } },
      vertexShader: `#define BYTE_WEIGHTS\n` + skinning + orientedFootprint + `
      attribute vec3 center;
      attribute vec3 pigment;
      attribute vec2 size;
      varying vec2 radius;
      varying vec3 color;
      void main(){
        mat4 m=modelViewMatrix*skin();
        vec4 p=m*vec4(center,1.);
        p.xy+=footprint(position.xy,mat3(m)[1].xy,size);
        radius=position.xy*2.;
        color=pigment;
        gl_Position=projectionMatrix*p;
      }`,
      fragmentShader: `varying vec2 radius;
      varying vec3 color;
      void main(){
        float alpha=.29*gaussian(radius);
        if(alpha<.055) discard;
        gl_FragColor=vec4(color,alpha);
        #include <colorspace_fragment>
      }`,
    }));
    this.accents.visible = false;
    this.accents.renderOrder = 3;
    this.group.add(this.shell, this.face, this.accents);
  }

  setParts(shell: BufferGeometry, tips: readonly Tip[]) {
    this.shell.geometry = shell;
    const geometry = instancedQuad();
    const centers = new Float32Array(tips.length * 3);
    const sizes = new Float32Array(tips.length * 2);
    const bindings = new Uint8Array(tips.length * 3);
    const colors = new Uint8Array(tips.length * 3);
    const color = new Color();
    for (const [i, tip] of tips.entries()) {
      centers.set(tip.at.map((value) => value * this.units), i * 3);
      sizes.set([tip.width * this.units, tip.length * this.units], i * 2);
      const bone = tip.bone;
      bindings.set(typeof bone === "number" ? [bone, bone, 0] : [bone[0], bone[1], Math.round(bone[2] * 255)], i * 3);
      color.set(tip.color);
      colors.set([Math.round(color.r * 255), Math.round(color.g * 255), Math.round(color.b * 255)], i * 3);
    }
    geometry.setAttribute("center", new InstancedBufferAttribute(centers, 3));
    geometry.setAttribute("size", new InstancedBufferAttribute(sizes, 2));
    geometry.setAttribute("binding", new InstancedBufferAttribute(bindings, 3));
    geometry.setAttribute("pigment", new InstancedBufferAttribute(colors, 3, true));
    geometry.instanceCount = tips.length;
    geometry.boundingSphere = shell.boundingSphere;
    this.accents.geometry.dispose();
    this.accents.geometry = geometry;
  }

  dispose() {
    this.empty.dispose();
    this.shell.material.dispose();
    this.face.material.dispose();
    this.accents.geometry.dispose();
    this.accents.material.dispose();
    this.group.removeFromParent();
  }
}
