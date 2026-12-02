import { fileURLToPath } from "node:url";
import { defineConfig, searchForWorkspaceRoot } from "vite";

const labRoot = fileURLToPath(new URL(".", import.meta.url));
const gameWorld = fileURLToPath(new URL("../../../apps/web/src/world/", import.meta.url));
const gameAssets = fileURLToPath(new URL("../../../apps/web/src/assets/", import.meta.url));
const gameReferenceCore = fileURLToPath(new URL("../../../apps/web/src/reference/majo-world/core/", import.meta.url));

export default defineConfig({
  resolve: { dedupe: ["three", "@worldforge/web", "@worldforge/render-gaussian"] },
  server: { fs: { allow: [searchForWorkspaceRoot(labRoot), gameWorld, gameAssets, gameReferenceCore] } },
});
