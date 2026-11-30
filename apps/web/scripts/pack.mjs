import { readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { brotliCompress, constants, gzip } from "node:zlib";
import { promisify } from "node:util";

const br = promisify(brotliCompress);
const gz = promisify(gzip);
const html = await readFile("dist/index.html", "utf8");
const entry = /src="\/(assets\/[^\"]+\.js)"/.exec(html)?.[1];
if (!entry) throw new Error("The map must load from the origin root.");
let total = 0;
for (const file of await readdir("dist", { recursive: true, withFileTypes: true })) {
  if (!file.isFile()) continue;
  const path = join(file.parentPath, file.name);
  const data = await readFile(path);
  if (!/\.(?:html|js|css|json|glb)$/.test(file.name)) {
    total += data.length;
    continue;
  }
  const encoded = await br(data, { params: { [constants.BROTLI_PARAM_QUALITY]: 8 } });
  total += Math.min(data.length, encoded.length);
  if (encoded.length >= data.length) continue;
  await writeFile(`${path}.br`, encoded);
  await writeFile(`${path}.gz`, await gz(data, { level: 8 }));
}
const initial = (await readFile(join("dist", `${entry}.br`))).length;
console.log(`Entry JS: ${initial} bytes Brotli. Total web payload: ${total} bytes.`);
if (initial > 320 * 1024 || total > 12 * 1024 * 1024) throw new Error("The world package exceeds its transfer budget.");
