import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig, searchForWorkspaceRoot } from "vite";

const labRoot = fileURLToPath(new URL(".", import.meta.url));
const gameWorld = fileURLToPath(new URL("../../../apps/web/src/world/", import.meta.url));
const gameAssets = fileURLToPath(new URL("../../../apps/web/src/assets/", import.meta.url));
const gameReferenceCore = fileURLToPath(new URL("../../../apps/web/src/reference/majo-world/core/", import.meta.url));
const worldDist = new URL("../../../apps/web/dist/", import.meta.url);
const staged = process.env.DOULUO_STAGE_WORLD_LAB === "1";
const sharedAsset = (filename: string) =>
  staged && /^assets\/[\w.-]+\.(?:glb|png|webp)$/.test(filename) &&
  existsSync(new URL(filename, worldDist));

export default defineConfig({
  experimental: {
    renderBuiltUrl(filename) {
      if (sharedAsset(filename)) return `/${filename}`;
    },
  },
  plugins: [{
    name: "share-world-assets",
    generateBundle(_options, bundle) {
      for (const [filename, file] of Object.entries(bundle)) {
        if (file.type !== "asset" || !sharedAsset(filename)) continue;
        if (!readFileSync(new URL(filename, worldDist)).equals(Buffer.from(file.source)))
          throw new Error(`Shared asset checksum mismatch: ${filename}`);
        delete bundle[filename];
      }
    },
  }],
  resolve: { dedupe: ["three", "@worldforge/web", "@worldforge/render-gaussian"] },
  server: { fs: { allow: [searchForWorkspaceRoot(labRoot), gameWorld, gameAssets, gameReferenceCore] } },
});
