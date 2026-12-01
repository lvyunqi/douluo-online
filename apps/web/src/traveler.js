import { CircleGeometry, Group, Mesh, MeshBasicMaterial } from "three";
import { ResourceScope } from "@worldforge/web";
import {
  valleyAvatar,
  prepareAvatar as prepareFace,
  prepareAvatarPaint,
} from "../../../demo/apps/asset-lab/src/avatar";
import { defaults } from "../../../demo/apps/asset-lab/src/contracts";
import { elainaMotion } from "../../../demo/apps/asset-lab/src/elaina-assets";
import { loadValleyClips } from "../../../demo/apps/asset-lab/src/valley-assets";
import { ValleyLocomotion } from "../../../demo/apps/web/src/avatar/valley-gait";
import { downloadAsset } from "./world/asset-download.js";

export function prepareAvatar(onRetry, preloadElaina) {
  const valley = loadValleyClips((url) => downloadAsset(url, onRetry));
  if (preloadElaina) void valley.then((asset) => elainaMotion.load(asset, downloadAsset)).catch(() => {});
  return Promise.all([
    prepareFace(), prepareAvatarPaint(assetScope), valley,
    import("../../../demo/apps/web/src/avatar/valley-rig"),
  ]);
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

export function traveler(id, { labelLayer, peer = false, motionSet = "elaina" } = {}) {
  const scope = new ResourceScope();
  const body = new Group();
  const fittedAvatar = new Group();
  const avatarScale = 1.94 / valleyAvatar.height;
  fittedAvatar.scale.setScalar(avatarScale);
  body.add(fittedAvatar);

  const gait = new ValleyLocomotion();
  const sample = { seconds: (id % 41) * 0.1, dt: 0, reset: true, locomotionPose: gait.pose };
  let specimen, ready, settings;
  function loadModel() {
    if (!specimen) {
      settings = defaults(valleyAvatar.controls);
      [settings.outfit, settings.hair] = looks[id % looks.length];
      settings.face = "cel";
      settings.clip = "Idle";
      settings.expression = "auto";
      settings.gaussian = true;
      settings.motionSet = motionSet;
      specimen = valleyAvatar.mount(
        { scene: fittedAvatar, scope, assetScope, clothProfile: peer ? "peer" : "player", redraw() {} }, 0, 0,
      );
      specimen.apply(settings);
      specimen.sample(sample);
      ready = specimen.select();
    }
    return ready;
  }

  const advancePose = (dt, distance, reset = false, strength, groundAt, jumpDt) => {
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
    specimen.sample(sample);
    sample.reset = false;
    sample.dt = 0;
  };
  const pose = (dt, distance, reset, strength, groundAt, jumpDt) => {
    advancePose(dt, distance, reset, strength, groundAt, jumpDt);
    drawPose();
  };

  const shadow = new Mesh(shadowShape, shadowInk);
  shadow.position.y = 0.01;
  body.add(shadow);

  const name = document.createElement("span");
  name.className = "name";
  name.textContent = String(id);
  name.dataset.player = String(id);
  labelLayer?.append(name);
  if (!labelLayer) name.remove();

  return {
    body,
    name,
    get ready() { return loadModel(); },
    get hasModel() { return !!specimen; },
    pose,
    advancePose,
    drawPose,
    setMotionSet(value) {
      if (value === motionSet) return;
      motionSet = value;
      if (specimen) {
        settings.motionSet = value;
        specimen.apply(settings, { motionSet: value });
      }
    },
    get canJump() { return gait.canJump; },
    get lift() { return gait.pose.lift; },
    movementPace: (strength) => gait.movementPace(strength),
    startJump: (age) => gait.startJump(age),
    locomotion() {
      const { clip, clipTime, footPlacement, motionSet: activeMotionSet, motionStatus } = specimen?.inspect() ?? {};
      return { clip, clipTime, motionSet: activeMotionSet, preferredMotionSet: motionSet, motionStatus,
        mode: gait.pose.mode, speed: gait.pose.speed, phase: gait.pose.phase,
        distance: gait.distance,
        jump: gait.pose.jump && { ...gait.pose.jump, lift: gait.pose.lift }, jumps: gait.jumps, footPlacement };
    },
    inspect: () => specimen?.inspect(),
    dispose() {
      name.remove();
      scope.dispose();
    },
  };
}
