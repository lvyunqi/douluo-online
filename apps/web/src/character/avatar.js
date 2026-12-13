import { Box3, Group, Matrix4, Vector3 } from "three";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import femaleUrl from "../../../../demo/apps/asset-lab/src/assets/mblab/anime-female.glb?url";
import morphUrl from "../../../../demo/apps/asset-lab/src/assets/mblab/anime-female.morph.gz?url";
import bootsUrl from "../../../../demo/apps/asset-lab/src/assets/mblab/o6106-ankle-boots.glb?url";
import uniformUrl from "../../../../demo/apps/web/src/avatar/assets/o7218-uniform.glb?url";
import hairUrl from "../../../../demo/apps/web/src/avatar/assets/o5723/o5723-08.glb?url";
import { createMblabDeformation, loadMblabDeltas } from "../../../../demo/apps/asset-lab/src/mblab-deformation";
import { createMblabEyePose } from "../../../../demo/apps/asset-lab/src/mblab-eyes";
import { createMblabMakeup } from "../../../../demo/apps/asset-lab/src/mblab-makeup";
import { loadMblabClips } from "../../../../demo/apps/asset-lab/src/mblab-motion";
import { mblabShapeData } from "../../../../demo/apps/asset-lab/src/mblab-shape-controls";
import { loadValleyClips } from "../../../../demo/apps/asset-lab/src/valley-assets";
import { createFittedO7218 } from "../../../../demo/apps/web/src/avatar/fitted-o7218";
import { createO5723Loader, createScalpCover, createScalpFit } from "../../../../demo/apps/web/src/avatar/o5723-hair";
import { appearanceSections, footwear, normalizeAppearance, skinTones, uniformId } from "./appearance.js";
import { createCharacterMotion } from "./motion.js";

export const characterHeight = 1.94;
const hairStyle = "o5723-08";
const bootLift = .018;
const bootCut = .105;
const headKeys = new Set(appearanceSections.filter(({ portrait }) => portrait).flatMap(({ controls }) => controls.map(({ key }) => key)));
const shapeDefaults = Object.fromEntries(appearanceSections.flatMap(({ controls }) => controls.map(({ key }) => [key, 0])));
const hairLoader = createO5723Loader({ [hairStyle]: hairUrl });
let assets;

export function prepareCharacter(readBytes) {
  return assets ??= (async () => {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    async function load(path) {
      const url = new URL(path, location.href);
      return readBytes ? loader.parseAsync(await readBytes(url.href), new URL(".", url).href) : loader.loadAsync(url.href);
    }
    const [body, uniform, boots, records, hair, clips, flight] = await Promise.all([
      load(femaleUrl), load(uniformUrl), load(bootsUrl), loadMblabDeltas(morphUrl),
      hairLoader.load(hairStyle), loadMblabClips(readBytes), loadValleyClips(readBytes),
    ]);
    return { body: body.scene, uniform: uniform.scene, boots: boots.scene, records, hair: hair.mesh, clips, flight };
  })().catch(error => { assets = undefined; throw error; });
}

function attachToJoint(parent, joint, object) {
  const group = new Group();
  group.matrixAutoUpdate = false;
  group.add(object);
  parent.add(group);
  const bind = joint.matrixWorld.clone().invert().multiply(parent.matrixWorld);
  const inverse = new Matrix4();
  return () => {
    group.matrix.multiplyMatrices(inverse.copy(parent.matrixWorld).invert(), joint.matrixWorld).multiply(bind);
    group.matrixWorldNeedsUpdate = true;
  };
}

function createShoes(source, model, torso, joints, scope) {
  const mesh = source.clone();
  const pair = [mesh.getObjectByName("O6106_Left"), mesh.getObjectByName("O6106_Right")];
  if (pair.some(boot => !boot)) throw new Error("O6106 缺少左靴或右靴");
  const materials = new Map();
  let triangles = 0;
  mesh.traverse(node => {
    if (!node.isMesh) return;
    triangles += (node.geometry.index?.count ?? node.geometry.getAttribute("position").count) / 3;
    const original = node.material;
    if (!materials.has(original.name)) materials.set(original.name, scope.own(original.clone()));
    node.material = materials.get(original.name);
  });
  const upper = materials.get("O6106 Upper"), sole = materials.get("O6106 Sole");
  const anchors = pair.map((boot, i) => attachToJoint(mesh, joints.get(i === 0 ? "foot_L" : "foot_R"), boot));
  model.add(mesh);
  const positions = torso.geometry.getAttribute("position");
  const samples = [[], []], bounds = new Box3(), point = new Vector3();
  for (let i = 0; i < positions.count; i++) {
    if (positions.getY(i) < .12) samples[positions.getX(i) > 0 ? 0 : 1].push(i);
  }
  return {
    get triangles() { return mesh.visible ? triangles : 0; },
    apply(style, floor, fit) {
      mesh.visible = style !== "none";
      if (!mesh.visible) return;
      upper.color.set(footwear[style].upper);
      sole.color.set(footwear[style].sole);
      for (const [i, boot] of pair.entries()) {
        if (!fit) continue;
        bounds.makeEmpty();
        for (const index of samples[i]) bounds.expandByPoint(point.fromBufferAttribute(positions, index));
        boot.scale.set((bounds.max.x - bounds.min.x) / .0969, 1, (bounds.max.z - bounds.min.z) / .2537);
        boot.position.set(bounds.getCenter(point).x, floor - bootLift, bounds.min.z + .0251 * boot.scale.z);
      }
    },
    sample() { if (mesh.visible) for (const follow of anchors) follow(); },
  };
}

