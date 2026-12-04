import { fileURLToPath } from "node:url";
import { defineConfig, searchForWorkspaceRoot } from "vite";

const labRoot = fileURLToPath(new URL(".", import.meta.url));
const gameCharacter = fileURLToPath(new URL("../../../apps/web/src/character/", import.meta.url));
const gameWorld = fileURLToPath(new URL("../../../apps/web/src/world/", import.meta.url));
const gameAssets = fileURLToPath(new URL("../../../apps/web/src/assets/", import.meta.url));
const gameReferenceCore = fileURLToPath(new URL("../../../apps/web/src/reference/majo-world/core/", import.meta.url));

export default defineConfig(({ mode }) => ({
  resolve: { dedupe: ["three", "@worldforge/web", "@worldforge/render-gaussian"] },
  server: { fs: { allow: [searchForWorkspaceRoot(labRoot), gameCharacter, gameWorld, gameAssets, gameReferenceCore] } },
  experimental: {
    renderBuiltUrl(filename, { type }) {
      // The combined release serves the game's copy of these shared assets.
      if (mode === "world-release" && type === "asset" &&
          (/^assets\/(?:majo-elaina-actions|elaina-motion-room-walk)-[^/]+\.glb$/.test(filename) ||
           /^assets\/avatar-(?:academy|eyes|ginkgo|hanfu)-[^/]+\.png$/.test(filename))) return `/${filename}`;
    },
  },
}));
