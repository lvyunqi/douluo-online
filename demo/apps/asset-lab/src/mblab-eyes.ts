// SPDX-License-Identifier: AGPL-3.0-only
import { BufferAttribute, MathUtils, type SkinnedMesh } from "three";
import poses from "./assets/mblab/anime-female-eyes.json";

const poseNames = ["relaxed", "blink", "left", "right", "up"] as const;
const fixations = [.18, -.43, .36, -.16];
const fixationDuration = 2.15;
const cycle = fixationDuration * fixations.length;

function blinkPulse(time: number, center: number) {
  return MathUtils.smoothstep(time, center - .075, center) *
    (1 - MathUtils.smoothstep(time, center + .016, center + .14));
}

export function createMblabEyePose(meshes: readonly SkinnedMesh[]) {
  const sparse = poseNames.map(name => new Map(poses[name].map(([id, x, y, z]) => [id, [x, y, z]])));
  const influences: number[][] = [];
  for (const mesh of meshes) {
    const ids = mesh.geometry.getAttribute("_source_vertex");
    let hasEyeMorphs = false;
    const morphs = sparse.map((pose, index) => {
      const values = new Float32Array(ids.count * 3);
      for (let vertex = 0; vertex < ids.count; vertex++) {
        const delta = pose.get(ids.getX(vertex));
        if (!delta) continue;
        values.set(delta, vertex * 3);
        hasEyeMorphs = true;
      }
      const attribute = new BufferAttribute(values, 3);
      attribute.name = poseNames[index];
      return attribute;
    });
    if (!hasEyeMorphs) continue;
    mesh.geometry.morphTargetsRelative = true;
    mesh.geometry.morphAttributes.position = morphs;
    mesh.updateMorphTargets();
    if (mesh.morphTargetInfluences) influences.push(mesh.morphTargetInfluences);
  }

  let blink = 0, gaze = fixations[0];
  return {
    sample(seconds: number, animated: boolean) {
      const time = animated ? seconds % cycle : 0;
      const index = Math.floor(time / fixationDuration);
      const shift = MathUtils.smoothstep(time - index * fixationDuration, fixationDuration - .15, fixationDuration);
      gaze = MathUtils.lerp(fixations[index], fixations[(index + 1) % fixations.length], shift);
      blink = Math.max(blinkPulse(time, 2.22), blinkPulse(time, 6.38));
      const lookingUp = .43 * (1 - blink);
      for (const weights of influences) {
        weights[0] = 1 - blink;
        weights[1] = blink;
        weights[2] = Math.max(0, -gaze) * (1 - blink);
        weights[3] = Math.max(0, gaze) * (1 - blink);
        weights[4] = lookingUp;
      }
    },
    inspect() { return { blink, gaze }; },
  };
}
