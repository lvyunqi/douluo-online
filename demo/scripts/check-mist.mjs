import assert from "node:assert/strict";

// Compare the same framebuffer just before and after the mist/glow pass.
// Differencing consecutive screenshots would also count normal camera motion.
export async function checkMist(page, turns) {
  const target = turns * 0.26;
  await page.evaluate((target) => {
    const gl = document.querySelector("#world").getContext("webgl2");
    const draw = gl.drawElementsInstanced;
    window.mistCoverage = null;
    gl.drawElementsInstanced = function (...args) {
      const heading = window.soulDemo.snapshot().heading;
      if (
        Math.abs(heading - target) > 0.025 ||
        gl.getAttribLocation(gl.getParameter(gl.CURRENT_PROGRAM), "sigma") <
          0 ||
        gl.getAttribLocation(
          gl.getParameter(gl.CURRENT_PROGRAM),
          "oscillation",
        ) >= 0
      ) {
        return draw.apply(gl, args);
      }
      gl.drawElementsInstanced = draw;
      const w = gl.drawingBufferWidth,
        h = gl.drawingBufferHeight;
      const pixels = () => {
        const buffer = new Uint8Array(w * h * 4);
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buffer);
        return buffer;
      };
      const before = pixels();
      draw.apply(gl, args);
      const after = pixels();
      let brighter = 0,
        count = 0;
      for (let y = 4; y < h; y += 9)
        for (let x = 4; x < w; x += 9) {
          const i = 4 * (y * w + x);
          const delta =
            0.2126 * (after[i] - before[i]) +
            0.7152 * (after[i + 1] - before[i + 1]) +
            0.0722 * (after[i + 2] - before[i + 2]);
          if (delta > 5) brighter++;
          count++;
        }
      window.mistCoverage = brighter / count;
    };
  }, target);
  for (let i = 0; i < Math.abs(turns); i++)
    await page.keyboard.press(turns < 0 ? "KeyQ" : "KeyR");
  await page.waitForFunction(() => window.mistCoverage !== null);
  const coverage = await page.evaluate(() => window.mistCoverage);
  assert.ok(
    coverage < 0.3,
    `Mist brightened ${(100 * coverage).toFixed(1)}% at yaw ${target}`,
  );
  await page.getByRole("button", { name: "镜头朝北" }).click();
  await page.waitForFunction(
    () => Math.abs(window.soulDemo.snapshot().heading) < 0.005,
  );
}
