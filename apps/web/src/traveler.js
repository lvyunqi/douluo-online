import { CircleGeometry, Group, Mesh, MeshBasicMaterial } from "three";
import { ResourceScope } from "@worldforge/web";
import {
  valleyAvatar,
  prepareAvatar,
} from "../../../demo/apps/asset-lab/src/avatar";
import { defaults } from "../../../demo/apps/asset-lab/src/contracts";

export { prepareAvatar };

// The gallery owns the mesh factory and the decoded wardrobe atlases. Sharing
// this long-lived scope makes each network player reuse the same fitted clothing.
const assetScope = new ResourceScope();

const looks = [
  ["hanfu", "apricot"],
  ["hanfu", "swallow"],
  ["academy", "ribbon"],
  ["ginkgo", "braid"],
];

export function traveler(id, { shadowShape, shadowInk, labelLayer } = {}) {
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
  specimen.select();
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

  if (!shadowShape) {
    shadowShape = new CircleGeometry(0.48, 20);
    shadowShape.rotateX(-Math.PI / 2);
    shadowInk = new MeshBasicMaterial({
      color: 0x40584f,
      opacity: 0.28,
      transparent: true,
      depthWrite: false,
    });
  }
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
