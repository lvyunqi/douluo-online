import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { defineConfig } from "vite";
import { startupFiles } from "./scripts/startup-files.mjs";

function fieldRevision(command) {
  if (command === "build") {
    const script = fileURLToPath(new URL("./scripts/field-revision.mjs", import.meta.url));
    const hash = execFileSync(process.execPath, [script], { encoding: "utf8" }).trim();
    if (!/^[0-9a-f]{64}$/.test(hash)) throw new Error("Invalid terrain field digest.");
    return hash.slice(0, 20);
  }
  const mapDir = fileURLToPath(new URL("./src/reference/majo-world", import.meta.url));
  const revision = createHash("sha256");
  for (const path of readdirSync(mapDir, { recursive: true }).map(String).sort())
    if (path.endsWith(".js")) revision.update(path.replaceAll("\\", "/")).update(readFileSync(join(mapDir, path)));
  for (const file of ["terrain-field.js", "polyline-field.js", "planet/ground-chart.js", "planet/continent.js",
    "planet/coordinates.js", "planet/massifs.js", "planet/district-layout.js", "planet/landmark-layout.js",
    "planet/harbor-layout.js", "planet/cascade-layout.js", "planet/shrek-layout.js", "planet/shrek-pavilion-layout.js",
    "planet/shrek-plaza-layout.js", "planet/shrek-training-layout.js", "planet/roads.js", "planet/roads.json",
    "planet/exploration-paths.js", "planet/exploration-sites.js", "planet/exploration-farm-layout.js",
    "planet/biome.js", "planet/star-dou-hydrology.js"])
    revision.update(readFileSync(new URL(`./src/world/${file}`, import.meta.url)));
  return `dev-${revision.digest("hex").slice(0, 20)}`;
}

function mblabAssetNotices() {
  const source = new URL("../../demo/apps/asset-lab/public/mblab/", import.meta.url);
  return {
    name: "douluo-mblab-asset-notices",
    apply: "build",
    generateBundle() {
      for (const file of ["NOTICE.md", "AGPL-3.0.txt", "export-mblab-anime.py"]) {
        this.emitFile({
          type: "asset",
          fileName: `licenses/mblab/${file}`,
          source: readFileSync(new URL(file, source)),
        });
      }
    },
  };
}

export default defineConfig(({ command }) => ({
  plugins: [startupFiles(), mblabAssetNotices()],
  define: { __DOULUO_FIELD_REVISION__: JSON.stringify(fieldRevision(command)) },
  build: {
    rollupOptions: {
      input: {
        game: fileURLToPath(new URL("./index.html", import.meta.url)),
        planet: fileURLToPath(new URL("./planet.html", import.meta.url)),
        account: fileURLToPath(new URL("./account.html", import.meta.url)),
      },
    },
  },
  server: {
    fs: { allow: [fileURLToPath(new URL("../..", import.meta.url))] },
    proxy: {
      "/alpha/play": process.env.DOULUO_DEV_API
        ? { target: process.env.DOULUO_DEV_API, ws: true }
        : { target: "wss://dapi.mryunqi.com", ws: true, changeOrigin: true },
      "/api/v1/": { target: process.env.DOULUO_DEV_API ?? "http://127.0.0.1:7788" },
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
}));
