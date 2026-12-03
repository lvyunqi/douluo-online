import assert from "node:assert/strict";
import { createVisualRandom } from "@worldforge/web";
import { Matrix4, Scene, Vector3 } from "three";
import { createFlightEffects } from "../src/world/flight-effects.js";
import { createSlipstream } from "../src/reference/majo-world/world/flora/slipstream.js";

const ground = 12;
const quantile = (values, p) => values.toSorted((a, b) => a - b)[Math.floor((values.length - 1) * p)];

function sampleWake(mobile, speed) {
  const random = Math.random;
  Math.random = createVisualRandom(53);
  try {
    const scene = new Scene();
    const world = { seaLevel: 0, heightAt: () => ground, roadDist: () => 100, riverDist: () => 28, isReserved: () => false };
    const player = { pos: new Vector3(), vel: new Vector3() };
    const noise = { width: 1, height: 1, data: new Uint8Array([175, 147, 168, 255]) };
    const game = { scene, world, player, time: { t: 0 }, quality: { mobile, name: "low" }, terrain: { noiseTexture: { image: noise } } };
    const flight = createFlightEffects(scene, world, mobile);
    const wake = createSlipstream(game);
    const dt = 1 / 60;
    const wind = new Vector3();
    const motion = { mode: 1, course: Math.PI, heading: Math.PI, speed, bank: 0, vy: 0, gust: 0 };
    for (let tick = 1; tick <= 72; tick++) {
      game.time.t = tick * dt;
      player.pos.set(240 + game.time.t * speed, ground + .43, 260);
      flight.update(dt, game.time.t, player, player.pos, motion);
      wake.update(dt, wind);
    }
    const frame = new Matrix4();
    const flakes = Array.from({ length: wake.mesh.count }, (_, index) => {
      wake.mesh.getMatrixAt(index, frame);
      const m = frame.elements;
      return {
        behind: player.pos.x - m[12], side: m[14] - player.pos.z, height: m[13] - ground,
        size: Math.max(Math.hypot(m[0], m[1], m[2]), Math.hypot(m[4], m[5], m[6]), Math.hypot(m[8], m[9], m[10])),
      };
    });
    const spread = (from, to) => quantile(flakes.filter(p => p.behind >= from && p.behind < to).map(p => Math.abs(p.side)), .75);
    return {
      count: flakes.length, vortices: flight.stats().vortices,
      near: spread(0, 2), far: spread(2, 5),
      height: quantile(flakes.map(p => p.height), .75), size: quantile(flakes.map(p => p.size), .75),
      left: flakes.filter(p => p.side < -1).length, right: flakes.filter(p => p.side > 1).length,
    };
  } finally {
    Math.random = random;
  }
}

for (const speed of [12, 24]) {
  const desktop = sampleWake(false, speed);
  const phone = sampleWake(true, speed);
  assert.ok(phone.count > 0 && phone.count <= 140 && phone.count < desktop.count);
  assert.equal(phone.vortices, desktop.vortices, "phones keep the desktop vortex history");
  assert.ok(Math.min(phone.left, phone.right) > phone.count / 4, "both sides of the wake survive at speed");
  for (const key of ["near", "far", "height", "size"]) {
    const ratio = phone[key] / desktop[key];
    assert.ok(ratio > .8 && ratio < 1.25, `mobile ${key} should match desktop at ${speed} m/s: ${ratio}`);
  }
  if (speed === 12) assert.ok(phone.far > phone.near * 1.1, "the cruising wake opens behind the player");
  console.log(JSON.stringify({ speed, desktop, phone }));
}
