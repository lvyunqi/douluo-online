import { BufferAttribute, BufferGeometry, CircleGeometry, Group, Mesh, MeshBasicMaterial } from "three";
import { MeshoptSimplifier } from "three/addons/libs/meshopt_simplifier.module.js";
import { ResourceScope } from "@worldforge/web";
import {
  valleyAvatar,
  elainaWalkSet,
  prepareAvatar as prepareFace,
  prepareAvatarPaint,
} from "../../../demo/apps/asset-lab/src/avatar";
import { defaults } from "../../../demo/apps/asset-lab/src/contracts";
import { elainaWalkMotion } from "../../../demo/apps/asset-lab/src/elaina-walk-assets";
import { loadValleyClips } from "../../../demo/apps/asset-lab/src/valley-assets";
import { ValleyLocomotion } from "../../../demo/apps/web/src/avatar/valley-gait";
import { ValleyFlightStance } from "../../../demo/apps/web/src/avatar/valley-flight";
import { downloadAsset } from "./world/asset-download.js";

export function prepareAvatar(onRetry) {
  const valley = loadValleyClips((url) => downloadAsset(url, onRetry));
  void valley.then(asset => elainaWalkMotion.load(asset, url => downloadAsset(url, onRetry))).catch(() => {});
  return Promise.all([
    prepareFace(), prepareAvatarPaint(assetScope), valley,
    import("../../../demo/apps/web/src/avatar/valley-rig"),
    prepareLocalAvatar(url => downloadAsset(url, onRetry)),
  ]);
}

// Only the game camera needs this lighter pair. Leave the shared editor asset
// intact and retain the original soles and open edges where the boot meets the leg.
async function gameBoots(source) {
  if (!MeshoptSimplifier.supported) return source;
  await MeshoptSimplifier.ready;
  const boots = source.clone();
  boots.traverse(part => {
    if (!part.isMesh || part.material.name !== "O6106 Upper") return;
    const { index, attributes } = part.geometry;
    const target = 3200 * 3;
    if (!index || index.count <= target) return;
    const [indices] = MeshoptSimplifier.simplify(index.array, attributes.position.array, 3, target, .003, ["LockBorder"]);
    const geometry = assetScope.own(new BufferGeometry());
    geometry.setIndex(new BufferAttribute(indices, 1));
    for (const [name, attribute] of Object.entries(attributes)) geometry.setAttribute(name, attribute);
    part.geometry = geometry;
  });
  return boots;
}

let localAvatar;
function prepareLocalAvatar(readBytes) {
  return localAvatar ??= import("./character/avatar.js").then(async ({ createCharacter, prepareCharacter }) => {
    const asset = await prepareCharacter(readBytes);
    const boots = await gameBoots(asset.boots).catch(() => asset.boots);
    return { createCharacter, asset: { ...asset, boots } };
  }).catch(error => { localAvatar = undefined; throw error; });
}

// The gallery owns the mesh factory and the decoded wardrobe atlases. Sharing
// this long-lived scope makes each network player reuse the same fitted clothing.
const assetScope = new ResourceScope();
const shadowShape = assetScope.own(new CircleGeometry(0.48, 20)).rotateX(-Math.PI / 2);
const shadowInk = assetScope.own(new MeshBasicMaterial({
  color: 0x40584f, opacity: 0.28, transparent: true, depthWrite: false,
}));

const looks = [
  ["hanfu", "apricot"],
  ["hanfu", "swallow"],
  ["academy", "ribbon"],
  ["ginkgo", "braid"],
];

function modelSettings(id) {
  const settings = defaults(valleyAvatar.controls);
  [settings.outfit, settings.hair] = looks[id % looks.length];
  settings.face = "cel";
  settings.clip = "Idle";
  settings.expression = "auto";
  settings.gaussian = true;
  settings.motionSet = elainaWalkSet;
  return settings;
}

