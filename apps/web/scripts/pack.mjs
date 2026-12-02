import { readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { brotliCompress, constants, gzip } from "node:zlib";
import { promisify } from "node:util";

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
let total = 0;
for (const file of await readdir("dist", { recursive: true, withFileTypes: true })) {
  if (!file.isFile()) continue;
  const path = join(file.parentPath, file.name);
  const data = await readFile(path);
  if (!/\.(?:html|js|css|json|glb|bin)$/.test(file.name)) {
    total += data.length;
    continue;
  }
  // Spend extra compression time on large scripts and the generated map tables.
  const largeScript = file.name.endsWith(".js") && data.length >= 192 * 1024;
  const mapTable = /^(flight|majo-walls)-.+\.bin$/.test(file.name);
  const quality = largeScript || mapTable ? 11 : 8;
  const encoded = await br(data, { params: { [constants.BROTLI_PARAM_QUALITY]: quality } });
  total += Math.min(data.length, encoded.length);
  if (encoded.length >= data.length) continue;
  await writeFile(`${path}.br`, encoded);
  await writeFile(`${path}.gz`, await gz(data, { level: 8 }));
}
const initial = (await Promise.all(scripts.map((script) => readFile(join("dist", `${script}.br`)))))
  .reduce((size, script) => size + script.length, 0);
console.log(`Entry JS and module preloads: ${initial} bytes Brotli. Total web payload: ${total} bytes.`);
if (initial > 320 * 1024 || total > 12 * 1024 * 1024) throw new Error("The world package exceeds its transfer budget.");
