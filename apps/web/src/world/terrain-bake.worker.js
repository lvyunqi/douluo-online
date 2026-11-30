import { bakeTerrainField } from "./terrain-field.js";

const field = bakeTerrainField();
self.postMessage(field.buffer, [field.buffer]);
