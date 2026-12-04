import { readFile, readdir, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { brotliCompress, constants, gzip } from "node:zlib";
import { promisify } from "node:util";
import { isCharacterReleaseAsset, matchesReleaseAsset, sharedReleaseAssets } from "./shared-release-assets.mjs";

const br = promisify(brotliCompress);
const gz = promisify(gzip);
const html = await readFile("dist/index.html", "utf8");
const scripts = [...new Set([...html.matchAll(/(?:src|href)="\/(assets\/[^"]+\.js)"/g)].map((match) => match[1]))];
if (!scripts.length) throw new Error("The map must load from the origin root.");
const startup = JSON.parse(html.match(/<script id="startup-files" type="application\/json">([^<]+)<\/script>/)?.[1]);
if (startup.files.some((file) => /\/flight(?:-space)?-[^/]+\.(?:js|bin)$/.test(file)))
  throw new Error("The flight map and its loader must stay outside the startup manifest.");
if (startup.files.some((file) => /\/assets\/shrek-[^/]+\.glb$/.test(file)))
  throw new Error("Shrek statue meshes must stay outside the startup manifest.");
if (startup.files.some((file) => /\/assets\/wolf-training-view-[^/]+\.js$/.test(file)))
  throw new Error("The arena wolf must stay outside the startup manifest.");
if (startup.files.some((file) => file.startsWith("/assets/") && isCharacterReleaseAsset(file.slice("/assets/".length))))
  throw new Error("The character models must stay outside the startup manifest.");

// The world-release lab build links to these same hashed files at /assets/.
const labAssets = "dist/asset-lab/assets";
const staged = await readdir(labAssets);
for (const [prefix, extension] of Object.entries(sharedReleaseAssets)) {
  const matches = staged.filter((name) => matchesReleaseAsset(name, prefix, extension));
  if (matches.length !== 1) throw new Error(`Expected one staged lab asset for ${prefix}.`);
  const [name] = matches;
  const labAsset = join(labAssets, name);
  if (!(await readFile(labAsset)).equals(await readFile(join("dist/assets", name))))
    throw new Error(`Game and lab assets differ: ${name}`);
  await unlink(labAsset);
}

let total = 0;
for (const file of await readdir("dist", { recursive: true, withFileTypes: true })) {
  if (!file.isFile()) continue;
  const path = join(file.parentPath, file.name);
  const data = await readFile(path);
  if (!/\.(?:html|js|css|json|glb|bin)$/.test(file.name)) {
    total += data.length;
    continue;
  }
  // Spend extra compression time on large scripts, generated maps and large meshes.
  const largeScript = file.name.endsWith(".js") && data.length >= 192 * 1024;
  const mapTable = /^(flight|majo-walls)-.+\.bin$/.test(file.name);
  const largeModel = file.name.endsWith(".glb") && data.length >= 1024 * 1024;
  const quality = largeScript || mapTable ? 11 : largeModel ? 10 : 8;
  const encoded = await br(data, { params: { [constants.BROTLI_PARAM_QUALITY]: quality } });
  total += Math.min(data.length, encoded.length);
  if (encoded.length >= data.length) continue;
  await writeFile(`${path}.br`, encoded);
  await writeFile(`${path}.gz`, await gz(data, { level: 8 }));
}
const initial = (await Promise.all(scripts.map((script) => readFile(join("dist", `${script}.br`)))))
  .reduce((size, script) => size + script.length, 0);
console.log(`Entry JS and module preloads: ${initial} bytes Brotli. Total web payload: ${total} bytes.`);
// The combined package includes the shared character models, loaded after the startup screen.
if (initial > 320 * 1024 || total > 16 * 1024 * 1024) throw new Error("The world package exceeds its transfer budget.");
