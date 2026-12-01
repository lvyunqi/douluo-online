import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { brotliCompressSync, gzipSync } from "node:zlib";

let raw = 0,
  br = 0;
async function pack(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      await pack(path);
      continue;
    }
    if (!/\.(html|css|js|wasm|glb|webp)$/.test(path)) continue;
    const bytes = await readFile(path),
      compressed = brotliCompressSync(bytes);
    await writeFile(path + ".br", compressed);
    await writeFile(path + ".gz", gzipSync(bytes, { level: 9 }));
    raw += bytes.length;
    br += compressed.length;
    console.log(path, bytes.length, "B raw", compressed.length, "B br");
  }
}
await pack("dist");
console.log("Playable entry:", raw, "B raw,", br, "B Brotli");
if (br > 800 * 1024) throw Error("Playable entry exceeds 800 KiB.");