export function traveler(id, { labelLayer, peer = false, appearance } = {}) {
  const scope = new ResourceScope();
  const body = new Group();
  const fittedAvatar = new Group();
  const avatarScale = 1.94 / valleyAvatar.height;
  if (peer) fittedAvatar.scale.setScalar(avatarScale);
  body.add(fittedAvatar);

  const gait = new ValleyLocomotion();
  const airStance = new ValleyFlightStance(id % 2);
  let wasFlying = false;
  const sample = { seconds: (id % 41) * 0.1, dt: 0, reset: true, locomotionPose: gait.pose };
  let specimen, ready, disposed = false;
  function loadModel() {
    if (!peer) return ready ??= prepareLocalAvatar(downloadAsset).then(({ asset, createCharacter }) => {
      if (disposed) return;
      specimen = createCharacter(asset, scope, appearance);
      fittedAvatar.add(specimen.model);
    });
    if (!specimen) {
      specimen = valleyAvatar.mount(
        { scene: fittedAvatar, scope, assetScope, clothProfile: peer ? "peer" : "player", redraw() {} }, 0, 0,
      );
      specimen.apply(modelSettings(id));
      specimen.sample(sample);
      ready = specimen.select();
    }
    return ready;
  }

  const advancePose = (dt, distance, reset = false, strength, groundAt, jumpDt) => {
    reset ||= wasFlying;
    wasFlying = false;
    sample.flying = false;
    shadow.visible = true;
    fittedAvatar.rotation.x *= Math.exp(-dt * 10);
    fittedAvatar.rotation.z *= Math.exp(-dt * 10);
    const motion = gait.update(dt, distance, strength, reset, jumpDt);
    motion.rootX = body.position.x;
    motion.rootY = body.position.y;
    motion.rootZ = body.position.z;
    motion.yaw = body.rotation.y;
    motion.scale = avatarScale;
    motion.groundAt = groundAt;
    sample.dt += dt;
    sample.seconds += dt;
    sample.reset ||= reset;
  };
  const drawPose = () => {
    loadModel();
    gait.pose.reset = sample.reset;
    specimen?.sample(sample);
    sample.reset = false;
    sample.dt = 0;
  };
  const pose = (dt, distance, reset, strength, groundAt, jumpDt) => {
    advancePose(dt, distance, reset, strength, groundAt, jumpDt);
    drawPose();
  };
  function flightPose(dt, flight, immediate = false) {
    const entering = !wasFlying;
    wasFlying = true;
    sample.flying = true;
    shadow.visible = false;
    const motion = gait.update(0, 0, 0, entering);
    airStance.update(dt, sample.seconds + dt, flight, entering);
    fittedAvatar.rotation.x = (.26 * airStance.drive - .16 * airStance.climb - .15 * airStance.brake) * airStance.weight;
    fittedAvatar.rotation.z = .58 * airStance.bank * airStance.weight;
    motion.flight = airStance;
    motion.rootX = body.position.x;
    motion.rootY = body.position.y;
    motion.rootZ = body.position.z;
    motion.yaw = body.rotation.y;
    motion.scale = avatarScale;
    motion.groundAt = undefined;
    sample.reset ||= entering;
    sample.dt += dt;
    sample.seconds += dt;
    if (immediate) drawPose();
  }

  const shadow = new Mesh(shadowShape, shadowInk);
  shadow.position.y = 0.01;
  body.add(shadow);

  const name = document.createElement("span");
  name.className = "name";
  name.dir = "auto";
  const idLabel = String(id);
  name.textContent = name.dataset.player = idLabel;
  let previousName;
  labelLayer?.append(name);
  if (!labelLayer) name.remove();

  return {
    body,
    name,
    setDisplayName(value) {
      if (value === previousName) return;
      previousName = value;
      name.textContent = value ?? idLabel;
    },
    setAppearance(value) {
      if (peer) return;
      appearance = value;
      specimen?.apply(appearance);
    },
    get ready() { return loadModel(); },
    get hasModel() { return !!specimen; },
    pose,
    flightPose,
    advancePose,
    drawPose,
    turnInPlace(target, dt, allowed) {
      const yaw = body.rotation.y;
      const { mode, speed, jump } = gait.pose;
      const angle = specimen?.turnInPlace?.(yaw, target, dt, allowed && !jump, mode === "idle" && speed < .18);
      if (angle === undefined) return false;
      body.rotation.y = angle;
      return true;
    },
    get canJump() { return gait.canJump; },
    get lift() { return gait.pose.lift; },
    movementPace: (strength) => gait.movementPace(strength),
    startJump: (age) => gait.startJump(age),
    locomotion() {
      const { clip, clipTime, footPlacement, motionSet: activeMotionSet, motionStatus } = specimen?.inspect() ?? {};
      return { clip, clipTime, motionSet: activeMotionSet, motionStatus,
        mode: gait.pose.mode, speed: gait.pose.speed, phase: gait.pose.phase,
        distance: gait.distance,
        jump: gait.pose.jump && { ...gait.pose.jump, lift: gait.pose.lift }, jumps: gait.jumps, footPlacement };
    },
    inspect: () => specimen?.inspect(),
    dispose() {
      disposed = true;
      name.remove();
      scope.dispose();
    },
  };
}
