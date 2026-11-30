import { cp, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const app = process.argv[2];
if (app !== "web" && app !== "asset-lab") throw Error("Expected web or asset-lab");
const sdk = dirname(fileURLToPath(import.meta.resolve("@worldforge/web/package.json")));
const publicDir = fileURLToPath(new URL("../apps/" + app + "/public/", import.meta.url));
const notices = join(publicDir, "worldforge");
await mkdir(notices, { recursive: true });
for (const file of ["LICENSE", "NOTICE", "licenses"])
  await cp(join(sdk, file), join(notices, file), { recursive: true });
if (app === "asset-lab")
  await cp(fileURLToPath(import.meta.resolve("@worldforge/web/flight.wasm")), join(publicDir, "engine-flight.wasm"));
