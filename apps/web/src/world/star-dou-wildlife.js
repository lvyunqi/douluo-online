import { SceneSlot } from "@worldforge/web";
import { Frustum, Matrix4, Sphere, Vector3 } from "three";
import { createSplatCreature } from "./fantasy/splat-creature.js";
import { splatShapes } from "./fantasy/splat-shapes.js";
import { makeAzureBullPython } from "./soul-beasts/azure-bull-python.js";
import { makeSoftBonedRabbit } from "./soul-beasts/soft-boned-rabbit.js";
import { makeTitanGiantApe } from "./soul-beasts/titan-giant-ape.js";

const species = {
  "azure-bull-python": makeAzureBullPython,
  "titan-giant-ape": makeTitanGiantApe,
  "soft-boned-rabbit": makeSoftBonedRabbit,
};

// The terrain points are presentation anchors. Creatures here have idle
// animation and do not participate in the combat or replication systems.
export function createStarDouWildlife(scene, world, mobile, sites) {
  const slot = new SceneSlot();
  const projection = new Matrix4();
  const frustum = new Frustum();
  const bounds = new Sphere(new Vector3());
  const drawDistance = mobile ? 96 : 132;
  let active;

  function mount(site, scope) {
    const { x, z, y, kind, scale, yaw } = site;
    const model = createSplatCreature(`soul-beast-${kind}`,
      species[kind](splatShapes(mobile ? 0.43 : 0.76)), scope);
    model.object.position.set(x, y ?? world.baseHeightAt(x, z), z);
    model.object.rotation.y = yaw;
    model.object.scale.setScalar(scale);
    scene.add(model.object);
    active = model;
    scope.defer(() => { active = undefined; });
  }

  return {
    update(feet, camera, seconds) {
      let nearest;
      let distance = (drawDistance + 18) ** 2;
      for (const site of sites) {
        const d = (feet.x - site.x) ** 2 + (feet.z - site.z) ** 2;
        if (d >= distance) continue;
        distance = d;
        nearest = site;
      }
      if (!nearest) {
        if (active) slot.clear();
        return;
      }
      if (distance < drawDistance ** 2 && slot.key !== nearest.kind &&
          Math.abs(feet.y - (nearest.y ?? world.baseHeightAt(nearest.x, nearest.z))) < 55) {
        slot.enter(nearest.kind, (scope) => mount(nearest, scope));
      }
      if (!active) return;
      const position = active.object.position;
      const scale = active.object.scale.x;
      bounds.center.copy(position).y += scale * 0.8;
      bounds.radius = scale * 1.6;
      active.object.visible = slot.key === nearest.kind && distance < drawDistance ** 2 &&
        Math.abs(feet.y - position.y) < 55 &&
        frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
          .intersectsSphere(bounds);
      if (!active.object.visible) return;
      active.pose(seconds);
      active.draw(camera, seconds);
    },
    stats() {
      return active ? { kind: slot.key, splats: active.count, visible: active.object.visible } : null;
    },
  };
}
