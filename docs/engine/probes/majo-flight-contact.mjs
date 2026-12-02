// Run against an installed upstream checkout. Each scenario starts in a fresh process.
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const [checkout, scenario] = process.argv.slice(2);
if (!checkout || !["fly", "drop"].includes(scenario)) {
  throw new Error("Usage: node majo-flight-contact.mjs <majo-checkout> fly|drop");
}
const upstream = (path) => import(pathToFileURL(resolve(checkout, path)).href);
const { G } = await upstream("src/core/game.js");
const { physicsSystem } = await upstream("src/physics/physics.js");
const { createBroom } = await upstream("src/player/broom.js");
const { makeProp, flushBreaks, S } = await upstream("src/props/prop.js");
const { Group, Scene, Vector3 } = G.THREE;

const floor = 8;
const dt = 1 / 60;
G.scene = new Scene();
G.mode = "play";
G.cam = { yaw: Math.PI, pitch: -0.2 };
G.world = {
  colliders: [], platforms: [], heightAt: () => floor, groundAt: () => floor,
  seaLevel: 0, ceilingAt: () => Infinity, isWater: () => false, isReserved: () => false,
  resolveCollisions() {}, normalAt: (_x, _z, out) => out.set(0, 1, 0),
};
await physicsSystem.init(G);
const rider = {
  pos: new Vector3(0, floor + 0.42, -20), vel: new Vector3(),
  yaw: 0, speed: 0, grounded: false, mana: 1000,
};
G.player = rider;
const broom = createBroom(rider, { tilt: new Group(), rig: { play() {} } });
rider.broom = broom;
G.physics.addCharacter({ getPos: () => rider.pos, radius: 0.4, height: 1.6, owner: rider });
const jar = makeProp("water_jar", new Vector3(0, floor + 0.56, 0), { rot: 0 });
const impacts = [];
let breaks = 0;
G.events.on("physics:impact", ({ body, surface, speed, relSpeed }) => {
  if (body.owner === jar) impacts.push({ surface, speed, relSpeed });
});
G.events.on("prop:broken", () => breaks++);

function tick() {
  G.time.t += dt;
  S.t = G.time.t;
  G.env.focus.copy(rider.pos);
  physicsSystem.update(dt);
  flushBreaks();
}
for (let i = 0; i < 120; i++) tick();
if (scenario === "fly") {
  broom.mount();
  broom.appear = broom.gust = 1;
  broom.vy = 0;
  broom.speed = 26;
  const input = { mx: 0, my: 1, up: false, down: false, boost: true };
  for (let i = 0; i < 120; i++) {
    broom.fly(dt, input);
    tick();
  }
  assert.ok(rider.pos.z > jar.pos.z);
  assert.equal(jar.hp, jar.maxHp);
} else {
  jar.body.setPosition(new Vector3(0, floor + 12, 0));
  for (let i = 0; i < 240; i++) tick();
}
assert.deepEqual(G.errors, []);
assert.equal(jar.broken, scenario === "drop");
assert.equal(breaks, Number(jar.broken));
console.log(JSON.stringify({ scenario, hp: jar.hp, breaks, impacts }));
