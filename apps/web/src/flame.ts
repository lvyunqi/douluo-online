// Bake one seamless loop. Both renderers sample the same pixels by elapsed time.
const width = 24,
  height = 32,
  columns = 8,
  frames = 48,
  fps = 30;
const tau = 2 * Math.PI;
const ramp = [
  [186, 63, 38, 255],
  [237, 96, 43, 255],
  [255, 150, 62, 255],
  [255, 208, 91, 255],
  [255, 242, 174, 255],
];
let sheet: HTMLCanvasElement | undefined;

export const flameFrames = { width, height, columns, rows: frames / columns };
export function flameFrame(seconds: number) {
  return Math.floor(seconds * fps) % frames;
}
export function burstScale(age: number) {
  if (age < 0 || age >= 0.84) return 0;
  const decay = 1 - age / 0.84;
  return Math.min(1, age / 0.075) * decay * (2 - decay);
}
export function flameSheet() {
  if (sheet) return sheet;
  sheet = document.createElement("canvas");
  sheet.width = columns * width;
  sheet.height = (frames / columns) * height;
  const ctx = sheet.getContext("2d")!;
  const image = ctx.createImageData(sheet.width, sheet.height);
  const stride = sheet.width;
  for (let frame = 0; frame < frames; frame++) {
    const phase = (tau * frame) / frames;
    const origin =
      (frame % columns) * width + Math.floor(frame / columns) * height * stride;
    const glow = 44 + 8 * Math.sin(phase * 2);
    // A compact warm halo tapers to zero inside the cell; it shares the flame draw.
    for (let y = 10; y < height; y++) {
      for (let x = 1; x < width - 1; x++) {
        const falloff = 1 - ((x - 12) / 11) ** 2 - ((y - 22) / 10) ** 2;
        if (falloff <= 0) continue;
        const i = 4 * (origin + x + y * stride);
        image.data[i] = 255;
        image.data[i + 1] = 153;
        image.data[i + 2] = 61;
        image.data[i + 3] = Math.round(glow * falloff * falloff);
      }
    }
    // Three tapered tongues bend more at the tip. Integer harmonics close the loop.
    for (let tongue = 0; tongue < 3; tongue++) {
      const side = tongue === 2 ? 0 : 1 - 2 * tongue;
      const beat = phase + tongue * 2.17;
      const length =
        (side ? 13 : 20) + 3 * Math.sin(2 * beat) + 1.7 * Math.cos(3 * beat);
      for (let y = 0; y < length; y++) {
        const u = y / length;
        const spine =
          12 +
          side * (3.5 + u) +
          u * (2.8 * Math.sin(beat - 4 * u) + 1.6 * Math.sin(3 * beat - 5 * u));
        const radius =
          (side ? 3.6 : 4.8) *
          (1 - u * u) *
          (0.76 + 0.23 * Math.sin(Math.PI * u));
        for (let x = Math.ceil(spine - radius); x <= spine + radius; x++) {
          const heat = 1 - (Math.abs(x - spine) / radius) * 0.67 - u * 0.64;
          const color = ramp[Math.max(0, Math.min(4, Math.floor(heat * 5)))];
          image.data.set(color, 4 * (origin + x + (height - 2 - y) * stride));
        }
      }
    }
    for (let i = 0; i < 5; i++) {
      const life = (frame / frames + i * 0.237) % 1;
      if (life < 0.08 || life > 0.93) continue;
      const x =
        12 + 4 * Math.sin(i * 2.6) + life * (3 + 4 * Math.sin(phase + i));
      const color = life > 0.65 ? ramp[1] : ramp[3];
      const offset =
        origin + Math.round(x) + (height - 9 - Math.round(21 * life)) * stride;
      image.data.set(color, 4 * offset);
      if (life < 0.42) image.data.set(color, 4 * (offset + stride));
    }
  }
  ctx.putImageData(image, 0, 0);
  return sheet;
}

export function paintFlame(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  seconds: number,
  size: number,
) {
  if (size <= 0) return;
  const frame = flameFrame(seconds);
  ctx.drawImage(
    flameSheet(),
    (frame % columns) * width,
    Math.floor(frame / columns) * height,
    width,
    height,
    Math.round(x - (size * width) / 2),
    Math.round(y - size * (height - 1)),
    width * size,
    height * size,
  );
}
