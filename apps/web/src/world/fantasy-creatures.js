import { GaussianBatch } from "@worldforge/render-gaussian";
import { DoubleSide, Group, Sphere, Vector3 } from "three";
import { makeEarwing } from "./fantasy/earwing.js";
import { makeCloudRay, makeMoonJelly } from "./fantasy/other-creatures.js";
import { splatShapes } from "./fantasy/splat-shapes.js";

export const FANTASY_CREATURES = {
  earwing: { name: "翔耳松鼠", description: "长耳像翅膀一样拍动，蓬尾随飞行动作摆动。" },
  "moon-jelly": { name: "月铃水母", description: "钟形伞盖在空中收缩舒张，尾下悬着流动的触丝。" },
  "cloud-ray": { name: "云鳐", description: "两侧宽翼起伏，把细长的尾巴拖在风里。" },
};

const builders = { earwing: makeEarwing, "moon-jelly": makeMoonJelly, "cloud-ray": makeCloudRay };

export function createFantasyCreature(kind, scope, { density = 1 } = {}) {
  const blueprint = builders[kind](splatShapes(density));
  const object = new Group();
  object.name = `fantasy-${kind}`;
  const joints = {};
  for (const { id, at } of blueprint.parts) {
    const joint = new Group();
    joint.name = id;
    if (at) joint.position.fromArray(at);
    joints[id] = joint;
  }
  const batches = blueprint.parts.map(({ id, parent, points }) => {
    const batch = scope.own(new GaussianBatch(points, { blend: "alpha" }));
    batch.mesh.material.side = DoubleSide;
    // Use each cloud's center for Three's transparent batch ordering.
    const center = new Vector3();
    for (const { p } of points) {
      center.x += p[0];
      center.y += p[1];
      center.z += p[2];
    }
    center.divideScalar(points.length);
    batch.mesh.geometry.boundingSphere = new Sphere(center, 0);
    const joint = joints[id];
    joint.add(batch.mesh);
    (parent ? joints[parent] : object).add(joint);
    return batch;
  });
  scope.defer(() => object.removeFromParent());

  return {
    object, joints, count: batches.reduce((sum, batch) => sum + batch.count, 0),
    pose(seconds, moving = true) { blueprint.pose(seconds, moving, joints); },
    draw(camera, seconds) {
      for (const batch of batches) batch.update(camera, 0, seconds);
    },
  };
}
