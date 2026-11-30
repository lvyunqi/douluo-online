import { CircleGeometry, Group, Mesh, MeshBasicMaterial } from "three";
import { ResourceScope } from "@worldforge/web";
import {
  valleyAvatar,
  prepareAvatar as prepareFace,
} from "../../../demo/apps/asset-lab/src/avatar";
import { defaults } from "../../../demo/apps/asset-lab/src/contracts";
import { loadValleyClips } from "../../../demo/apps/asset-lab/src/valley-assets";

export function prepareAvatar() {
  return Promise.all([prepareFace(), loadValleyClips(), import("../../../demo/apps/web/src/avatar/valley-rig")]);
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
  fittedAvatar.scale.setScalar(1.94 / valleyAvatar.height);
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
  const sample = { seconds: (id % 41) * 0.1, dt: 0, reset: true };

  const pose = (dt, speed) => {
    const clip = speed < 0.12 ? "Idle" : speed < 3.7 ? "Walk" : "Run";
    if (clip !== settings.clip) {
      settings.clip = clip;
      specimen.apply(settings);
    }
    sample.dt = dt;
    sample.seconds += dt;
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
    phase: sample.seconds,
    amount: 0,
    velocityX: 0,
    velocityZ: 0,
    last: 0,
    pose,
    inspect: specimen.inspect,
    dispose() {
      name.remove();
      scope.dispose();
    },
  };
}
