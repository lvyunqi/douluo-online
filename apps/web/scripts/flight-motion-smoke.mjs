import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { brotliCompressSync } from "node:zlib";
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
console.log(`Flight replay, landing, ack wrap and peer climb passed. Map ${map.length} B raw, ${brotliCompressSync(map).length} B Brotli.`);
