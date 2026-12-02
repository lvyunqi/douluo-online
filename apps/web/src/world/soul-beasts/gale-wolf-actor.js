import { splatShapes } from "../fantasy/splat-shapes.js";
import { makeGaleWolf } from "./gale-wolf.js";
import { createGaleWolfRig } from "./gale-wolf-rig.js";
import { createGaleWolfSkills } from "./gale-wolf-skills.js";
import { createGaleWolfWind } from "./gale-wolf-wind.js";

export function createGaleWolfActor(scope, { density = 1 } = {}) {
  const actor = createGaleWolfRig(makeGaleWolf(splatShapes(density)), scope);
  const wind = createGaleWolfWind(scope, { density });
  actor.windAnchor.add(wind.object);
  const skills = createGaleWolfSkills(actor, scope, { density });
  let defaultMotion = "walk", defaultLoop = false;
  return {
    ...actor,
    get count() { return actor.count + wind.count + skills.count; },
    setMotion(motion, options) {
      actor.setMotion(motion, options);
      skills.setSkill("none");
      defaultMotion = motion;
      defaultLoop = !!options?.loop;
    },
    setSoulSkill(kind = "none", options) {
      skills.setSkill(kind, options);
      if (kind === "none") actor.setMotion(defaultMotion, { loop: defaultLoop });
    },
    configureSoulSkill: skills.configure,
    inspect() { return { ...actor.inspect(), soulSkill: skills.inspect() }; },
    pose(seconds, moving = true) {
      const motion = skills.pose(seconds, moving);
      wind.pose(seconds, motion !== "rest");
    },
    draw(camera, seconds) {
      actor.draw(camera, seconds);
      wind.draw(camera);
      skills.draw(camera);
    },
  };
}
