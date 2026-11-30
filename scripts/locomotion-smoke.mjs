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
    for (const profile of ["female", "male"]) {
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
            const turnRate = speed === 1 ? 0 : i < hz ? 1.2 : 0;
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
                  `foot drift ${profile} ${hz}Hz speed=${speed} side=${side} phase=${rig.phase}`,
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
              totalCycles / (4 * Math.PI) > 1.25 &&
                totalCycles / (4 * Math.PI) < 1.45,
            );
        }
        const runRig = new HeroMotion();
        const headSocket = new Matrix4();
        let runBobMin = Infinity;
        let runBobMax = -Infinity;
        let headBobMin = Infinity;
        let headBobMax = -Infinity;
        let runFootLift = 0;
        let runCycles = 0;
        for (let i = 0; i < hz * 3; i++) {
          const z = (84 * i) / hz;
          const phase = runRig.phase;
          runRig.animate(0, 1, 1000, 1 / hz, i === 0, profile, 1, i / hz, 0, z);
          if (i >= hz) {
            runCycles += (runRig.phase - phase + 2 * Math.PI) % (2 * Math.PI);
            const bob = runRig.joints[0].position.y / unit;
            runBobMin = Math.min(runBobMin, bob);
            runBobMax = Math.max(runBobMax, bob);
            runRig.socketMatrix("head", headSocket);
            const headBob = headSocket.elements[13] / unit;
            headBobMin = Math.min(headBobMin, headBob);
            headBobMax = Math.max(headBobMax, headBob);
            runFootLift = Math.max(
              runFootLift,
              ...runRig.feet.map((f) => f.lift),
            );
          }
        }
        assert.ok(
          runCycles / (4 * Math.PI) > 1.25 && runCycles / (4 * Math.PI) < 1.45,
        );
        assert.ok(
          runBobMax - runBobMin < 6,
          `run bob was ${runBobMax - runBobMin} px`,
        );
        assert.ok(
          headBobMax - headBobMin < 2.1,
          `head bob was ${headBobMax - headBobMin} px`,
        );
        assert.ok(runFootLift <= (profile === "female" ? 10 : 12) + 0.001);
        rig.animate(2, 1, 1000, 1 / hz, false, profile, 0.5, 6, x + 300, z);
        assert.equal(rig.contacts, 0);
        assert.equal(rig.phase, 0);
        assert.equal(rig.action, "jump");
        rig.animate(2, 0, 1000, 1 / hz, false, profile, 1, 7, x + 300, z);
        assert.ok(rig.matrices.every(Number.isFinite));
      }
      for (const hz of [30, 60, 120]) {
        const rig = new HeroMotion();
        let rootRoll = 0;
        let headRoll = 0;
        for (let i = 0; i < hz * 4; i++) {
          const z = (0.12 * 84 * i) / hz;
          rig.animate(0, 0.12, 1000, 1 / hz, i === 0, profile, 1, 0, 0, z);
          if (i > hz) {
            rootRoll = Math.max(
              rootRoll,
              Math.abs(Math.atan2(rig.matrices[1], rig.matrices[0])),
            );
            const head = 2 * 16;
            headRoll = Math.max(
              headRoll,
              Math.abs(Math.atan2(rig.matrices[head + 1], rig.matrices[head])),
            );
          }
        }
        assert.ok(rootRoll < 0.0001, `slow-walk pelvis roll was ${rootRoll}`);
        assert.ok(headRoll < 0.003, `slow-walk head roll was ${headRoll}`);
      }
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
      viewport: { width: 480, height: 300 },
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
    // Keep both Chrome clients within the software GPU budget. The world
    // lighting passes are exercised at full settings by the main smoke test.
    await page.evaluate(() => {
      soulDemo.setEffect("sunShafts", 0);
      soulDemo.setEffect("treeShadows", 0);
    });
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
