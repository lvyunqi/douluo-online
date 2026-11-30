import { execFileSync } from "node:child_process";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const output = join(root, "artifacts", "engine-sdk");
const tsc = createRequire(import.meta.url).resolve("typescript/bin/tsc");
const npm = process.env.npm_execpath;
if (!npm) throw Error("Run the SDK packaging script through npm run pack:sdk.");
await mkdir(output, { recursive: true });
const staging = await mkdtemp(join(output, ".stage-"));
try {
  for (const name of ["engine-web", "render-gaussian"]) {
    const source = join(root, "packages", name);
    const target = join(staging, name);
    const { types, exports, scripts, ...manifest } = JSON.parse(
      await readFile(join(source, "package.json"), "utf8"),
    );
    await mkdir(target);
    execFileSync(process.execPath, [
      tsc,
      "--target", "ES2022",
      "--module", "NodeNext",
      "--strict",
      "--skipLibCheck",
      "--declaration",
      "--rewriteRelativeImportExtensions",
      "--outDir", join(target, "dist"),
      join(source, types),
    ], { cwd: root, stdio: "inherit" });
    await writeFile(join(target, "package.json"), JSON.stringify({
      ...manifest,
      files: ["dist"],
      types: "./dist/index.d.ts",
      exports: {
        ".": { types: "./dist/index.d.ts", import: "./dist/index.js" },
      },
    }, null, 2) + "\n");
    await copyFile(join(source, "README.md"), join(target, "README.md"));
    await copyFile(join(root, "LICENSE"), join(target, "LICENSE"));
    execFileSync(process.execPath, [
      npm, "pack", target, "--pack-destination", output, "--ignore-scripts",
    ], { cwd: target, stdio: "inherit" });
  }
} finally {
  if (dirname(staging) === output) await rm(staging, { recursive: true, force: true });
}
