import { Color, SRGBColorSpace, Vector3 } from "three";
import { femaleAvatarBindPoint, femaleSoleY } from "./female-profile";
import { AvatarMesh, type Binding, type Point } from "./mesh";
import { avatarBoneCount, avatarJoints } from "./motion";
import { type Tip } from "./render";
import { unit } from "../hero-motion";
import { makeTurnaroundFace, type EllipsoidWriter, type HeadSection } from "./turnaround-face";
import { writeTurnaroundBody } from "./turnaround-body";

export type Section = readonly [imageY: number, centerX: number, radiusX: number, sideFrontPixel: number, sideBackPixel: number];
export type SurfaceWriter = (
  part: string,
  sections: readonly Section[],
  columns: number,
  options?: { mirror?: boolean; capped?: boolean },
) => void;

export type TurnaroundShape = {
  jaw: number;
  eyes: number;
  cheeks: number;
  chin: number;
  nose: number;
  shoulders: number;
  bust: number;
  waist: number;
  hips: number;
  limbs: number;
};

export type TurnaroundMeshes = { shell: ReturnType<AvatarMesh["finish"]>; face: ReturnType<AvatarMesh["finish"]>; tips: Tip[] };

const reference = { centerX: 318, sideCenterX: 765, floorY: 998, height: 977 };
const pixelScale = 100 / reference.height;
const baseX = -1;
const skin = "#edcfc3";
const suit = "#35445e";
const sleeve = "#3d4b64";
const color = new Color();

function modelPoint(x: number, imageY: number, z: number): Point {
  return [baseX + (x - reference.centerX) * pixelScale, femaleSoleY + (reference.floorY - imageY) * pixelScale, z * pixelScale];
}

const smoothBand = (value: number, start: number, end: number, fade = 10) =>
  Math.min(1, Math.max(0, (value - start + fade) / fade)) * Math.min(1, Math.max(0, (end + fade - value) / fade));

function shapePoint(part: string, x: number, imageY: number, z: number, shape: TurnaroundShape): Point {
  const center = reference.centerX;
  const shoulderBand = smoothBand(imageY, 164, 236, 12);
  const chestBand = smoothBand(imageY, 179, 242, 11);
  const waistBand = smoothBand(imageY, 265, 342, 18);
  const hipBand = smoothBand(imageY, 350, 424, 15);
  const limbBand = part === "arm" || part === "hand" || part === "leg" || part === "foot" ? 1 : 0;
  const xScale = 1 + shape.shoulders * 0.17 * shoulderBand
    + shape.bust * 0.15 * chestBand + shape.waist * 0.18 * waistBand + shape.hips * 0.17 * hipBand
    + shape.limbs * 0.17 * limbBand;
  const zScale = 1 + shape.bust * 0.20 * chestBand + shape.waist * 0.19 * waistBand
    + shape.hips * 0.15 * hipBand + shape.limbs * 0.15 * limbBand;
  return modelPoint(center + (x - center) * xScale, imageY, z * zScale);
}

type Region = "torso" | "neck" | "arm" | "hand" | "leg" | "foot" | "face";
const torsoCandidates = [avatarJoints.pelvis, ...avatarJoints.extra.spine, avatarJoints.chest, avatarJoints.neck];

function influences(region: Region, at: Point, side = 0): Binding {
  const candidates = region === "torso" ? torsoCandidates
    : region === "neck" ? [avatarJoints.chest, avatarJoints.neck, avatarJoints.head]
      : region === "arm" ? [avatarJoints.arms[side][0], avatarJoints.extra.forearms[side], avatarJoints.arms[side][1], avatarJoints.arms[side][2]]
        : region === "hand" ? [avatarJoints.arms[side][2]]
          : region === "leg" ? [avatarJoints.legs[side][0], avatarJoints.legs[side][1], avatarJoints.extra.toes[side]]
            : region === "foot" ? [avatarJoints.legs[side][2], avatarJoints.extra.toes[side]]
              : [avatarJoints.head];
  const ranked = candidates.map((id) => {
    const [x, y, z] = femaleAvatarBindPoint(id);
    const distance = (x - at[0]) ** 2 + (y - at[1]) ** 2 + (z - at[2]) ** 2;
    return { id, weight: 1 / Math.max(0.08, distance) };
  }).sort((a, b) => b.weight - a.weight);
  if (ranked.length === 1) return ranked[0].id;
  const total = ranked[0].weight + ranked[1].weight;
  const second = ranked[1].weight / total;
  return second < 0.035 ? ranked[0].id : [ranked[0].id, ranked[1].id, second];
}

