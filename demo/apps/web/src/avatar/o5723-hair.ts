import {
  Box3, BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, Mesh, MeshStandardMaterial, SRGBColorSpace,
  TextureLoader, Vector3, type Texture,
} from "three";
import strandsUrl from "./assets/o5723/strands.webp?url";

const styleNames = [
  "金冠长发", "单侧长刘海高马尾", "束发短马尾", "碎刘海高马尾", "额饰红绸长发", "双鬓低束长发", "齐刘海环髻",
  "垂鬓高马尾", "红结发髻与长辫", "偏分自然长发", "金簪双束长发", "花簪侧辫", "中分环髻长发", "红绸低盘发",
  "齐刘海双辫", "额链高马尾", "斜刘海双卷发", "高髻金冠", "侧分卷尾长发", "齐肩鬓发红绸高束",
  "斜分卷发马尾", "红结低辫", "花簪双束", "金饰红绸双束", "花簪偏分长发", "垂饰高马尾", "红绸额饰马尾",
  "侧分金链马尾", "层叠波浪长发", "碎刘海环髻", "斜刘海长束发", "小簪双卷尾", "红绸金饰双辫", "凌乱斜分长发",
  "垂鬓层叠长发", "中分侧束长发", "额带高马尾", "斜刘海双束发", "双鬓金簪高马尾", "偏分金簪高马尾",
  "侧分金链低马尾", "齐刘海环髻长发",
];

export const o5723HairStyles = Object.fromEntries(styleNames.map((label, index) => {
  const number = String(index + 2).padStart(2, "0");
  return [`o5723-${number}`, `${number} · ${label}`];
}));

export const o5723HairOptions = { none: "无发型", ...o5723HairStyles };

const reference = new Box3(
  new Vector3(-0.08367, 1.6086551, -0.07025062),
  new Vector3(0.08367, 1.71193385, 0.13601439),
);
const referenceSize = reference.getSize(new Vector3()), referenceCenter = reference.getCenter(new Vector3());

/** Use the same scalp vertices after each morph so locks follow the edited head. */
export function createScalpFit(geometry: BufferGeometry) {
  const position = geometry.getAttribute("position");
  geometry.computeBoundingBox();
  const lower = geometry.boundingBox!.max.y - 0.105;
  const scalp: number[] = [];
  for (let index = 0; index < position.count; index++) {
    if (position.getY(index) > lower) scalp.push(index);
  }
  const bounds = new Box3(), point = new Vector3();
  return () => {
    bounds.makeEmpty();
    for (const index of scalp) bounds.expandByPoint(point.fromBufferAttribute(position, index));
    return bounds;
  };
}

const highHairlines = new Set([
  "o5723-17", "o5723-19", "o5723-20", "o5723-21", "o5723-22", "o5723-23", "o5723-24",
  "o5723-25", "o5723-26", "o5723-27", "o5723-28", "o5723-34", "o5723-35", "o5723-36",
  "o5723-37", "o5723-40", "o5723-41", "o5723-42",
]);
const scalpProfiles = {
  standard: { crown: .075, hairline: .052, nape: .075 },
  lowHairline: { crown: .075, hairline: .061, nape: .075 },
  highHairline: { crown: .075, hairline: .020, nape: .075 },
  openTemples: { crown: .055, hairline: .020, nape: .055 },
  rearPart: { crown: .075, hairline: .020, nape: .157 },
  w630: { crown: .122, hairline: .049, nape: .157 },
};

function scalpProfile(style: string) {
  if (style.startsWith("w630-")) return scalpProfiles.w630;
  if (style === "o5723-05" || style === "o5723-31") return scalpProfiles.lowHairline;
  if (style === "o5723-15") return scalpProfiles.rearPart;
  if (style === "o5723-38") return scalpProfiles.openTemples;
  return highHairlines.has(style) ? scalpProfiles.highHairline : scalpProfiles.standard;
}

