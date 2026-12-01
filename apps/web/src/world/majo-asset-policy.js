export const rowingBoatId = "bld_boat_rowing";

export function isStartupMajoAsset(id, type, bounds) {
  return id !== rowingBoatId && !Object.hasOwn(bounds, id) && (type === "model" || type === "texture");
}
