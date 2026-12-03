import { DataTexture, DataUtils, HalfFloatType, LinearFilter, RGBAFormat, Vector4 } from "three";
import { ATLAS_HALF } from "../reference/majo-world/data/atlas.js";
import { heightAt, riverDist, roadDist } from "../reference/majo-world/world/ground.js";
import { explorationFarmMask } from "./planet/exploration-paths.js";

// 576 m of source height for the existing 448 m GPU grass field. The origin
// moves on a 64 m lattice and overlapping rows are reused. Heights are relative
// to a local datum so half floats retain centimetre precision on plateaus.
const STEP = 4;
const SHIFT = 64;
const N = 144;
const SIZE = N * STEP;
const toHalf = DataUtils.toHalfFloat;

export function createLocalGroundField() {
  let pixels = new Uint16Array(N * N * 4);
  let scratch = new Uint16Array(pixels.length);
  const texture = new DataTexture(pixels, N, N, RGBAFormat, HalfFloatType);
  texture.minFilter = texture.magFilter = LinearFilter;
  const bounds = new Vector4();
  let left = Infinity, top = Infinity, datum = 0;

  return {
    texture,
    bounds,
    update(x, z) {
      const edge = Math.max(Math.abs(x), Math.abs(z));
      if (edge <= ATLAS_HALF - (bounds.z ? 288 : 240)) {
        bounds.z = 0;
        return;
      }
      const nextLeft = Math.round(x / SHIFT) * SHIFT - SIZE / 2;
      const nextTop = Math.round(z / SHIFT) * SHIFT - SIZE / 2;
      if (nextLeft === left && nextTop === top) {
        bounds.z = 1 / SIZE;
        return;
      }
      const dx = (nextLeft - left) / STEP;
      const dz = (nextTop - top) / STEP;
      const center = heightAt(x, z);
      const reuse = Math.abs(dx) < N && Math.abs(dz) < N && Math.abs(center - datum) < 96;
      if (!reuse) datum = Math.round(center);
      for (let j = 0; j < N; j++) {
        const row = j * N * 4;
        const reuseRow = reuse && j + dz >= 0 && j + dz < N;
        const from = reuseRow ? Math.max(0, -dx) : N;
        const to = reuseRow ? Math.min(N, N - dx) : N;
        if (reuseRow) {
          const source = ((j + dz) * N + from + dx) * 4;
          scratch.set(pixels.subarray(source, source + (to - from) * 4), row + from * 4);
        }
        const pz = nextTop + (j + 0.5) * STEP;
        for (let i = 0; i < N; i++) {
          if (i >= from && i < to) {
            i = to - 1;
            continue;
          }
          const px = nextLeft + (i + 0.5) * STEP;
          const at = row + i * 4;
          scratch[at] = toHalf(heightAt(px, pz) - datum);
          scratch[at + 1] = toHalf(roadDist(px, pz, 30));
          scratch[at + 2] = toHalf(riverDist(px, pz, 120));
          // Negative alpha reserves crop beds for grass; the authored wall-mask alpha is positive.
          scratch[at + 3] = toHalf(-explorationFarmMask(px, pz));
        }
      }
      const prev = pixels;
      pixels = scratch;
      scratch = prev;
      texture.image.data = pixels;
      texture.needsUpdate = true;
      left = nextLeft;
      top = nextTop;
      bounds.set(left, top, 1 / SIZE, datum);
    },
  };
}
