import { ResourceScope } from "@worldforge/web";
import {
  BufferGeometry, CylinderGeometry, DoubleSide, DynamicDrawUsage, Float32BufferAttribute,
  Group, Mesh, MeshBasicMaterial, RingGeometry, Vector3,
} from "three";
import { createSoulSkillEffect } from "../effects/soul-skills.js";
import { GALE_WOLF_ACTIONS } from "./gale-wolf-actions.js";
import { createGaleWolfActor } from "./gale-wolf-actor.js";
import { WOLF_MOTIONS, WOLF_SKILLS } from "./wolf-training-skills.js";

const TAU = Math.PI * 2;
const BODY_SCALE = 1.42;
// The arena's decorative floor inlay rises 6.4 cm above its collidable platform.
const ARENA_DECAL_LIFT = 0.085;
const CLIP_DURATION = { alert: 1, walk: 1.6 };
const clamp = (value) => Math.max(0, Math.min(1, value));

function windMaterial(color) {
  return new MeshBasicMaterial({ color, transparent: true, depthWrite: false, side: DoubleSide, toneMapped: false });
}

function dangerMesh(scope) {
  // One geometry for all indicators, rewritten only when the locked path changes.
  const buffer = new Float32BufferAttribute(new Float32Array(64 * 18), 3).setUsage(DynamicDrawUsage);
  const geometry = scope.own(new BufferGeometry());
  geometry.setAttribute("position", buffer);
  const mesh = new Mesh(geometry, scope.own(windMaterial(0xffa16e)));
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  return { buffer, geometry, mesh };
}

function paintDanger(danger, action, from, to) {
  const { buffer, geometry, mesh } = danger;
  const coords = buffer.array;
  let at = 0;
  const dx = to[0] - from[0], dz = to[2] - from[2], dir = Math.atan2(dz, dx);
  const { skill, width } = action;
  function tri(ax, az, bx, bz, cx, cz) {
    coords[at++] = ax; coords[at++] = 0; coords[at++] = az;
    coords[at++] = bx; coords[at++] = 0; coords[at++] = bz;
    coords[at++] = cx; coords[at++] = 0; coords[at++] = cz;
  }
  function fan(x, z, radius, start, radians, steps) {
    for (let i = 0; i < steps; i++) {
      const a = start + radians * i / steps, b = a + radians / steps;
      tri(x, z, x + radius * Math.cos(a), z + radius * Math.sin(a),
        x + radius * Math.cos(b), z + radius * Math.sin(b));
    }
  }
  mesh.position.set(from[0], from[1] + ARENA_DECAL_LIFT, from[2]);
  if (skill === 4 || skill === 10) {
    fan(dx, dz, width, 0, TAU, 40);
  } else if (skill === 7) {
    fan(0, 0, Math.hypot(dx, dz), dir - Math.PI / 3, TAU / 3, 28);
  } else if (skill === 6) {
    let px = 0, pz = 0;
    for (let i = 1; i <= 28; i++) {
      const t = i / 28, reach = 1 - Math.abs(2 * t - 1), bend = 0.23 * Math.sin(t * TAU);
      const x = dx * reach - dz * bend, z = dz * reach + dx * bend;
      const edge = Math.atan2(z - pz, x - px);
      const ox = -Math.sin(edge) * width, oz = Math.cos(edge) * width;
      tri(px + ox, pz + oz, px - ox, pz - oz, x - ox, z - oz);
      tri(px + ox, pz + oz, x - ox, z - oz, x + ox, z + oz);
      px = x; pz = z;
    }
    fan(dx, dz, width, 0, TAU, 8);
  } else if (width > 0) {
    const ox = -Math.sin(dir) * width, oz = Math.cos(dir) * width;
    tri(ox, oz, -ox, -oz, dx - ox, dz - oz);
    tri(ox, oz, dx - ox, dz - oz, dx + ox, dz + oz);
    fan(0, 0, width, dir + Math.PI / 2, Math.PI, 12);
    fan(dx, dz, width, dir - Math.PI / 2, Math.PI, 12);
  }
  buffer.needsUpdate = true;
  geometry.setDrawRange(0, at / 3);
  return at > 0;
}

