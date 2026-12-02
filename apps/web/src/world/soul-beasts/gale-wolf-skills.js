import { SceneSlot } from "@worldforge/web";
import { Group, Vector3 } from "three";
import { createSoulSkillEffect, SOUL_SKILL_EFFECTS } from "../effects/soul-skills.js";
import { GALE_WOLF_ACTIONS } from "./gale-wolf-actions.js";

const skillMotions = {
  "wind-blade": "side-bite", rend: "claw", dash: "shoulder",
  pounce: "pounce", cyclone: "turn-bite",
};

export function createGaleWolfSkills(actor, scope, { density = 1 } = {}) {
  const object = new Group();
  object.name = "gale-wolf-soul-skills";
  actor.object.add(object);
  const slot = new SceneSlot();
  const source = new Vector3(), origin = new Vector3(), target = new Vector3(), spare = new Vector3();
  const anchors = { source: [0, 0, 0], origin: [0, 0, 0], target: [0, 0, 0] };
  let effect, timing, motionDuration, loop = false;
  let style = { color: "#55dce1", intensity: 1 };
  scope.defer(() => {
    try { slot.clear(); }
    finally { object.removeFromParent(); }
  });

  function pawCenter(point) {
    return point.setFromMatrixPosition(actor.joints["left-foreleg-paw"].matrixWorld)
      .add(spare.setFromMatrixPosition(actor.joints["right-foreleg-paw"].matrixWorld)).multiplyScalar(0.5);
  }

  function attachment(kind, point) {
    const { joints } = actor;
    switch (kind) {
      case "wind-blade":
        return point.set(0, -0.138, -0.305).applyMatrix4(joints.head.matrixWorld);
      case "rend":
        return point.set(0, 0, -0.052).applyMatrix4(joints["left-foreleg-paw"].matrixWorld);
      case "dash":
        return point.set(0, -0.11, -0.09).applyMatrix4(joints["thoracic-front"].matrixWorld);
      case "pounce":
        return pawCenter(point);
      case "cyclone":
        return point.setFromMatrixPosition(joints.body.matrixWorld).setY(0.06);
    }
  }

  function locateEffect(kind, seconds) {
    actor.pose(kind === "cyclone" ? 0 : Math.min(seconds.release, motionDuration));
    attachment(kind, origin);
    if (kind === "wind-blade") {
      // Freeze the horizontal aim in model space on the emission frame.
      spare.set(0, 0, -1).transformDirection(actor.joints.head.matrixWorld).setY(0).normalize();
      target.copy(origin).addScaledVector(spare, SOUL_SKILL_EFFECTS["wind-blade"].range);
      target.y = 0.05;
    } else if (kind === "cyclone") {
      target.copy(origin);
    } else {
      actor.pose(Math.min(seconds.impact, motionDuration));
      attachment(kind, target);
      if (kind === "dash" || kind === "pounce") target.y = 0.035;
    }
    origin.toArray(anchors.origin);
    target.toArray(anchors.target);
  }

  return {
    object,
    get count() { return effect?.count ?? 0; },
    get kind() { return slot.key ?? "none"; },
    setSkill(kind = "none", { loop: repeat = false } = {}) {
      if (kind === "none") {
        slot.clear();
        return;
      }
      if (!Object.hasOwn(skillMotions, kind)) throw new RangeError(`Unknown wolf soul skill ${kind}`);
      loop = repeat;
      slot.enter(kind, (skillScope) => {
        const next = createSoulSkillEffect(skillScope, { kind, density, color: style.color });
        next.configure(style);
        object.add(next.object);
        skillScope.defer(() => {
          next.object.removeFromParent();
          effect = undefined;
        });
        const motion = skillMotions[kind];
        timing = SOUL_SKILL_EFFECTS[kind];
        motionDuration = GALE_WOLF_ACTIONS[motion].duration;
        actor.setMotion(motion, { loop: false });
        locateEffect(kind, timing);
        effect = next;
      });
    },
    configure({ color = style.color, intensity = style.intensity } = {}) {
      if (color === style.color && intensity === style.intensity) return;
      if (typeof color !== "string" || !/^#[0-9a-f]{6}$/i.test(color)) throw new RangeError("Invalid effect color");
      if (!Number.isFinite(intensity) || intensity < 0) throw new RangeError("Invalid intensity");
      effect?.configure({ color, intensity });
      style = { color, intensity };
    },
    pose(seconds, moving = true) {
      if (!Number.isFinite(seconds)) throw new TypeError("Expected a finite animation time");
      if (!effect) return actor.pose(seconds, moving);
      const time = loop && seconds >= 0 ? seconds % timing.duration : seconds;
      const motion = actor.pose(Math.max(0, Math.min(time, motionDuration)), moving);
      attachment(slot.key, source).toArray(anchors.source);
      effect.pose(moving ? time : -1, anchors);
      return motion;
    },
    draw(camera) { effect?.draw(camera); },
    inspect() {
      if (!effect) return { kind: "none", visible: false, activeSplats: 0 };
      return {
        ...effect.inspect(), loop,
        source: [...anchors.source], origin: [...anchors.origin], target: [...anchors.target],
      };
    },
  };
}
