import { Color, MathUtils, Object3D } from 'three';
import { hash2 } from '../../core/util.js';

const TAU = 2 * Math.PI;
const PALETTES = {
  maple: [0xb35e38, 0xd28b42, 0xe7ac5c],
  gold: [0xa3a756, 0xc6a84f, 0xe3c171],
  green: [0x789151, 0xa3a85b, 0xc5af63],
};

const canShed = ({ key, charred, burning, felled }) =>
  !charred && !burning && !felled && /^(broad[1-5]|birch|willow|maple|ginkgo|cherry)/.test(key);

export function createFallingLeaves(G, maximumTrees) {
  const pose = new Object3D();
  const color = new Color();
  const radius = 28;
  let nearby = [];
  let nextSurvey = -Infinity, surveyX = Infinity, surveyZ = Infinity, lastTime = -Infinity;
  let exteriorTrees = () => [];

  function update(mesh, start, time, wind, enabled) {
    if (!enabled) {
      nearby.length = 0;
      nextSurvey = -Infinity;
      return 0;
    }
    const eye = G.camera.position;
    if (time >= nextSurvey || time < lastTime || Math.hypot(eye.x - surveyX, eye.z - surveyZ) > 8) {
      surveyX = eye.x;
      surveyZ = eye.z;
      nextSurvey = time + .6;
      const score = (tree) => (tree.pos.x - eye.x) ** 2 + (tree.pos.z - eye.z) ** 2 +
        (tree.pos.y + tree.crownY * .5 - eye.y) ** 2;
      nearby = [...G.flora.treesNear(eye, radius), ...exteriorTrees(eye, radius)]
        .filter(tree => canShed(tree) && tree.crownY > 2 && score(tree) <= radius ** 2)
        .sort((a, b) => score(a) - score(b)).slice(0, maximumTrees);
    }
    lastTime = time;

    let count = start;
    for (const tree of nearby) {
      if (!canShed(tree)) continue;
      const { x, y, z } = tree.pos;
      const palette = tree.key.startsWith('maple') ? PALETTES.maple :
        /^(ginkgo|birch)/.test(tree.key) ? PALETTES.gold : PALETTES.green;
      const seed = hash2(Math.round(x * 8), Math.round(z * 8)) * 65536;
      for (let slot = 0; slot < 3; slot++) {
        const phase = hash2(seed + 13, slot), fall = hash2(seed + 29, slot);
        const period = 4.6 + 2.7 * fall;
        const cycle = time / period + (slot + phase) / 3;
        const progress = cycle - Math.floor(cycle);
        const fade = MathUtils.smoothstep(progress, .02, .12) * (1 - MathUtils.smoothstep(progress, .78, .98));
        if (fade < .03) continue;
        const angle = TAU * hash2(seed + Math.floor(cycle), slot + 49);
        const age = progress * period;
        const offset = Math.min(4.5, tree.radius * (.40 + phase * .32));
        const height = (tree.crownY + tree.crownRY * (.18 + .30 * fall)) * (1 - progress);
        const sway = .38 * Math.sin(age * 2.7 + angle);
        pose.position.set(x + Math.cos(angle) * offset + wind.x * age * .22 + sway,
          y + .18 + height + .13 * Math.sin(age * 5 + angle),
          z + Math.sin(angle) * offset + wind.z * age * .22 + sway * .6);
        pose.rotation.set(Math.sin(age * 3 + angle) * 1.15, angle + age * .9, age * (2 + fall));
        const size = (.18 + .14 * fall) * fade;
        pose.scale.set(size * .65, size, size);
        pose.updateMatrix();
        mesh.setMatrixAt(count, pose.matrix);
        mesh.setColorAt(count++, color.setHex(palette[Math.min(2, Math.floor(phase * 3))]));
      }
    }
    return count - start;
  }

  return { update, setExteriorTrees: (findTrees) => { exteriorTrees = findTrees; } };
}
