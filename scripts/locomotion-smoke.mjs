import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { Matrix4 } from "three";

const base = process.env.DEMO_URL ?? "http://127.0.0.1:8080";
const mode = process.env.DEMO_MODE ?? "training";

// Replay the actual rig with known rendered positions, including sub-tick
// movement. Measure world ankle transforms only across the same contact.
if (mode === "training") {
  const loader = await createServer({
    configFile: false,
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  try {
    const { HeroMotion, unit } = await loader.ssrLoadModule(
      "/apps/web/src/hero-motion.ts",
    );
    for (const profile of ["female", "male"])
      for (const hz of [30, 60, 120]) {
        const rig = new HeroMotion(),
          matrix = new Matrix4();
        const prev = [null, null];
        let x = 0,
          z = 0,
          yaw = 0;
        for (const speed of [0.12, 0.47, 1, 0]) {
          let samples = 0,
            totalCycles = 0;
          for (let i = 0; i < hz * 3; i++) {
            const turnRate = i < hz ? 1.2 : 0;
            yaw += turnRate / hz;
            x += (Math.sin(yaw) * speed * 84) / hz;
            z += (Math.cos(yaw) * speed * 84) / hz;
            const phase = rig.phase;
            rig.animate(
              yaw,
              speed,
              1000,
              1 / hz,
              false,
              profile,
              1,
              i / hz,
              x,
              z,
            );
            if (i >= hz)
              totalCycles += (rig.phase - phase + 2 * Math.PI) % (2 * Math.PI);
            for (let side = 0; side < 2; side++) {
              rig.socketMatrix(side ? "rightFoot" : "leftFoot", matrix);
              const e = matrix.elements,
                c = Math.cos(rig.yaw),
                s = Math.sin(rig.yaw);
              const foot = [
                x + c * e[12] + s * e[14],
                z - s * e[12] + c * e[14],
              ];
              const contact = rig.contacts & (1 << side);
              if (contact && prev[side]) {
                assert.ok(
                  Math.hypot(foot[0] - prev[side][0], foot[1] - prev[side][1]) <
                    0.001,
                );
                assert.ok(Math.abs(e[13] - 6 * unit) < 0.001);
                samples++;
              }
              prev[side] = contact ? foot : null;
            }
          }
          if (speed) assert.ok(samples > 3);
          else assert.equal(totalCycles, 0);
          if (speed === 1)
            assert.ok(
              totalCycles / (4 * Math.PI) > 1.6 &&
                totalCycles / (4 * Math.PI) < 1.8,
            );
        }
        rig.animate(2, 1, 1000, 1 / hz, false, profile, 0.5, 6, x + 300, z);
        assert.equal(rig.contacts, 0);
        assert.equal(rig.phase, 0);
        assert.equal(rig.action, "jump");
        rig.animate(2, 0, 1000, 1 / hz, false, profile, 1, 7, x + 300, z);
        assert.ok(rig.matrices.every(Number.isFinite));
      }
  } finally {
    await loader.close();
  }
}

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