export function createWolfTrainingPresentation(scene, { mobile = false } = {}) {
  const scope = new ResourceScope();
  const root = new Group();
  root.name = "shrek-gale-wolf-trial";
  const actor = createGaleWolfActor(scope, { density: mobile ? 0.44 : 0.70 });
  actor.object.scale.setScalar(BODY_SCALE);
  const body = new Group();
  body.add(actor.object);
  const danger = dangerMesh(scope);
  const ringGeo = scope.own(new RingGeometry(0.90, 1, 40).rotateX(-Math.PI / 2));
  const ring = (color) => new Mesh(ringGeo, scope.own(windMaterial(color)));
  const focus = ring(0x8df2df);
  const roarGeo = scope.own(new RingGeometry(0.80, 1, 28, 1, Math.PI / 6, TAU / 3).rotateX(-Math.PI / 2));
  const roarWaves = Array.from({ length: 3 }, () => new Mesh(roarGeo, scope.own(windMaterial(0x8bf8ec))));
  const shadow = new Mesh(scope.own(new RingGeometry(0, 1, 24).rotateX(-Math.PI / 2)), scope.own(windMaterial(0x152324)));
  shadow.material.opacity = 0.20;
  const guard = new Mesh(scope.own(new CylinderGeometry(1.38, 1.56, 1.34, 28, 1, true, -Math.PI / 3, TAU / 3)),
    scope.own(windMaterial(0x6cead4)));
  const fxLayer = new Group();
  root.add(shadow, body, fxLayer, danger.mesh, focus, guard, ...roarWaves);
  scene.add(root);
  const effects = new Map();
  const finalPosition = new Vector3();
  const source = [0, 0, 0], origin = [0, 0, 0], target = [0, 0, 0];
  const anchors = { source, origin, target };
  let seen, previousAction, shape = false, phase = 0, yaw = 0, lastAt, hitAt = -Infinity;
  let lastHit, motion, effect, alive = false, seconds = 0, reportedSkill, initialized = false;
  let motionSeconds = 0;

  function prepare(action, map) {
    previousAction = action;
    origin[0] = map.ORIGIN_X - action.z / 100;
    origin[2] = map.ORIGIN_Z + action.x / 100;
    target[0] = map.ORIGIN_X - action.toZ / 100;
    target[2] = map.ORIGIN_Z + action.toX / 100;
    origin[1] = map.combatGround(origin[0], origin[2]);
    target[1] = map.combatGround(target[0], target[2]);
    shape = paintDanger(danger, action, origin, target);
    const skill = WOLF_SKILLS[action.skill];
    if (!skill.effect) return;
    let next = effects.get(action.skill);
    if (!next) {
      const impact = action.impact / 1000;
      const timing = {
        release: skill.flight ? impact : skill.travel ? impact - skill.travel / 30 : impact - 0.15,
        impact: skill.flight ? impact + skill.flight / 30 : impact,
        duration: action.duration / 1000 + (skill.flight ? 0.30 : 0),
      };
      next = createSoulSkillEffect(scope, {
        kind: skill.effect, density: mobile ? 0.26 : 0.45, seed: 731 + action.skill,
        timing, returning: skill.returning, showWarning: false, pulseSpacing: 0.5,
      });
      fxLayer.add(next.object);
      effects.set(action.skill, next);
    }
    return next;
  }

  return {
    update({ state, map, now, receivedAt, playerPosition, reset = false }) {
      const frame = state.wolf;
      seconds = now / 1000;
      const dt = lastAt === undefined ? 0 : Math.min(0.1, Math.max(0, seconds - lastAt));
      lastAt = seconds;
      if (reset) initialized = false;
      alive = state.beastHP > 0;
      root.visible = alive;
      if (!alive) {
        initialized = false;
        seen = frame;
        return;
      }
      const action = frame.action;
      const skill = action && WOLF_SKILLS[action.skill];
      if (seen !== frame) {
        finalPosition.set(map.ORIGIN_X - frame.z / 100, 0, map.ORIGIN_Z + frame.x / 100);
        finalPosition.y = map.combatGround(finalPosition.x, finalPosition.z);
        // Only a newly locked cast rewrites the telegraph and effect anchors.
        const newAction = action && (!previousAction || action.started !== previousAction.started ||
          action.skill !== previousAction.skill || action.motion !== previousAction.motion ||
          action.elapsed < previousAction.elapsed || action.x !== previousAction.x || action.z !== previousAction.z ||
          action.toX !== previousAction.toX || action.toZ !== previousAction.toZ);
        if (!action || newAction) {
          if (effect) effect.object.visible = false;
          effect = action ? prepare(action, map) : undefined;
        }
        previousAction = action;
        if (lastHit !== undefined && state.hit !== lastHit) hitAt = seconds;
        lastHit = state.hit;
        seen = frame;
      }
      const actionTime = action ? Math.min(action.duration, action.elapsed + Math.max(0, now - receivedAt)) / 1000 : 0;
      const impact = action?.impact / 1000;
      const oldX = body.position.x, oldZ = body.position.z;
      if (!initialized) {
        yaw = frame.yaw;
        body.position.copy(finalPosition);
        initialized = true;
      } else {
        const smoothing = 1 - Math.exp(-dt * 20);
        body.position.lerp(finalPosition, smoothing);
        yaw += Math.atan2(Math.sin(frame.yaw - yaw), Math.cos(frame.yaw - yaw)) * smoothing;
      }
      if (skill?.travel) {
        const t = clamp(1 + (actionTime - impact) * 30 / skill.travel);
        body.position.set(origin[0] + (target[0] - origin[0]) * t,
          origin[1] + (target[1] - origin[1]) * t, origin[2] + (target[2] - origin[2]) * t);
      }
      const distance = Math.hypot(body.position.x - oldX, body.position.z - oldZ);
      if (frame.moving && dt > 0) phase += Math.min(distance, dt * 7) * 2.72 / BODY_SCALE;
      body.rotation.y = yaw;
      shadow.position.set(body.position.x, body.position.y + ARENA_DECAL_LIFT - 0.01, body.position.z);
      shadow.scale.set(0.58, 1, 0.96);
      shadow.rotation.y = yaw;
      const hitAge = seconds - hitAt;
      // Skill ids drive hitboxes and effects. Motion ids only select a body pose.
      const actionMotion = action && WOLF_MOTIONS[action.motion];
      const nextMotion = actionMotion ?? (frame.moving ? "walk" : hitAge < 0.60 ? "hit-light" : "alert");
      if (nextMotion !== motion) {
        motion = nextMotion;
        actor.setMotion(motion, { loop: motion === "walk" });
      }
      const clip = GALE_WOLF_ACTIONS[motion];
      const contact = clip?.active[0][0];
      const length = clip?.duration ?? CLIP_DURATION[motion] ?? 1;
      motionSeconds = action && contact
        ? actionTime < impact ? contact * actionTime / impact
          : contact + (length - contact) * clamp((actionTime - impact) / (action.duration / 1000 - impact))
        : motion === "walk" ? phase : motion === "hit-light" ? Math.max(0, hitAge * 1.9) : seconds;
      actor.pose(motionSeconds);
      const clipPosition = actor.joints.body.position;
      if (skill?.travel) actor.object.position.set(-clipPosition.x * BODY_SCALE, 0, -clipPosition.z * BODY_SCALE);
      else actor.object.position.set(0, 0, 0);

      const after = actionTime - impact;
      const telegraph = skill && shape && (after < 0 ||
        action.skill === 10 && after < 1.10 || skill.flight && after < skill.flight / 30);
      danger.mesh.visible = !!telegraph;
      if (telegraph) {
        const progress = clamp(actionTime / impact);
        danger.mesh.material.opacity = after < 0 ? 0.12 + 0.31 * progress ** 2 : 0.15;
      }
      guard.visible = frame.shield > 0 || action?.skill === 8;
      if (guard.visible) {
        guard.position.set(body.position.x, body.position.y + 0.72, body.position.z);
        guard.rotation.y = yaw + Math.PI;
        guard.material.opacity = frame.shield > 0 ? 0.18 + 0.35 * frame.shield : 0.12 * clamp(actionTime / impact);
      }
      const victim = frame.marked && playerPosition?.(frame.marked);
      focus.visible = !!victim || action?.skill === 9;
      if (focus.visible) {
        focus.position.set(victim?.x ?? target[0], (victim?.y ?? target[1]) + 0.08, victim?.z ?? target[2]);
        focus.material.opacity = 0.38 + 0.34 * Math.sin(seconds * 11) ** 2;
      }
      for (let i = 0; i < roarWaves.length; i++) {
        const wave = roarWaves[i], p = (after - i * 0.07) / 0.38;
        wave.visible = action?.skill === 7 && p >= 0 && p < 1;
        if (wave.visible) {
          wave.position.set(origin[0], origin[1] + 0.075 * (i + 1), origin[2]);
          wave.rotation.y = Math.atan2(origin[0] - target[0], origin[2] - target[2]);
          wave.scale.setScalar(0.55 + (Math.hypot(target[0] - origin[0], target[2] - origin[2]) - 0.55) * p);
          wave.material.opacity = (1 - p) * (0.58 - i * 0.09);
        }
      }

      if (effect) {
        // FX are in world metres. The animated muzzle sits above the planar path.
        source[0] = origin[0];
        source[1] = origin[1] + 0.82;
        source[2] = origin[2];
        effect.object.visible = true;
        effect.pose(actionTime, anchors);
      }
      reportedSkill = action?.skill;
    },
    draw(camera) {
      if (!alive) return;
      actor.draw(camera, motionSeconds);
      effect?.draw(camera);
    },
    inspect() {
      return { visible: alive, position: body.position.toArray(), motion, skill: reportedSkill,
        splats: actor.count, warning: danger.mesh.visible && alive, guard: guard.visible && alive,
        roar: alive && roarWaves.some((wave) => wave.visible), marked: alive && focus.visible,
        effect: effect?.inspect() };
    },
    dispose() {
      root.removeFromParent();
      scope.dispose();
    },
  };
}
