import { AnimationClip, AnimationMixer, LoopOnce, MathUtils } from "three";
import { wrap } from "../world/flight-motion.js";

const loops = ["idle", "walk", "run", "walkArcLeft", "walkArcRight"];
// Skip long setup and recovery holds in the FBX clips. Movement itself stays input-driven.
const transitions = {
  walkStart: { offset: .42, duration: .88 },
  walkStop: { offset: .08, duration: .68 },
  walkRestart: { offset: 2.03, duration: .88 },
  runStop: { offset: .16, end: 1.43, duration: .62 },
};
const turns = ["turnLeft", "turnRight"];
const minPivotAngle = Math.PI / 3;
const stepWeight = (age, duration) => MathUtils.smoothstep(age, 0, .09) *
  (1 - MathUtils.smoothstep(age, duration - .16, duration));

// The MB-Lab rig is symmetric about X. Reflect the local rotations and exchange
// the paired joints once so the mixer can blend both arcs like ordinary clips.
function mirrorArc(track) {
  const mirrored = track.clone();
  mirrored.name = track.name.replace(/_([LR])\./, (_, side) => side === "L" ? "_R." : "_L.");
  const values = mirrored.values;
  if (track.name.endsWith(".quaternion")) {
    for (let i = 0; i < values.length; i += 4) {
      values[i + 1] *= -1;
      values[i + 2] *= -1;
    }
  } else if (track.name.endsWith(".position")) {
    for (let i = 0; i < values.length; i += 3) values[i] *= -1;
  }
  return mirrored;
}

export function createCharacterGroundMotion(model, clips, scope) {
  const mixer = new AnimationMixer(model);
  const actions = new Map([...loops, ...Object.keys(transitions), ...turns].map(name => {
    const mirror = name === "walkArcRight";
    const source = clips.find(clip => clip.name === (mirror ? "walkArcLeft" : name));
    if (!source) throw new Error(`缺少角色动作 ${name}`);
    const heading = source.tracks.find(track => track.name === "heading.position");
    if (turns.includes(name) && !heading) throw new Error(`缺少转向轨道 ${name}`);
    const tracks = source.tracks.filter(track => track !== heading);
    const clip = new AnimationClip(name, source.duration, mirror ? tracks.map(mirrorArc) : tracks);
    const action = mixer.clipAction(clip).setLoop(LoopOnce, 1).play();
    action.paused = true;
    action.setEffectiveWeight(0);
    return [name, {
      duration: clip.duration, action, weight: 0,
      heading: heading?.createInterpolant(), angle: heading?.values.at(-3),
    }];
  }));
  scope.defer(() => { mixer.stopAllAction(); mixer.uncacheRoot(model); });
  let pivot, shot, previousYaw, arc = 0, previousMode = "idle";

  function turnInPlace(yaw, target, dt, allowed, canStart) {
    if (!allowed || (pivot && (pivot.age >= pivot.duration ||
      (target !== undefined && Math.abs(wrap(target - pivot.target)) > Math.PI / 4)))) pivot = undefined;
    if (!allowed) return;

    const angle = target === undefined ? 0 : wrap(target - yaw);
    if (!pivot && canStart && Math.abs(angle) >= minPivotAngle) {
      const name = angle > 0 ? "turnLeft" : "turnRight";
      const source = actions.get(name);
      pivot = { name, start: yaw, target, angle, age: 0,
        duration: source.duration * (.43 + .22 * Math.abs(angle) / Math.PI) };
      shot = undefined;
    }
    if (!pivot) return;
    const source = actions.get(pivot.name);
    pivot.age = Math.min(pivot.duration, pivot.age + dt);
    const time = pivot.age / pivot.duration * source.duration;
    const progress = source.heading.evaluate(time)[0] / source.angle;
    return pivot.start + pivot.angle * progress;
  }

  function sample({ seconds, dt, reset, pose, airborne }) {
    const mode = pose?.mode ?? "idle";
    const modeChanged = mode !== previousMode;
    const yaw = pose?.yaw;
    const leftSpeed = dt > 0 && yaw !== undefined && previousYaw !== undefined ? wrap(yaw - previousYaw) / dt : 0;
    previousYaw = yaw;
    if (reset || airborne) {
      pivot = shot = undefined;
      arc = 0;
    } else if (pivot) {
      arc = 0;
    } else if (modeChanged) {
      const name = mode === "idle" ? (previousMode === "run" ? "runStop" : "walkStop")
        : mode === "walk" && previousMode === "idle" ? (shot?.name === "walkStop" ? "walkRestart" : "walkStart")
        : undefined;
      shot = name ? { name, age: 0 } : undefined;
    }
    if (shot) {
      shot.age += dt;
      if (shot.age >= transitions[shot.name].duration) shot = undefined;
    }
    previousMode = mode;

    const arcTarget = !reset && !airborne && !pivot && mode === "walk"
      ? Math.sign(leftSpeed) * MathUtils.smoothstep(Math.abs(leftSpeed), .30, 1.5) : 0;
    arc = MathUtils.damp(arc, arcTarget, Math.abs(arcTarget) > Math.abs(arc) ? 24 : 6, dt);
    const movement = pose?.blend ?? 0;
    const run = pose?.runBlend ?? 0;
    const walk = movement * (1 - run);
    const base = [
      1 - movement, walk * (1 - Math.abs(arc)), movement * run,
      walk * Math.max(0, arc), walk * Math.max(0, -arc),
    ];
    const active = pivot ?? shot;
    const timing = shot && transitions[shot.name];
    const duration = pivot?.duration ?? timing?.duration;
    const weight = active ? stepWeight(active.age, duration) : 0;
    let strongest = actions.get("idle");
    let clip = "idle";
    for (const [name, entry] of actions) {
      const loop = loops.indexOf(name);
      let target = 0;
      if (loop >= 0) {
        // A mirrored stride starts on the other foot. Keep the planted foot in phase.
        let phase = pose?.phase ?? 0;
        if (name === "walkArcRight") phase = (phase + .5) % 1;
        entry.action.time = loop ? phase * entry.duration : seconds % entry.duration;
        target = base[loop] * (1 - weight);
      } else if (name === active?.name) {
        const fraction = active.age / duration;
        const offset = timing?.offset ?? 0;
        entry.action.time = MathUtils.lerp(offset, timing?.end ?? entry.duration, fraction);
        target = weight;
      }
      entry.weight = reset ? target : MathUtils.damp(entry.weight, target, 34, dt);
      if (target === 0 && entry.weight < .0001) entry.weight = 0;
      entry.action.setEffectiveWeight(entry.weight);
      if (entry.weight > strongest.weight) {
        strongest = entry;
        clip = name;
      }
    }
    mixer.update(0);
    return { clip, clipTime: strongest.action.time };
  }
  return { sample, turnInPlace };
}
