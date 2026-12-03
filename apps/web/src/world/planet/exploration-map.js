import { chartLocation, destinations } from "./ground-chart.js";
import { EXPLORATION_SITES } from "./exploration-sites.js";
import { isSettlement, sitePoint } from "./exploration-paths.js";
import { biomePlaces } from "./biome-places.js";

export { isSettlement };
export const explorationDestinations = new Map(destinations);
export const explorationPlaces = EXPLORATION_SITES.map((site) => {
  const detail = `${site.region} · ${site.kind === "town" ? "小城" : site.kind === "village" ? "村庄" :
    site.kind === "harbor" ? "海岬渔村" : "踏查地点"}`;
  const place = { ...site, ...chartLocation(site.x, site.z), detail };
  if (isSettlement(site)) {
    const [x, z] = sitePoint(site, 0, 7.5);
    explorationDestinations.set(place.id, { ...place, route: explorationDestinations.size, x, z });
  }
  return place;
});
// Biome viewpoints use the same arrival table, after all existing destinations.
for (const place of biomePlaces) {
  explorationDestinations.set(place.id, { ...place, ...chartLocation(place.x, place.z), route: explorationDestinations.size });
}

const storageKey = "douluo.exploration";

export function createExplorationJournal() {
  let saved = [];
  try {
    const data = JSON.parse(localStorage.getItem(storageKey));
    if (Array.isArray(data)) saved = data;
  } catch {}
  const known = new Set(saved.filter((id) => explorationPlaces.some((place) => place.id === id)));
  return {
    has: (id) => known.has(id),
    add(id) {
      if (known.has(id)) return false;
      known.add(id);
      try { localStorage.setItem(storageKey, JSON.stringify([...known])); } catch {}
      return true;
    },
  };
}