function bodyColor(part: string, imageY: number) {
  if (part === "neck" || part === "hand") return skin;
  if (part === "arm") return imageY < 237 ? sleeve : skin;
  return suit;
}

function refineSections(sections: readonly Section[], maxSpacing = 6): Section[] {
  const refined: Section[] = [];
  for (let index = 0; index < sections.length - 1; index++) {
    const start = sections[index];
    const end = sections[index + 1];
    refined.push(start);
    const subdivisions = Math.ceil(Math.abs(end[0] - start[0]) / maxSpacing);
    for (let step = 1; step < subdivisions; step++) {
      const fraction = step / subdivisions;
      refined.push(start.map((value, column) => value + (end[column] - value) * fraction) as unknown as Section);
    }
  }
  refined.push(sections[sections.length - 1]);
  return refined;
}

function makeSurface(shape: TurnaroundShape) {
  const mesh = new AvatarMesh(unit);
  mesh.skinMask = (shade) => shade === skin;
  const write: SurfaceWriter = (part, sections, columns, options = {}) => {
    const region = part as Region;
    const copies = options.mirror ? 2 : 1;
    for (let mirror = 0; mirror < copies; mirror++) {
      const rings: number[][] = [];
      for (const section of refineSections(sections).reverse()) {
        const [imageY, sourceCenterX, radiusX, sideFrontPixel, sideBackPixel] = section;
        const centerX = mirror === 1 ? 2 * reference.centerX - sourceCenterX : sourceCenterX;
        const side = centerX < reference.centerX ? 0 : 1;
        const depthCenter = reference.sideCenterX - (sideFrontPixel + sideBackPixel) * 0.5;
        const depthRadius = (sideBackPixel - sideFrontPixel) * 0.5;
        const row: number[] = [];
        for (let column = 0; column < columns; column++) {
          const angle = Math.PI * 2 * column / columns;
          const imageX = centerX + Math.cos(angle) * radiusX;
          const depth = depthCenter + Math.sin(angle) * depthRadius;
          const at = shapePoint(part, imageX, imageY, depth, shape);
          row.push(mesh.vertex(at, bodyColor(part, imageY), influences(region, at, side)));
        }
        rings.push(row);
      }
      for (let row = 1; row < rings.length; row++) {
        for (let column = 0; column < columns; column++) {
          const next = (column + 1) % columns;
          const bottomA = rings[row - 1][column], bottomB = rings[row - 1][next];
          const topA = rings[row][column], topB = rings[row][next];
          mesh.triangle(bottomA, topA, bottomB);
          mesh.triangle(bottomB, topA, topB);
        }
      }
    }
  };
  writeTurnaroundBody(write);
  return mesh.finish();
}

function facePartSkin(part: string) {
  return part.startsWith("head-") || part.startsWith("ear-") || part.startsWith("nose-") || part.startsWith("nostril-");
}

