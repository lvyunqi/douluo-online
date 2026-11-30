import { flat, toon } from "../../reference/majo-world/core/mats.js";
import { Site, building, townHouse } from "../../reference/majo-world/world/builders/kit.js";
import { districts, districtWalls } from "./district-layout.js";

export function createDistricts(G) {
  const groups = new Map();
  let visible;
  for (const { x, z, halfX, halfZ, yaw } of districtWalls()) {
    const height = G.world.heightAt(x, z);
    G.world.addCollider({ box: true, x, z, hw: halfX, hd: halfZ, rot: yaw,
      y0: height - 1, y1: height + 5.5, tag: "district" });
  }

  function build(area) {
    const site = new Site(area.id, area.x, area.z);
    const roofMat = flat(area.roof, { surface: "tile" });
    const plasterMat = toon(area.plaster, { surface: "plaster" });
    for (const { x, z, w, d, yaw, variant } of area.houses) {
      const asset = variant === 3
        ? building({ w, d, base: 0.4, wallH: 4.5, pitch: 2.6,
          front: ["plaster", "lattice", "lattice", "plaster"], left: "plaster", right: "plaster",
          back: "plaster", plasterMat, postMat: toon(area.hall, { surface: "paint" }),
          roof: { style: "irimoya", h: 3.2, over: 1.15, mat: roofMat } })
        : townHouse({ w, d, plasterMat, roofMat, roofStyle: variant === 1 ? "irimoya" : "gable" });
      site.building(asset, x, z, yaw, null, { solid: false, roofPads: false });
    }
    const group = site.bakeBlocks(28);
    groups.set(area.id, group);
    return group;
  }

  return {
    update(camera) {
      const { x, z } = camera.position;
      const area = districts.find((place) => Math.abs(x - place.x) < 440 && Math.abs(z - place.z) < 440);
      if (area === visible) return;
      if (visible) groups.get(visible.id).visible = false;
      visible = area;
      if (area) (groups.get(area.id) ?? build(area)).visible = true;
    },
    stats() { return visible ? { id: visible.id, buildings: visible.houses.length } : null; },
  };
}
