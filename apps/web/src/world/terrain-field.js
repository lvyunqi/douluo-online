import { DATA_N, fillDataRow } from "../reference/majo-world/world/terrain/textures.js";
import { changeTrialLake } from "../reference/majo-world/world/trial-lake.js";

export function bakeTerrainField() {
  changeTrialLake(true);
  const field = new Uint16Array(DATA_N * DATA_N * 4);
  for (let row = 0; row < DATA_N; row++) fillDataRow(field, row);
  return field;
}