function makeFace(shape: TurnaroundShape) {
  const mesh = new AvatarMesh(unit, true);
  mesh.skinMask = facePartSkin;
  mesh.sculpt = () => [0, 0, 0];
  const writeHead = (sections: readonly HeadSection[], columns: number) => {
    const rows: HeadSection[] = [];
    for (let index = 0; index < sections.length - 1; index++) {
      const start = sections[index];
      const end = sections[index + 1];
      rows.push(start);
      const subdivisions = Math.ceil(Math.abs(end[0] - start[0]) / 3);
      for (let step = 1; step < subdivisions; step++) {
        const fraction = step / subdivisions;
        rows.push(start.map((value, component) => value + (end[component] - value) * fraction) as unknown as HeadSection);
      }
    }
    rows.push(sections[sections.length - 1]);
    rows.reverse();
    const rings: number[][] = [];
    for (const [imageY, centerX, sourceRadiusX, sideFrontPixel, sideBackPixel] of rows) {
      const cheekBand = smoothBand(imageY, 86, 116, 9);
      const jawBand = smoothBand(imageY, 111, 145, 9);
      const chinBand = smoothBand(imageY, 130, 150, 7);
      const radiusX = sourceRadiusX * (1 + shape.cheeks * 0.12 * cheekBand + shape.jaw * 0.22 * jawBand);
      const depthCenter = reference.sideCenterX - (sideFrontPixel + sideBackPixel) * 0.5;
      const depthRadius = (sideBackPixel - sideFrontPixel) * 0.5;
      const ring: number[] = [];
      for (let column = 0; column < columns; column++) {
        const angle = Math.PI * 2 * column / columns;
        const shapedY = imageY - shape.chin * 4.5 * chinBand;
        const at = modelPoint(centerX + Math.cos(angle) * radiusX, shapedY, depthCenter + Math.sin(angle) * depthRadius);
        ring.push(mesh.vertex(at, skin, avatarJoints.head));
      }
      rings.push(ring);
    }
    for (let row = 1; row < rings.length; row++) {
      for (let column = 0; column < columns; column++) {
        const next = (column + 1) % columns;
        const bottomA = rings[row - 1][column], bottomB = rings[row - 1][next];
        const topA = rings[row][column], topB = rings[row][next];
        mesh.triangle(bottomA, topA, bottomB);
        mesh.triangle(bottomB, topA, topB);
      }
    }
  };
  const write: EllipsoidWriter = (part, sourceCenter, sourceRadii, shade, segments = 16) => {
    let [x, imageY, z] = sourceCenter;
    let [radiusX, radiusY, radiusZ] = sourceRadii;
    const suffixSide = part.endsWith("-l") ? -1 : part.endsWith("-r") ? 1 : 0;
    if (part.startsWith("eye-") || part.startsWith("upper-lash-") || part.startsWith("lower-lash-") || part.startsWith("brow-"))
      x = reference.centerX + (x - reference.centerX) * (1 + shape.eyes * 0.14);
    if (part === "head-jaw") radiusX *= 1 + shape.jaw * 0.24;
    if (part.startsWith("head-cheek")) radiusX *= 1 + shape.cheeks * 0.20;
    if (part === "head-face") radiusX *= 1 + shape.cheeks * 0.10;
    if (part === "head-chin") {
      imageY -= shape.chin * 4.5;
      radiusY *= 1 + shape.chin * 0.12;
      radiusX *= 1 + shape.chin * 0.10;
    }
    if (part === "nose-bridge" || part === "nose-tip" || part.startsWith("nose-wing") || part.startsWith("nostril")) {
      z += shape.nose * 2.4;
      if (part === "nose-bridge") radiusY *= 1 + shape.nose * 0.15;
    }
    const center = modelPoint(x, imageY, z);
    const radii: Point = [radiusX * pixelScale, radiusY * pixelScale, radiusZ * pixelScale];
    const bone = avatarJoints.head;
    const faces = Math.max(6, Math.round(segments));
    mesh.rings(faces, Math.max(8, faces), (row, theta) => {
      const phi = (row / (faces - 1) - 0.5) * Math.PI;
      const band = Math.max(0.005, Math.cos(phi));
      const px = x + radiusX * band * Math.cos(theta);
      const py = imageY + radiusY * Math.sin(phi);
      const pz = z + radiusZ * band * Math.sin(theta);
      const at = modelPoint(px, py, pz);
      const eyePart = part.startsWith("eye-");
      const blink: Point = eyePart ? [0, (py - imageY) * pixelScale, 0] : [0, 0, 0];
      const eyeSpacing = suffixSide * Math.max(0, Math.abs(x - reference.centerX) * 0.035);
      return mesh.vertex(at, shade, bone, { blink, eyeSpacing });
    }, true);
  };
  makeTurnaroundFace(write, writeHead);
  return mesh.finish();
}

