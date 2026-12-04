import { readFileSync } from "node:fs";
import { isStartupMajoAsset } from "../src/world/majo-asset-policy.js";
import { isCharacterReleaseAsset } from "./shared-release-assets.mjs";

const mapManifest = JSON.parse(readFileSync(
  new URL("../src/reference/majo-world/manifest.json", import.meta.url), "utf8",
));
const bounds = JSON.parse(readFileSync(new URL("../src/world/majo-asset-bounds.json", import.meta.url), "utf8"));
const mapFiles = [...new Set(Object.entries(mapManifest)
  .filter(([id, { type }]) => isStartupMajoAsset(id, type, bounds))
  .map(([, { file }]) => `majo-world/${file}`))];

// The game can enter with the original set while the Elaina animation downloads.
const optionalMotion = /^assets\/(?:(?:majo-elaina-actions|elaina-motion-room-walk)-[^/]+\.glb|elaina-retarget-[^/]+\.js)$/;
// Sculpted statues are requested when the camera approaches Shrek Plaza.
const optionalStatues = /^assets\/shrek-[^/]+\.glb$/;
const optionalWolf = /^assets\/wolf-training-view-[^/]+\.js$/;
const loadOnDemand = (name) => optionalMotion.test(name) || optionalStatues.test(name) || optionalWolf.test(name)
  || name.startsWith("assets/") && isCharacterReleaseAsset(name.slice("assets/".length));

export function startupFiles() {
  return {
    name: "douluo-startup-files",
    transformIndexHtml: {
      order: "post",
      handler(html, { path, bundle, chunk, server }) {
        if (path !== "/index.html") return;
        const base = server?.config.base ?? "/";
        const files = new Set(mapFiles.map((name) => base + name));
        let worker;
        if (bundle) {
          const walk = (name) => {
            if (files.has(base + name) || loadOnDemand(name)) return;
            const output = bundle[name];
            // Flight prepares in the background after essential startup files finish.
            if (output.type === "chunk" && output.facadeModuleId?.replaceAll("\\", "/").endsWith("/src/world/flight-space.js")) return;
            files.add(base + name);
            if (output.type !== "chunk") return;
            for (const child of [...output.imports, ...output.dynamicImports]) walk(child);
            for (const file of output.viteMetadata.importedCss) files.add(base + file);
            for (const file of output.viteMetadata.importedAssets) {
              if (!loadOnDemand(file)) files.add(base + file);
            }
          };
          walk(chunk.fileName);
          for (const filename of Object.keys(bundle)) {
            if (/\/terrain-bake\.worker-[^/]+\.js$/.test(filename)) worker = base + filename;
          }
          // Fonts referenced from CSS are emitted as assets of the CSS bundle,
          // while the poster URL is resolved by Vite after the HTML hooks run.
          for (const name of [...files]) {
            if (!name.endsWith(".css")) continue;
            const css = String(bundle[name.slice(base.length)].source);
            for (const [, url] of css.matchAll(/url\(["']?(\/assets\/[^)'"]+)["']?\)/g)) files.add(url);
          }
        }
        return [{
          tag: "script",
          attrs: { id: "startup-files", type: "application/json" },
          children: JSON.stringify({ files: [...files], worker, compiled: !!bundle }).replaceAll("<", "\\u003c"),
          injectTo: "head",
        }];
      },
    },
  };
}
