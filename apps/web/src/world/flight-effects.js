import { AdditiveBlending, BufferAttribute, BufferGeometry, LineSegments, LineBasicMaterial, MathUtils, Object3D, Vector3 } from "three";
import { WakeTrail } from "@worldforge/web";
import { wakeDrive, wakeTurn } from "../reference/majo-world/world/broom-wake.js";

const COUNT = 18;
const LIFETIME = .24;
const SIDES = [-1, 1];

export function createFlightEffects(scene, world, mobile) {
  const capacity = mobile ? 24 : 48;
  // Keep the same vortex history and spread on mobile; the flora renderer limits its particle count.
  const wake = new WakeTrail(48, 2.5, 7, 42);
  const sections = Array.from({ length: capacity }, () => ({}));
  const holder = new Object3D();
  const tangent = new Vector3();
  const previous = new Vector3();
  const emitter = { x: 0, y: 0, z: 0, yaw: 0, speed: 0 };
  const airTrail = {
    sections, count: 0, next: 0,
    sample(point, _time, out) { return wake.sample(point.x, point.y, point.z, out); },
  };
  const broom = { holder, airTrail, yawRate: 0, bank: 0 };
  const geometry = new BufferGeometry();
  const positions = new BufferAttribute(new Float32Array(COUNT * 12), 3);
  const colors = new BufferAttribute(new Float32Array(COUNT * 12), 3);
  geometry.setAttribute("position", positions);
  geometry.setAttribute("color", colors);
  const lines = new LineSegments(geometry, new LineBasicMaterial({
    vertexColors: true, transparent: true, opacity: .64, depthWrite: false, blending: AdditiveBlending,
  }));
  lines.frustumCulled = false;
  lines.visible = false;
  scene.add(lines);
  const trail = Array.from({ length: COUNT }, () => ({ x: 0, y: 0, z: 0, time: -Infinity, drive: 0 }));
  const ground = (x, z) => Math.max(world.seaLevel, world.heightAt(x, z));
  let cursor = 0, nextStamp = 0, nextLine = 0, lastHeading = 0, active = false;

  function update(dt, time, player, feet, pose) {
    player.onBroom = holder.visible = !!pose.mode;
    player.state = pose.mode ? "broom" : "ground";
    player.broom = broom;
    player.speed = pose.mode ? pose.speed : 0;
    if (!pose.mode) {
      if (active) clear();
      active = false;
      player.vel.set(0, 0, 0);
      return;
    }
    tangent.set(-Math.cos(pose.course), 0, Math.sin(pose.course));
    holder.position.copy(feet).addScaledVector(tangent, .54);
    holder.position.y += .11;
    holder.rotation.y = Math.atan2(tangent.x, tangent.z);
    player.vel.copy(tangent).multiplyScalar(pose.speed);
    player.vel.y = pose.vy;
    const jumped = active && previous.distanceToSquared(feet) > 18 ** 2;
    if (jumped || time + .5 < nextStamp) clear();
    broom.bank = -pose.bank;
    broom.yawRate = active && !jumped && dt > 0
      ? Math.atan2(Math.sin(lastHeading - pose.heading), Math.cos(lastHeading - pose.heading)) / dt : 0;
    previous.copy(feet);
    lastHeading = pose.heading;
    active = true;
    const x = feet.x - tangent.x * .42, z = feet.z - tangent.z * .42, y = feet.y + .04;
    const drive = Math.max(wakeDrive(pose.speed), .64 * MathUtils.smoothstep(pose.speed, 3, 15));
    if (time >= nextStamp && drive > .025) {
      nextStamp = time + .033;
      const floor = world.heightAt(x, z);
      const clearance = y - Math.max(floor, world.seaLevel);
      if (clearance >= -.3 && clearance < 6.5) {
        const s = sections[airTrail.next];
        Object.assign(s, { x, y, z, time, dx: tangent.x, dz: tangent.z, clearance, drive, speed: pose.speed,
          turn: wakeTurn(broom), gust: 1 + .15 * pose.gust, wet: floor < world.seaLevel - .04,
          bare: world.roadDist(x, z, 3.2) < 3.2, half: Math.max(.12, pose.speed * .023) });
        airTrail.next = (airTrail.next + 1) % capacity;
        airTrail.count = Math.min(capacity, airTrail.count + 1);
      }
      emitter.speed = clearance >= -.3 && clearance < 6.5 ? pose.speed : 0;
    }
    if (airTrail.count) {
      emitter.x = x; emitter.y = y; emitter.z = z;
      emitter.yaw = Math.atan2(tangent.x, -tangent.z);
      if (drive <= .025) emitter.speed = 0;
      wake.update(dt, emitter, ground);
    }
    if (time >= nextLine && pose.gust > .18 && pose.speed > 12) {
      const point = trail[cursor];
      point.x = x; point.y = y + .85; point.z = z; point.time = time;
      point.drive = Math.min(1, pose.gust * 1.5);
      cursor = (cursor + 1) % COUNT;
      nextLine = time + .014;
    }
    let count = 0;
    for (let i = 1; i < COUNT; i++) {
      const a = trail[(cursor + i - 1) % COUNT], b = trail[(cursor + i) % COUNT];
      const alpha = 1 - (time - a.time) / LIFETIME;
      if (alpha <= 0 || b.time - a.time > .12) continue;
      for (const side of SIDES) {
        positions.setXYZ(count, a.x - tangent.z * .13 * side, a.y, a.z + tangent.x * .13 * side);
        positions.setXYZ(count + 1, b.x - tangent.z * .13 * side, b.y, b.z + tangent.x * .13 * side);
        const light = alpha ** 2 * a.drive;
        colors.setXYZ(count, light, light * .76, light * .38);
        colors.setXYZ(count + 1, light, light * .76, light * .38);
        count += 2;
      }
    }
    lines.visible = count > 0;
    if (count) {
      geometry.setDrawRange(0, count);
      positions.needsUpdate = colors.needsUpdate = true;
    }
  }

  function clear() {
    wake.reset();
    airTrail.count = airTrail.next = cursor = nextStamp = nextLine = 0;
    for (const point of trail) point.time = -Infinity;
    lines.visible = false;
  }
  return { update, clear, stats: () => ({ sections: airTrail.count, vortices: wake.size,
    goldTrail: lines.visible ? geometry.drawRange.count / 2 : 0 }) };
}