/** Fit a thin layer below the hair cards, following the scalp through head morphs. */
export function createScalpCover(body: BufferGeometry, scalp: Box3) {
  const livePosition = body.getAttribute("position");
  const liveNormal = body.getAttribute("normal");
  const lowestRoot = scalp.max.y - scalpProfiles.rearPart.nape;
  const originalIndex = body.index!;
  const sourceVertices: number[] = [];
  const indices: number[] = [];
  const remap = new Map<number, number>();
  for (let triangle = 0; triangle < originalIndex.count; triangle += 3) {
    const a = originalIndex.getX(triangle), b = originalIndex.getX(triangle + 1), c = originalIndex.getX(triangle + 2);
    if (livePosition.getY(a) < lowestRoot || livePosition.getY(b) < lowestRoot || livePosition.getY(c) < lowestRoot)
      continue;
    for (const source of [a, b, c]) {
      let target = remap.get(source);
      if (target === undefined) {
        target = sourceVertices.length;
        remap.set(source, target);
        sourceVertices.push(source);
      }
      indices.push(target);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(sourceVertices.length * 3), 3).setUsage(DynamicDrawUsage));
  geometry.setAttribute("normal", new BufferAttribute(new Float32Array(sourceVertices.length * 3), 3).setUsage(DynamicDrawUsage));
  const depth = scalp.max.z - scalp.min.z;
  const roots = sourceVertices.map(source => {
    const forward = (livePosition.getZ(source) - scalp.min.z) / depth;
    const forehead = Math.min(1, Math.max(0, (forward - .55) / .32));
    const back = 1 - Math.min(1, Math.max(0, (forward - .10) / .22));
    const center = 1 - Math.min(1, Math.max(0, (Math.abs(livePosition.getX(source)) - .02) / .02));
    return { forehead, back, backCenter: back * center, drop: scalp.max.y - livePosition.getY(source) };
  });
  const profileIndices = new Map(Object.values(scalpProfiles).map(profile => {
    const distance = roots.map(({ forehead, back, backCenter, drop }) =>
      profile.crown + (profile.hairline - profile.crown) * forehead
        + (profile.nape - profile.crown) * (profile === scalpProfiles.w630 ? back : backCenter) - drop);
    // Interpolate the boundary across triangles on the two exposed front-root styles.
    const alpha = profile === scalpProfiles.lowHairline || profile === scalpProfiles.w630
      ? distance.map(value => .5 + value / .12) : undefined;
    const faces: number[] = [];
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i], b = indices[i + 1], c = indices[i + 2];
      const inside = alpha ? Math.max(distance[a], distance[b], distance[c]) : Math.min(distance[a], distance[b], distance[c]);
      if (inside >= 0) faces.push(a, b, c);
    }
    return [profile, { faces: Uint16Array.from(faces), alpha }] as const;
  }));
  const indexBuffer = new BufferAttribute(new Uint16Array(indices.length), 1).setUsage(DynamicDrawUsage);
  geometry.setIndex(indexBuffer);
  geometry.setDrawRange(0, 0);
  const vertexColor = new BufferAttribute(new Float32Array(sourceVertices.length * 4).fill(1), 4).setUsage(DynamicDrawUsage);
  geometry.setAttribute("color", vertexColor);
  const material = new MeshStandardMaterial({
    color: 0x211d1b, roughness: .86, side: DoubleSide, vertexColors: true, alphaTest: .5, alphaToCoverage: true,
  });
  const mesh = new Mesh(geometry, material);
  mesh.name = "O5723 发根遮孔衬层";
  mesh.renderOrder = -1;
  const position = geometry.getAttribute("position"), normal = geometry.getAttribute("normal");
  let activeProfile: ReturnType<typeof scalpProfile> | undefined;
  return {
    mesh,
    get triangles() { return geometry.drawRange.count / 3; },
    fit(style: string) {
      const profile = scalpProfile(style);
      if (profile !== activeProfile) {
        const { faces, alpha } = profileIndices.get(profile)!;
        indexBuffer.array.set(faces);
        indexBuffer.needsUpdate = true;
        geometry.setDrawRange(0, faces.length);
        for (let index = 0; index < sourceVertices.length; index++) vertexColor.setW(index, alpha?.[index] ?? 1);
        vertexColor.needsUpdate = true;
        activeProfile = profile;
      }
      for (let index = 0; index < sourceVertices.length; index++) {
        const source = sourceVertices[index];
        normalVector.fromBufferAttribute(liveNormal, source).normalize();
        position.setXYZ(index,
          livePosition.getX(source) + normalVector.x * .0015,
          livePosition.getY(source) + normalVector.y * .0015,
          livePosition.getZ(source) + normalVector.z * .0015);
        normal.setXYZ(index, normalVector.x, normalVector.y, normalVector.z);
      }
      position.needsUpdate = normal.needsUpdate = true;
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
    },
  };
}

const normalVector = new Vector3();

export function createO5723Loader(models: Record<string, string>) {
  let strands: Promise<Texture> | undefined;

  function loadStrands() {
    return strands ??= new TextureLoader().loadAsync(strandsUrl).then(texture => {
      texture.flipY = false;
      texture.colorSpace = SRGBColorSpace;
      return texture;
    }).catch(error => {
      strands = undefined;
      throw error;
    });
  }

  return {
    async load(style: string) {
      const url = models[style];
      if (!url) throw new RangeError(`未知的发型 ${style}`);
      const texture = await loadStrands();
      const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
      const { MeshoptDecoder } = await import("three/addons/libs/meshopt_decoder.module.js");
      const { scene: mesh } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url);
      let triangles = 0;
      mesh.traverse(node => {
        if (!(node instanceof Mesh)) return;
        triangles += (node.geometry.index?.count ?? node.geometry.getAttribute("position").count) / 3;
        const material = node.material;
        if (material instanceof MeshStandardMaterial && material.name === "O5723 Hair") {
          material.map = texture.clone();
          material.alphaTest = 0.34;
          material.alphaToCoverage = true;
        }
      });
      const offset = new Vector3();
      return {
        style, mesh, triangles,
        fit(scalp: Box3) {
          scalp.getSize(mesh.scale).divide(referenceSize);
          scalp.getCenter(mesh.position).sub(offset.copy(referenceCenter).multiply(mesh.scale));
        },
      };
    },
    dispose() { void strands?.then(texture => texture.dispose(), () => {}); },
  };
}