export function createCharacter(asset, scope, selection) {
  const model = clone(asset.body);
  scope.defer(() => model.removeFromParent());
  const meshes = [], skeletons = new Set(), jointSet = new Set();
  model.traverse(mesh => {
    if (!mesh.isSkinnedMesh) return;
    mesh.geometry = scope.own(mesh.geometry.clone());
    mesh.material = scope.own(mesh.material.clone());
    mesh.frustumCulled = false;
    meshes.push(mesh);
    skeletons.add(mesh.skeleton);
    for (const bone of mesh.skeleton.bones) jointSet.add(bone);
  });
  const torso = meshes.find(mesh => mesh.material.name === "Matte mannequin");
  if (!torso) throw new Error("角色缺少身体网格");
  const joints = new Map([...jointSet].map(bone => [bone.name, bone]));
  const makeup = createMblabMakeup(meshes, "female");
  const { vertexCount, groups } = mblabShapeData.female;
  const deform = createMblabDeformation(meshes, vertexCount, groups, asset.records);
  let { minY: floor, maxY: headY } = deform(shapeDefaults);
  const scale = characterHeight / (headY - floor);
  const eyes = createMblabEyePose(meshes);
  const uniformSource = clone(asset.uniform);
  uniformSource.traverse(mesh => { if (mesh.isMesh) mesh.geometry = scope.own(mesh.geometry.clone()); });
  const neutral = scope.own(torso.geometry.clone());
  const uniform = scope.own(createFittedO7218(torso, neutral, neutral, uniformSource));
  torso.add(uniform.mesh);
  uniform.mesh.traverse(mesh => { if (mesh.isSkinnedMesh) skeletons.add(mesh.skeleton); });
  scope.defer(() => { for (const skeleton of skeletons) skeleton.dispose(); });
  model.updateMatrixWorld(true);
  const scalp = createScalpFit(torso.geometry);
  const cover = createScalpCover(torso.geometry, scalp());
  scope.own(cover.mesh.geometry);
  scope.own(cover.mesh.material);
  const originalHair = asset.hair.clone();
  const hair = new Group();
  hair.add(originalHair);
  const headwear = new Group();
  headwear.add(cover.mesh, hair);
  const followHair = attachToJoint(torso, joints.get("head"), headwear);
  const shoes = createShoes(asset.boots, model, torso, joints, scope);
  const hairOffset = new Vector3();
  const restScalp = scalp().clone(), restSize = restScalp.getSize(new Vector3());
  const restCenter = restScalp.getCenter(new Vector3());
  const motion = createCharacterMotion(model, jointSet, asset.clips, asset.flight, floor, scale, scope);
  let appearance, changedVertices = 0, resetCloth = true;
  let activeHair = hairStyle;
  let fit;

  function apply(value) {
    const next = normalizeAppearance(value);
    const shapeKeys = new Set([...Object.keys(next.shape), ...Object.keys(appearance?.shape ?? {})]);
    const changed = [...shapeKeys].filter(key => next.shape[key] !== appearance?.shape[key]);
    const fitBody = !appearance || changed.some(key => !headKeys.has(key));
    if (!appearance || changed.length) {
      ({ minY: floor, maxY: headY, changedVertices } = deform({ ...shapeDefaults, ...next.shape }));
      const bounds = scalp();
      bounds.getSize(hair.scale).divide(restSize);
      bounds.getCenter(hair.position).sub(hairOffset.copy(restCenter).multiply(hair.scale));
      cover.fit(activeHair);
    }
    if (fitBody) {
      fit = uniform.fit();
      resetCloth = true;
    }
    const shod = next.shoes !== "none";
    shoes.apply(next.shoes, floor, fitBody || appearance?.shoes === "none");
    makeup("warm", shod ? floor + bootCut : undefined, skinTones[next.skin].color);
    model.position.y = ((shod ? bootLift : 0) - floor) * scale;
    appearance = next;
  }

  model.scale.setScalar(scale);
  uniform.setWorn(true, true);
  apply(selection);
  const avatar = {
    model, apply, turnInPlace: motion.turnInPlace,
    setHair(style, mesh, rootColor) {
      activeHair = mesh ? style : hairStyle;
      hair.clear();
      hair.add(mesh ?? originalHair);
      cover.mesh.material.color.set(rootColor ?? 0x211d1b);
      cover.fit(activeHair);
    },
    get portraitHeight() { return headY * scale + model.position.y - .135; },
    sample(sample) {
      const { seconds, dt, reset, locomotionPose } = sample;
      motion.sample(sample);
      eyes.sample(seconds, true);
      model.updateWorldMatrix(true, true);
      uniform.sample(dt, reset || resetCloth, locomotionPose?.yaw ?? 0);
      followHair();
      shoes.sample();
      resetCloth = false;
    },
    inspect() {
      return { status: "就绪", appearance: "mblab-female-o7218", outfit: uniformId, outfitTriangles: uniform.triangles,
        skirtBones: uniform.skirtBones, garmentFit: fit, hair: activeHair, eyes: eyes.inspect(), skin: appearance.skin,
        shoes: appearance.shoes, shoeTriangles: shoes.triangles,
        shape: { ...appearance.shape }, changedVertices, bones: jointSet.size, ...motion.inspect() };
    },
  };
  avatar.sample({ seconds: 0, dt: 0, reset: true });
  return avatar;
}
