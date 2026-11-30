import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

export default defineConfig({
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
