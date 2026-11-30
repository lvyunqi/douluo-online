import { createVisualRandom } from "@game-engine/web";
import { frameHeight, type Level } from "./world";

export function scenery(level: Level, seed: number) {
  const canvas = document.createElement("canvas");
  canvas.width = level.width;
  canvas.height = frameHeight;
  const g = canvas.getContext("2d")!;
  const [night, haze, ridge, slope, foothill, grass] = level.colors;
  const random = createVisualRandom(seed);
  const sky = g.createLinearGradient(0, 0, 0, frameHeight);
  sky.addColorStop(0, night);
  sky.addColorStop(0.8, haze);
  g.fillStyle = sky;
  g.fillRect(0, 0, level.width, frameHeight);
  g.fillStyle = "#f6df9e";
  g.globalAlpha = 0.65;
  for (let i = 0; i < 82; i++) {
    const x = (random() * level.width) | 0;
    const y = (7 + random() * 90) | 0;
    g.fillRect(x, y, i % 9 === 0 ? 2 : 1, 1);
  }
  for (let row = -13; row <= 13; row++) {
    const half = Math.floor(Math.sqrt(14 * 14 - row * row));
    g.fillRect(108 - half, 47 + row, 2 * half, 1);
  }
  g.globalAlpha = 1;
  for (const [i, color] of [ridge, slope, foothill].entries()) {
    g.fillStyle = color;
    const phase = random() * 6;
    for (let x = 0; x < level.width; x += 3) {
      const y = Math.floor(118 + 20 * i + 21 * Math.sin(x * (0.015 + i * 0.004) + phase) +
        6 * Math.sin(x * 0.039 + phase));
      g.fillRect(x, y, 3, frameHeight - y);
    }
  }
  for (const [x, y, w, h] of level.ledges) {
    g.fillStyle = night;
    g.fillRect(x, y, w, h);
    g.fillStyle = grass;
    g.fillRect(x, y, w, 2);
    for (let p = 0; p < w; p += 3) {
      if (random() < 0.48) g.fillRect(x + p, y - 1, 2, 1);
      g.fillStyle = foothill;
      g.fillRect(x + p, y + 4 + ((p * 7) % 5), 2, Math.min(h - 8, 5 + (p % 4) * 2));
      g.fillStyle = grass;
    }
  }
  return canvas;
}

export function drawRunner(
  g: CanvasRenderingContext2D, x: number, y: number, face: number, step: number,
) {
  g.fillStyle = "#2d303b";
  g.fillRect(x + 1, y + 6, 8, 7);
  g.fillRect(x + 2, y + 12 - Number(step > 0), 2, 2);
  g.fillRect(x + 6, y + 12 - Number(step < 0), 2, 2);
  g.fillStyle = "#e5a377";
  g.fillRect(x + 2, y + 1, 6, 5);
  g.fillStyle = "#3c363c";
  g.fillRect(x + 1, y, 8, 2);
  g.fillRect(x + (face > 0 ? 6 : 3), y + 3, 1, 1);
  g.fillStyle = "#e4bb70";
  g.fillRect(x + 1, y + 6, 8, 2);
  g.fillRect(x + (face > 0 ? 0 : 8), y + 7, 2, 3);
}
