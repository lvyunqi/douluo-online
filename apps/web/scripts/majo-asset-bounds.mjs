import { readFile, writeFile } from "node:fs/promises";
import { Box3, MeshBasicMaterial } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { SPECIES } from "../src/reference/majo-world/world/flora/species.js";
import { hasProcRecipe } from "../src/reference/majo-world/world/flora/procgen.js";

const manifestUrl = new URL("../src/reference/majo-world/manifest.json", import.meta.url);
const outputUrl = new URL("../src/world/majo-asset-bounds.json", import.meta.url);
const manifest = JSON.parse(await readFile(manifestUrl, "utf8"));
const sizes = new Set(Object.entries(SPECIES)
  .filter(([key]) => hasProcRecipe(key))
  .map(([, { asset }]) => asset));
const sampleMaterial = new MeshBasicMaterial();
// Geometry bounds do not need image decoding. Parse the same node transforms as the browser.
const loader = new GLTFLoader().register(() => ({
  name: "DouluoBounds",
  async loadMaterial() { return sampleMaterial; },
}));
const entries = [];
for (const [id, { type, file }] of Object.entries(manifest)) {
  if (type !== "model" || !sizes.has(id)) continue;
  const url = new URL(`../public/majo-world/${file}`, import.meta.url);
  const data = await readFile(url);
  const { scene } = await loader.parseAsync(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength), "");
  const box = new Box3().setFromObject(scene);
  if (box.isEmpty()) throw new Error(`Empty flora bounds: ${id}`);
  entries.push(`  ${JSON.stringify(id)}: ${JSON.stringify([...box.min.toArray(), ...box.max.toArray()])}`);
}
const output = `{\n${entries.join(",\n")}\n}\n`;
if (process.argv.includes("--check")) {
  if ((await readFile(outputUrl, "utf8")).replaceAll("\r\n", "\n") !== output)
    throw new Error("Majo asset bounds changed. Run node scripts/majo-asset-bounds.mjs to update them.");
} else await writeFile(outputUrl, output);
