import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { defineConfig } from "vite";

const mapDir = fileURLToPath(new URL("./src/reference/majo-world", import.meta.url));
const revision = createHash("sha256");
for (const path of readdirSync(mapDir, { recursive: true }).map(String).sort())
  if (path.endsWith(".js")) revision.update(path.replaceAll("\\", "/")).update(readFileSync(join(mapDir, path)));
revision.update(readFileSync(new URL("./src/world/terrain-bake.worker.js", import.meta.url)));
revision.update(readFileSync(new URL("./src/world/polyline-field.js", import.meta.url)));
for (const file of ["ground-chart.js", "continent.js", "coordinates.js", "massifs.js", "district-layout.js", "landmark-layout.js", "harbor-layout.js", "cascade-layout.js",
  "roads.js", "roads.json"])
  revision.update(readFileSync(new URL(`./src/world/planet/${file}`, import.meta.url)));

export default defineConfig({
  define: { __DOULUO_FIELD_REVISION__: JSON.stringify(revision.digest("hex").slice(0, 20)) },
  build: {
    rollupOptions: {
      input: {
        game: fileURLToPath(new URL("./index.html", import.meta.url)),
        planet: fileURLToPath(new URL("./planet.html", import.meta.url)),
      },
    },
  },
  server: {
    proxy: {
      "/alpha/play": { target: "wss://dapi.mryunqi.com", ws: true },
    },
  },
  resolve: {
    dedupe: ["three", "@worldforge/web", "@worldforge/render-gaussian"],
    alias: [
      {
        find: "./assets/motion/painted-valley-clips.glb?url",
        replacement:
          fileURLToPath(
            new URL("./src/assets/east-gate-motion.glb", import.meta.url),
          ) + "?url",
      },
    ],
  },
});
