import { ResourceScope } from "@worldforge/web";
import { DoubleSide, Group, Mesh, MeshBasicMaterial, RingGeometry } from "three";
import { createWildlifeModels } from "./wildlife-models.js";

export const trialName = "风纹灵兔";

export function createTrialPresentation(scene) {
  const scope = new ResourceScope();
  const root = new Group();
  root.name = "combat-trial";
  const beast = createWildlifeModels(scope)("rabbit", 1);
  beast.object.scale.setScalar(3.4);
  const geometry = scope.own(new RingGeometry(.94, 1, 56).rotateX(-Math.PI / 2));
  const ring = (color) => new Mesh(geometry, scope.own(new MeshBasicMaterial({
    color, transparent: true, depthWrite: false, side: DoubleSide, toneMapped: false,
  })));
  const outline = ring(0xffad76), wave = ring(0xffdcab), impact = ring(0xa9f4dd);
  root.add(beast.object, outline, wave, impact);
  scene.add(root);
  root.visible = false;
  let warningEnd = 0, warningStart = 0, hitAt = -Infinity, lastHit;

  return {
    update({ state, x, z, radius, ground, now }) {
      root.visible = !!state;
      if (!state) {
        lastHit = undefined;
        warningEnd = 0;
        hitAt = -Infinity;
        return;
      }
      if (lastHit !== undefined && state.hit !== lastHit) {
        hitAt = now;
        impact.material.color.setHex(state.hit & 1 ? 0xa9f4dd : 0xffedbf);
      }
      lastHit = state.hit;
      if (!state.warning) warningStart = warningEnd = 0;
      else if (!warningEnd) {
        warningStart = now;
        warningEnd = now + state.warning;
      }
      const alive = state.beastHP > 0;
      const warning = alive && warningEnd !== 0;
      const t = warning ? Math.min(1, (now - warningStart) / Math.max(1, warningEnd - warningStart)) : 0;
      const hit = (now - hitAt) / 370;
      if (root.position.x !== x || root.position.z !== z) root.position.set(x, ground(x, z), z);
      beast.object.visible = alive;
      beast.object.position.y = warning ? Math.sin(Math.PI * t) * .45 : 0;
      beast.object.rotation.z = hit < 1 ? Math.sin(Math.PI * hit) * -.22 : 0;
      if (alive) beast.pose(now / 1000, warning);
      outline.visible = wave.visible = warning;
      outline.scale.set(radius, 1, radius);
      outline.position.y = .08;
      outline.material.opacity = .65 + t * .27;
      const spread = radius * Math.max(.08, t);
      wave.scale.set(spread, 1, spread);
      wave.position.y = .095;
      wave.material.opacity = .5 + t * .35;
      impact.visible = hit < 1;
      if (impact.visible) {
        const glow = .5 + (state.hit & 1 ? 2.4 : 1.4) * hit;
        impact.position.y = .5;
        impact.scale.set(glow, 1, glow);
        impact.material.opacity = (1 - hit) * .85;
      }
    },
    inspect() {
      return {
        visible: root.visible, beast: root.visible && beast.object.visible,
        warning: root.visible && outline.visible, impact: root.visible && impact.visible,
        position: root.position.toArray(),
      };
    },
    dispose() {
      root.removeFromParent();
      scope.dispose();
    },
  };
}
