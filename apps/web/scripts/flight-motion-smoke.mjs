import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { brotliCompressSync } from "node:zlib";
import { WORLD_X, WORLD_Z } from "../src/world/guest-navigation.js";
import { advanceFlight, BOOST, canLand, LAND, TAKEOFF } from "../src/world/flight-motion.js";
import { FlightSpace } from "../src/world/flight-space.js";
import { GuestPrediction, GuestTrail } from "../src/world/guest-motion.js";

const map = readFileSync(new URL("../../../crates/east-gate/map/flight.bin", import.meta.url));
const space = new FlightSpace(map.buffer.slice(map.byteOffset, map.byteOffset + map.byteLength));
const point = { x: -23700, z: 31400 };
const route = [
  [1, 0, 0, 0, TAKEOFF, 14000],
  [45, 0, 127, 127, BOOST, 0],
  [60, -60, 127, 0, BOOST, 0],
  [140, 0, -127, -127, 0, 0],
  [45, 0, 0, 0, LAND, 0],
];
const checkpoints = [
  [-23700, 31400, 2042, 14000, 14000, 0, 0, 1],
  [-21574, 31762, 3270, 14000, 14000, 0, 2275, 1],
  [-16673, 31349, 3457, 21046, 19991, -4387, 2578, 1],
  [-15262, 30484, 1252, 21772, 21769, -5, 0, 1],
  [-15262, 30484, 1211, 21772, 21769, 0, 0, 0],
];
const prediction = new GuestPrediction({ free: () => true });
prediction.reset(point.x, point.z, 65520);
prediction.flightSpace = space;
const sends = [];
for (const [i, [ticks, turn, throttle, rise, flags, yaw]] of route.entries()) {
  for (let n = 0; n < ticks; n++) {
    const input = { turn, throttle, rise, flags, yaw };
    prediction.step(0, 0, undefined, input, (seq) => { sends.push(seq); return true; });
    advanceFlight(point, space, turn, throttle, rise, flags, yaw);
    if (prediction.pending >= 12) prediction.reconcile(point.x, point.z, sends.at(-1), { ...point.flight });
  }
  const { y, heading, course, bank, speed, mode } = point.flight;
  assert.deepEqual([point.x, point.z, y, heading, course, bank, speed, mode], checkpoints[i]);
  assert.equal(canLand(point, space), i === 0 || i === 3);
  assert.deepEqual(prediction.flight, point.flight);
}
assert.ok(sends.includes(0));
prediction.reconcile(point.x, point.z, sends.at(-1), point.flight);
assert.equal(prediction.pending, 0);
const air = new GuestTrail(), sample = {}, motion = {};
air.push(0, 0, 0, { ...point.flight, mode: 1, y: 2000, heading: 31000 });
air.push(0, 0, 100, { ...point.flight, mode: 1, y: 2300, heading: -31000 });
air.sample(motion, 50, 50, sample);
assert.equal(sample.y, 21.5);
assert.ok(Math.abs(Math.abs(sample.heading) - Math.PI) < 1e-5);
assert.ok(!air.push(220, 0, 200, { ...point.flight, mode: 1, y: 2300 }));
const lake = { x: -26400, z: 31800 };
advanceFlight(lake, space, 0, 0, 0, TAKEOFF, 5236);
for (let i = 0; i < 185; i++) advanceFlight(lake, space, 0, 127, i > 12 ? -127 : 0, BOOST, 0);
assert.ok(space.terrain(lake.x, lake.z) < space.sea);
assert.ok(lake.flight.y >= space.sea + 42 && lake.flight.y <= space.sea + 70,
  "predictive dive reaches and follows the lake surface");
for (let i = 0; i < 40; i++) advanceFlight(lake, space, 0, -127, -127, LAND, 0);
assert.equal(lake.flight.mode, 1, "braking over deep water cannot land");
const border = { x: -23700, z: -15000 };
advanceFlight(border, space, 0, 0, 0, TAKEOFF, 31415);
for (let i = 0; i < 120; i++) advanceFlight(border, space, 0, 127, 127, BOOST, 0);
assert.deepEqual([border.x, border.z, border.flight.y, border.flight.mode], [-23700, -23233, 5050, 1]);

const arrivals = readFileSync(new URL("../../../crates/east-gate/map/arrivals.bin", import.meta.url));
for (let at = 0; at < arrivals.length; at += 8) {
  const spawn = { x: arrivals.readInt32LE(at), z: arrivals.readInt32LE(at + 4) };
  assert.ok(space.contains(spawn.x, spawn.z));
  advanceFlight(spawn, space, 0, 0, 0, TAKEOFF, 0);
  assert.equal(spawn.flight?.mode, 1, `arrival ${at / 8} is flyable`);
}
for (const x of WORLD_X) for (const z of WORLD_Z) {
  assert.ok(space.contains(x, z));
  assert.ok(Number.isFinite(space.terrain(x, z)));
}

for (const [name, x, z, low, over] of [
  ["tree trunk", 724, 6812, 1772, 6000],
  ["boulder", -51059, -4014, 9857, 10400],
  ["dry-stone wall", 17113, -4540, 1541, 1800],
  ["wood fence", 12502, -11384, 1592, 1800],
  ["hay bale", -17206, -10079, 2410, 2600],
]) {
  assert.ok(!space.clear(x, z, low), `Low flight through ${name}`);
  assert.ok(space.clear(x, z, over), `Flight above ${name}`);
}

const high = { x: 3262500, z: 18495000 };
advanceFlight(high, space, 0, 0, 0, TAKEOFF, 0);
for (let i = 0; i < 180; i++) advanceFlight(high, space, 0, 0, 127, 0, 0);
assert.equal(high.flight.y, 92510);
for (let i = 0; i < 200; i++) advanceFlight(high, space, 0, 0, -127, 0, 0);
for (let i = 0; i < 40; i++) advanceFlight(high, space, 0, 0, 0, LAND, 0);
assert.deepEqual([high.flight.y, high.flight.mode], [87181, 0]);

console.log(`Flight replay, continental arrivals, highland landing, lake skim and ack wrap passed. Map ${map.length} B raw, ${brotliCompressSync(map).length} B Brotli.`);