function makeTips(geometries: readonly ReturnType<AvatarMesh["finish"]>[]) {
  const points: Tip[] = [];
  const readIndex = (geometry: typeof geometries[number], offset: number) => geometry.index?.getX(offset) ?? offset;
  const barycentrics = [
    [0.65, 0.175, 0.175], [0.175, 0.65, 0.175], [0.175, 0.175, 0.65], [1 / 3, 1 / 3, 1 / 3],
  ] as const;
  for (const [geometryIndex, geometry] of geometries.entries()) {
    const bodySurface = geometryIndex === 0;
    const positions = geometry.getAttribute("position");
    const normals = geometry.getAttribute("normal");
    const pigments = geometry.getAttribute("pigment");
    const bindings = geometry.getAttribute("binding");
    const triangles = Math.floor((geometry.index?.count ?? positions.count) / 3);
    for (let triangle = 0; triangle < triangles; triangle++) {
      const vertices = [readIndex(geometry, triangle * 3), readIndex(geometry, triangle * 3 + 1), readIndex(geometry, triangle * 3 + 2)];
      const corners = vertices.map((vertex) => new Vector3(positions.getX(vertex), positions.getY(vertex), positions.getZ(vertex)));
      const edges = [corners[1].clone().sub(corners[0]), corners[2].clone().sub(corners[1]), corners[0].clone().sub(corners[2])];
      const axis = new Vector3();
      for (const vertex of vertices) axis.add(new Vector3(normals.getX(vertex), normals.getY(vertex), normals.getZ(vertex)));
      axis.normalize().cross(new Vector3(0, 1, 0)).normalize();
      if (axis.lengthSq() < 1e-6) {
        axis.copy(edges.reduce((longest, edge) => edge.lengthSq() > longest.lengthSq() ? edge : longest)).normalize();
      }
      const edgeLength = Math.max(...edges.map((edge) => edge.length())) / unit;
      const length = Math.max(0.54, Math.min(bodySurface ? 2.25 : 1.35, edgeLength * 1.08));
      const width = Math.max(bodySurface ? 1.0 : 0.28, Math.min(bodySurface ? 1.9 : 0.78, edgeLength * (bodySurface ? 0.76 : 0.54)));
      for (const barycentric of barycentrics) {
        const dominant = barycentric[0] >= barycentric[1] && barycentric[0] >= barycentric[2] ? 0
          : barycentric[1] >= barycentric[2] ? 1 : 2;
        const vertex = vertices[dominant];
        const sample = corners[0].clone().multiplyScalar(barycentric[0])
          .addScaledVector(corners[1], barycentric[1]).addScaledVector(corners[2], barycentric[2]);
        const rgb = [0, 1, 2].map((component) => vertices.reduce((sum, at, corner) => {
          const channel = component === 0 ? pigments.getX(at) : component === 1 ? pigments.getY(at) : pigments.getZ(at);
          return sum + channel * barycentric[corner];
        }, 0));
        color.setRGB(rgb[0], rgb[1], rgb[2]);
        const luminance = rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
        const a = bindings.getX(vertex), b = bindings.getY(vertex), blend = bindings.getZ(vertex) / 255;
        points.push({
          at: [sample.x / unit, sample.y / unit, sample.z / unit],
          bone: a === b || blend <= 0 ? a : [a, b, blend],
          width, length, color: `#${color.getHexString(SRGBColorSpace)}`,
          opacity: bodySurface ? 0.24 : luminance < 0.16 ? 0.17 : 0.30,
          axis: [axis.x, axis.y, axis.z],
        });
      }
    }
  }
  return points;
}

export function buildTurnaroundMeshes(shape: TurnaroundShape): TurnaroundMeshes {
  const shell = makeSurface(shape);
  const face = makeFace(shape);
  const tips = makeTips([shell, face]);
  const maxJoint = Math.max(...tips.map((tip) => typeof tip.bone === "number" ? tip.bone : Math.max(tip.bone[0], tip.bone[1])));
  if (maxJoint >= avatarBoneCount) throw new Error("Turnaround splat skin binding exceeds the avatar rig palette");
  return { shell, face, tips };
}

export const turnaroundDefaults: TurnaroundShape = {
  jaw: 0, eyes: 0, cheeks: 0, chin: 0, nose: 0,
  shoulders: 0, bust: 0, waist: 0, hips: 0, limbs: 0,
};
