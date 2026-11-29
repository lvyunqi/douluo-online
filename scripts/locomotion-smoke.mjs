import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import {
  solveLeg,
  jumpLift,
  movementStyle,
} from "../apps/web/src/locomotion.ts";

// A bent knee preserves both segment lengths. Wider running reach and
// higher recovery give a different silhouette even in a frozen side view.
for (const profile of ["male", "female"]) {
  const angles = new Float32Array(3);
  const stats = [0, 1].map((run) => {
    let front = -Infinity,
      rear = Infinity,
      highest = 0;
    for (let i = 0; i < 120; i++) {
      solveLeg(i / 120, 1, run, -6, profile, 1, 1, angles);
      const [hip, knee] = angles,
        z = -25 * Math.sin(hip) - 21 * Math.sin(hip + knee);
      assert.ok(knee >= 0 && angles.every(Number.isFinite));
      front = Math.max(front, z);
      rear = Math.min(rear, z);
      highest = Math.max(
        highest,
        40 - 25 * Math.cos(hip) - 21 * Math.cos(hip + knee),
      );
    }
    return { span: front - rear, highest };
  });
  assert.ok(
    stats[1].span > stats[0].span * 1.5 &&
      stats[1].highest > stats[0].highest * 1.65,
  );
}
assert.ok(movementStyle("male").reach > movementStyle("female").reach);
assert.equal(jumpLift(0), 0);
assert.equal(jumpLift(1), 0);
assert.ok(jumpLift(0.5) > 8.9);

const base = process.env.DEMO_URL ?? "http://127.0.0.1:8080";
const mode = process.env.DEMO_MODE ?? "training";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const errors = [];
  async function enter() {
    const page = await browser.newPage({
      viewport: { width: 700, height: 400 },
    });
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (/Shader Error|VALIDATE_STATUS false/.test(m.text()))
        errors.push(m.text());
    });
    await page.goto(base + "/?mode=" + mode);
    await page.waitForFunction(
      () =>
        window.soulDemo?.snapshot().heroReady &&
        soulDemo.snapshot().visible > 0,
    );
    return page;
  }
  const p = await enter(),
    peer = mode === "online" ? await enter() : null;
  const own = await p.evaluate(() => soulDemo.snapshot().localId);
  for (const profile of ["male", "female"]) {
    await p.evaluate((profile) => soulDemo.setProfile(profile), profile);
    await p.waitForFunction(
      (profile) =>
        soulDemo
          .actors()
          .some(
            (a) =>
              a.id === soulDemo.snapshot().localId && a.profile === profile,
          ),
      profile,
    );
    if (peer)
      await peer.waitForFunction(
        ([own, profile]) =>
          soulDemo.actors().some((a) => a.id === own && a.profile === profile),
        [own, profile],
      );
    const key = profile === "male" ? "KeyD" : "KeyA";
    await p.keyboard.down(key);
    try {
      await p.waitForFunction(() => soulDemo.snapshot().locomotion === "walk");
      await p.keyboard.down("ShiftLeft");
      await p.waitForFunction(() => soulDemo.snapshot().locomotion === "run");
      if (peer)
        await peer.waitForFunction(
          (own) =>
            soulDemo.actors().some((a) => a.id === own && a.action === "run"),
          own,
        );
      const jumpSeen = peer?.waitForFunction(
        (own) => soulDemo.actors().some((a) => a.id === own && a.jumpPhase < 1),
        own,
      );
      await p.getByRole("button", { name: "跳跃" }).click();
      await p.waitForFunction(() => soulDemo.snapshot().locomotion === "jump");
      await jumpSeen;
    } finally {
      await p.keyboard.up(key);
      await p.keyboard.up("ShiftLeft");
    }
    await p.waitForFunction(() => soulDemo.snapshot().locomotion === "idle");
    const sockets = await p.evaluate(() =>
      ["leftHand", "rightHand", "head", "back", "leftFoot", "rightFoot"].map(
        (n) => soulDemo.socket(n),
      ),
    );
    assert.ok(
      sockets.every((m) => m?.length === 16 && m.every(Number.isFinite)),
    );
    assert.ok(
      sockets[2][13] > sockets[0][13] && sockets[0][13] > sockets[4][13],
    );
  }
  assert.deepEqual(errors, []);
  console.log("Walk, run, jump, sockets and both profiles passed in " + mode);
} finally {
  await browser.close();
}
