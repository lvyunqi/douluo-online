import { CircleGeometry, Group, Mesh, MeshBasicMaterial } from "three";
import { ResourceScope } from "@worldforge/web";
import {
  valleyAvatar,
  prepareAvatar as prepareFace,
  prepareAvatarPaint,
} from "../../../demo/apps/asset-lab/src/avatar";
import { defaults } from "../../../demo/apps/asset-lab/src/contracts";
import { loadValleyClips } from "../../../demo/apps/asset-lab/src/valley-assets";

export function prepareAvatar() {
  return Promise.all([
    prepareFace(), prepareAvatarPaint(assetScope), loadValleyClips(),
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

export function traveler(id, { labelLayer } = {}) {
  const scope = new ResourceScope();
  const body = new Group();
  const fittedAvatar = new Group();
  const avatarScale = 1.94 / valleyAvatar.height;
  fittedAvatar.scale.setScalar(avatarScale);
  body.add(fittedAvatar);

  const settings = defaults(valleyAvatar.controls);
  [settings.outfit, settings.hair] = looks[id % looks.length];
  settings.face = "cel";
  settings.clip = "Idle";
  settings.expression = "auto";
  settings.gaussian = true;

  const specimen = valleyAvatar.mount(
    { scene: fittedAvatar, scope, assetScope, redraw() {} },
    0,
    0,
  );
  specimen.apply(settings);
  const ready = specimen.select();
  const sample = { seconds: (id % 41) * 0.1, dt: 0, reset: true, locomotionDistance: 0 };
  let gaitSpeed = 0;
  let travelDistance = 0;

  const pose = (dt, distance, reset = false) => {
    if (reset) gaitSpeed = travelDistance = 0;
    else if (dt > 0) gaitSpeed += (distance / dt - gaitSpeed) * -Math.expm1(-18 * dt);
    if (!reset) travelDistance += distance;
    const runThreshold = settings.clip === "Run" ? 1.6 : 1.85;
    const clip = gaitSpeed < 0.035 ? "Idle" : gaitSpeed < runThreshold ? "Walk" : "Run";
    if (clip !== settings.clip) {
      settings.clip = clip;
      specimen.apply(settings);
    }
    sample.dt = dt;
    sample.seconds += dt;
    sample.reset ||= reset;
    sample.locomotionDistance = reset ? 0 : distance / avatarScale;
    specimen.sample(sample);
    sample.reset = false;
  };
  pose(0, 0);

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
    ready,
    pose,
    locomotion: () => ({ clip: settings.clip, speed: gaitSpeed, distance: travelDistance }),
    inspect: specimen.inspect,
    dispose() {
      name.remove();
      scope.dispose();
    },
  };
}
