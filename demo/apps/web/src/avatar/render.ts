import { Box3, BufferGeometry, Color, Group, InstancedBufferAttribute, Mesh, ShaderMaterial, Sphere, Vector2, Vector3, type Texture } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { gaussianMaterial, instancedQuad, orientedFootprint } from "@worldforge/render-gaussian";
import { RigidSkinPalette, createRigidSkinningShader } from "@worldforge/web";
import { type Binding, type Point } from "./mesh";
import { type AvatarCloth, clothVertex } from "./cloth";
import { atlasFragment, type WardrobePaint } from "./wardrobe-atlas";

export type Tip = { at: Point; bone: Binding; width: number; length: number; color: string; cloth?: Point;
  axis?: Point; paint?: readonly [number, number]; opacity?: number };
export type AvatarPart = { geometry: BufferGeometry; covers?: readonly string[]; tips?: readonly Tip[]; drapes?: boolean };

const toonVertex = `
attribute vec3 pigment;
attribute float skinMask;
uniform vec3 skinTint;
varying vec3 color;
varying float sun;
#ifdef AVATAR_FACE
  attribute vec2 shapeX;
  attribute vec2 inkUv;
  attribute vec3 blinkDelta, smileDelta;
  attribute vec3 contour;
  varying vec2 vInkUv;
  uniform vec2 shape, expression;
  uniform vec3 sculpt;
#else
  attribute vec2 paintUv;
  varying vec2 vPaintUv;
  ${clothVertex}
#endif
void main(){
  vec3 p=position;
  #ifdef AVATAR_FACE
    p.x+=dot(shapeX,shape);
    p+=blinkDelta*expression.x+smileDelta*expression.y;
    p+=contour*sculpt;
    vInkUv=inkUv;
  #else
    vPaintUv=paintUv;
  #endif
  mat4 bone=skin();
  vec3 n=normalize(mat3(modelMatrix)*mat3(bone)*normal);
  color=pigment*mix(vec3(1.),skinTint,skinMask);
  vec4 posed=bone*vec4(p,1.);
  #ifndef AVATAR_FACE
    posed.xyz=drape(posed.xyz,p);
    n=normalize(mat3(modelMatrix)*clothNormal(normalize(mat3(bone)*normal)));
  #endif
  sun=dot(n,vec3(-0.390,0.779,0.491));
  gl_Position=projectionMatrix*modelViewMatrix*posed;
}`;
const toonFragment = `
varying vec3 color;
varying float sun;
#ifdef AVATAR_FACE
  uniform sampler2D faceInk;
  varying vec2 vInkUv;
#else
  ${atlasFragment}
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
    albedo=wardrobeColor(color,vPaintUv);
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
  readonly sculpt = new Vector3();
  readonly expression = new Vector2();
  readonly skinTint = new Color(1, 1, 1);
  private readonly empty = new BufferGeometry();
  readonly shell: Mesh<BufferGeometry, ShaderMaterial>;
  readonly face: Mesh<BufferGeometry, ShaderMaterial>;
  readonly accents;
  private readonly skinPalette: RigidSkinPalette;

  constructor(joints: Float32Array, face: BufferGeometry, faceInk: Texture, paint: WardrobePaint, cloth: AvatarCloth, private readonly units: number) {
    this.skinPalette = new RigidSkinPalette(joints.length / 16);
    const skinning = createRigidSkinningShader(joints.length / 16);
    const skinDual = { value: this.skinPalette.values };
    const material = (withFace: boolean) => new ShaderMaterial({
      defines: { BYTE_WEIGHTS: 1, ...(withFace ? { AVATAR_FACE: 1 } : {}) },
      uniforms: {
        skinDual, shape: { value: this.shape }, expression: { value: this.expression }, faceInk: { value: faceInk },
        sculpt: { value: this.sculpt }, skinTint: { value: this.skinTint }, ...paint, ...cloth.uniforms,
      },
      vertexShader: skinning + toonVertex,
      fragmentShader: toonFragment,
    });
    this.shell = new Mesh(this.empty, material(false));
    this.face = new Mesh(face, material(true));
    this.accents = new Mesh(instancedQuad(), gaussianMaterial("alpha", {
      uniforms: { skinDual, ...cloth.uniforms, ...paint },
      vertexShader: `#define BYTE_WEIGHTS\n` + skinning + clothVertex + orientedFootprint + atlasFragment + `
      attribute vec3 center;
      attribute vec3 pigment;
      attribute vec3 size, splatAxis;
      attribute vec2 paintUv;
      varying vec2 radius;
      varying vec3 color;
      varying float opacity;
      void main(){
        mat4 bone=skin();
        mat4 m=modelViewMatrix*bone;
        vec3 posed=drape((bone*vec4(center,1.)).xyz,center);
        vec4 p=modelViewMatrix*vec4(posed,1.);
        vec3 direction=normalize(mat3(m)*splatAxis);
        float major=sqrt(dot(direction.xy,direction.xy)*size.y*size.y+direction.z*direction.z*size.x*size.x);
        // The rig is rigid and the avatar is fitted with a uniform model scale.
        // Apply that scale to the footprint as well as its center.
        float avatarScale=length(modelViewMatrix[0].xyz);
        p.xy+=footprint(position.xy,direction.xy,vec2(size.x,major)*avatarScale);
        radius=position.xy*2.;
        color=wardrobeColor(pigment,paintUv);
        opacity=size.z;
        gl_Position=projectionMatrix*p;
      }`,
      fragmentShader: `varying vec2 radius;
      varying vec3 color;
      varying float opacity;
      void main(){
        float alpha=opacity*gaussian(radius);
        if(alpha<.025) discard;
        gl_FragColor=vec4(color,alpha);
        #include <colorspace_fragment>
      }`,
    }));
    this.accents.visible = false;
    this.accents.renderOrder = 3;
    this.group.add(this.shell, this.face, this.accents);
  }

  updatePose(joints: Float32Array) {
    this.skinPalette.update(joints);
  }

  setParts(shell: BufferGeometry, tips: readonly Tip[]) {
    this.shell.geometry = shell;
    const geometry = instancedQuad();
    const centers = new Float32Array(tips.length * 3);
    const sizes = new Float32Array(tips.length * 3);
    const axes = new Int8Array(tips.length * 3);
    const paintUvs = new Uint16Array(tips.length * 2);
    const bindings = new Uint8Array(tips.length * 3);
    const colors = new Uint8Array(tips.length * 3);
    const clothPins = new Uint8Array(tips.length * 3);
    const color = new Color();
    const bounds = new Box3().makeEmpty();
    const center = new Vector3();
    let maxSplatRadius = 0;
    for (const [i, tip] of tips.entries()) {
      center.fromArray(tip.at).multiplyScalar(this.units);
      centers.set(center.toArray(), i * 3);
      sizes.set([tip.width * this.units, tip.length * this.units, tip.opacity ?? 0.29], i * 3);
      bounds.expandByPoint(center);
      maxSplatRadius = Math.max(maxSplatRadius, Math.max(tip.width, tip.length) * this.units);
      const axis = tip.axis ?? [0, 1, 0];
      const length = Math.hypot(...axis) || 1;
      axes.set(axis.map(value => Math.round(value * 127 / length)), i * 3);
      if (tip.paint) paintUvs.set(tip.paint.map(value => Math.round(value * 65535)), i * 2);
      const bone = tip.bone;
      if (tip.cloth) clothPins.set(tip.cloth.map(value => Math.round(value * 255)), i * 3);
      bindings.set(typeof bone === "number" ? [bone, bone, 0] : [bone[0], bone[1], Math.round(bone[2] * 255)], i * 3);
      color.set(tip.color);
      colors.set([Math.round(color.r * 255), Math.round(color.g * 255), Math.round(color.b * 255)], i * 3);
    }
    geometry.setAttribute("center", new InstancedBufferAttribute(centers, 3));
    geometry.setAttribute("size", new InstancedBufferAttribute(sizes, 3));
    geometry.setAttribute("splatAxis", new InstancedBufferAttribute(axes, 3, true));
    geometry.setAttribute("paintUv", new InstancedBufferAttribute(paintUvs, 2, true));
    geometry.setAttribute("binding", new InstancedBufferAttribute(bindings, 3));
    geometry.setAttribute("pigment", new InstancedBufferAttribute(colors, 3, true));
    geometry.setAttribute("clothPin", new InstancedBufferAttribute(clothPins, 3, true));
    geometry.instanceCount = tips.length;
    bounds.expandByScalar(maxSplatRadius);
    geometry.boundingSphere = new Sphere();
    bounds.getBoundingSphere(geometry.boundingSphere);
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
