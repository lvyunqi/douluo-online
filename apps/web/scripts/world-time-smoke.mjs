import assert from "node:assert/strict";
import { createWorldTime, DAY_SECONDS } from "../src/world/world-time.js";

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);
const preview = createWorldTime(true);
assert.equal(preview.minute, 9 * 60);
for (const [hour, x, y] of [[0, 0, -0.76], [6, 1, 0], [12, 0, 0.76], [18, -1, 0]]) {
  preview.setTime({ hour });
  assert.equal(preview.minute, hour * 60);
  close(preview.sun.x, x);
  close(preview.sun.y, y);
  close(Math.hypot(preview.sun.x, preview.sun.y, preview.sun.z), 1);
}
preview.sample(100, 0);
assert.equal(preview.minute, 18 * 60);
preview.setTime({ hour: 23.5, rate: 4 });
preview.sample(100 + DAY_SECONDS / 96, 0);
close(preview.snapshot().hour, 0.5);
assert.throws(() => preview.setTime({ rate: 65 }), RangeError);
preview.setTime(null);
close(preview.snapshot().hour, 9 + 24 * (100 + DAY_SECONDS / 96) / DAY_SECONDS);

const a = createWorldTime(false), b = createWorldTime(false);
const utc = 1_800_000_000 + DAY_SECONDS / 4;
a.sample(50, utc);
b.sample(0, utc);
assert.deepEqual(a.snapshot(), b.snapshot());
assert.equal(a.minute, 6 * 60);
b.sample(800, utc + DAY_SECONDS);
assert.deepEqual(a.snapshot(), b.snapshot());
const midnight = utc - DAY_SECONDS / 4;
a.sample(0, midnight - 0.001);
b.sample(0, midnight + 0.001);
assert.ok(Math.hypot(a.sun.x - b.sun.x, a.sun.y - b.sun.y, a.sun.z - b.sun.z) < 0.000015);
console.log("World time: east/west, UTC phase, midnight continuity, and preview passed.");
