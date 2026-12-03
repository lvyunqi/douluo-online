import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { brotliCompressSync } from "node:zlib";
import { WORLD_X, WORLD_Z } from "../src/world/guest-navigation.js";
import { advanceFlight, BOOST, canLand, LAND, TAKEOFF } from "../src/world/flight-motion.js";
import { FLIGHT_BODY_HEIGHT, FLIGHT_BODY_RADIUS, FLIGHT_MOVE_BLOCKED, FLIGHT_MOVE_CLEAR, FLIGHT_MOVE_SLID, FlightSpace } from "../src/world/flight-space.js";
import { GuestPrediction, GuestTrail } from "../src/world/guest-motion.js";

const map = readFileSync(new URL("../../../crates/east-gate/map/flight.bin", import.meta.url));
const space = new FlightSpace(map.buffer.slice(map.byteOffset, map.byteOffset + map.byteLength));
const tiandouHouse = space.cells.get(Math.floor(-5289400 / 1600) * 65536 + Math.floor(5447750 / 1600))
  ?.find((shape) => shape.x === -5289400 && shape.z === 5447750);
assert.ok(tiandouHouse, "the representative Tiandou house collider should be present");
assert.deepEqual([tiandouHouse.hx, tiandouHouse.hz], [315, 340],
  "flight collision must use the house footprint without the decorative roof-eave margin");

function wallSpace() {
  const testSpace = Object.create(FlightSpace.prototype);
  const wall = { x: 0, z: 1000, hx: 300, hz: 80, cos: 1, sin: 0, low: -1000, high: 40000 };
  testSpace.cells = new Map();
  testSpace.contains = () => true;
  const extent = Math.hypot(wall.hx, wall.hz) + FLIGHT_BODY_RADIUS + 50;
  for (let i = Math.floor((wall.x - extent) / 1600); i <= Math.floor((wall.x + extent) / 1600); i++) {
    for (let j = Math.floor((wall.z - extent) / 1600); j <= Math.floor((wall.z + extent) / 1600); j++) {
      testSpace.cells.set(i * 65536 + j, [wall]);
    }
  }
  testSpace.clear = (x, z, y) => {
    if (y >= wall.high || y + FLIGHT_BODY_HEIGHT <= wall.low) return true;
    const ox = x - wall.x, oz = z - wall.z;
    const u = Math.max(0, Math.abs(ox * wall.cos - oz * wall.sin) - wall.hx);
    const v = Math.max(0, Math.abs(ox * wall.sin + oz * wall.cos) - wall.hz);
    return u * u + v * v >= FLIGHT_BODY_RADIUS * FLIGHT_BODY_RADIUS;
  };
  testSpace.surface = () => 0;
  testSpace.launch = () => 0;
  testSpace.sea = 0;
  return testSpace;
}

{
  const testSpace = wallSpace();
  const out = new Float64Array(4);
  const result = testSpace.resolveMove(out, 0, 780, 70, 220, 2000, 2000);
  assert.equal(result, FLIGHT_MOVE_SLID, "a glancing flight collision should slide along the wall");
  assert.ok(out[0] > 60 && out[1] > 880 && out[1] < 930);
  assert.ok(testSpace.clear(out[0], out[1], 2000));
  const headOn = testSpace.resolveMove(out, out[0], out[1], 0, 200, 2000, 2000);
  assert.equal(headOn, FLIGHT_MOVE_BLOCKED, "a head-on impact should stop at the wall");
  assert.ok(out[1] > 800 && out[1] < 930);

  const aircraft = {
    x: 0,
    z: 0,
    flight: { mode: 1, y: 2000, heading: 0, course: 0, bank: 0, speed: 2900, vy: 0, gust: 0 },
  };
  for (let i = 0; i < 20; i++) advanceFlight(aircraft, testSpace, 0, 127, 0, 0, 0);
  assert.ok(aircraft.z > 850 && aircraft.z < 930, "the head-on approach should stop safely at the wall");
  assert.ok(aircraft.flight.speed > 1000, "a brief impact should preserve enough speed to steer away");
  for (let i = 0; i < 80; i++) advanceFlight(aircraft, testSpace, -127, 127, 0, 0, 0);
  assert.ok(aircraft.x > 500, "steering should carry the aircraft around a short wall after impact");
  assert.ok(testSpace.clear(aircraft.x, aircraft.z, aircraft.flight.y));
}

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
  ["dry-stone wall", 14637, 2875, 2228, 2368],
  ["wood fence", 12502, -11384, 1592, 1800],
  ["hay bale", -17206, -10079, 2410, 2600],
]) {
  assert.ok(!space.clear(x, z, low), `Low flight through ${name}`);
  assert.ok(space.clear(x, z, over), `Flight above ${name}`);
}
assert.ok(space.clear(724 + 65, 6812, 1772), "flight should pass close to the tree trunk without an oversized body margin");
assert.ok(!space.clear(724 + 63, 6812, 1772), "the body still retains a narrow safety clearance around the trunk");
const trunkSkim = new Float64Array(4);
assert.equal(space.resolveMove(trunkSkim, 724 + 66, 6812 - 50, 0, 100, 1772, 1772), FLIGHT_MOVE_CLEAR,
  "a glancing route beside a trunk should remain open");
const trunkApproach = new Float64Array(4);
assert.equal(space.resolveMove(trunkApproach, 724 + 100, 6812, -50, 0, 1772, 1772), FLIGHT_MOVE_BLOCKED,
  "a direct approach should stop only at the body clearance");
assert.ok(space.clear(trunkApproach[0], trunkApproach[1], 1772), "the resolved position should remain outside the trunk collider");

const high = { x: 3262500, z: 18495000 };
advanceFlight(high, space, 0, 0, 0, TAKEOFF, 0);
for (let i = 0; i < 180; i++) advanceFlight(high, space, 0, 0, 127, 0, 0);
assert.equal(high.flight.y, 92510);
for (let i = 0; i < 200; i++) advanceFlight(high, space, 0, 0, -127, 0, 0);
for (let i = 0; i < 40; i++) advanceFlight(high, space, 0, 0, 0, LAND, 0);
assert.deepEqual([high.flight.y, high.flight.mode], [87181, 0]);

console.log(`Flight replay, continental arrivals, highland landing, lake skim and ack wrap passed. Map ${map.length} B raw, ${brotliCompressSync(map).length} B Brotli.`);
