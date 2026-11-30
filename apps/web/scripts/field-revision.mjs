import { createHash } from "node:crypto";
import { bakeTerrainField } from "../src/world/terrain-field.js";

const field = bakeTerrainField();
console.log(createHash("sha256").update(Buffer.from(field.buffer)).digest("hex"));
