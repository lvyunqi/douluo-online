import { Group } from "three";
import { flat, toon } from "../../reference/majo-world/core/mats.js";
import { Site, building, mat, townHouse } from "../../reference/majo-world/world/builders/kit.js";
import { fountainModel, planterModel, stallModel, streetLamp } from "../../reference/majo-world/world/builders/city-market.js";
import { districts, districtWalls } from "./district-layout.js";

export function createDistricts(G) {
  const groups = new Map();
  let visible;
  for (const { x, z, halfX, halfZ, yaw, height: top, eaves } of districtWalls()) {
    const height = G.world.heightAt(x, z);
    const shape = halfZ ? { box: true, hw: halfX, hd: halfZ, rot: yaw } : { r: halfX };
    G.world.addCollider({ ...shape, x, z, y0: height - 1, y1: height + top, eaves, tag: "district" });
  }

  function build(area) {
    const site = new Site(area.id, area.x, area.z);
    const roofMat = flat(area.roof, { surface: "tile" });
    const plasterMat = toon(area.plaster, { surface: "plaster" });
    const lite = G.quality.mobile;
    for (const { x, z, w, d, yaw, variant } of area.houses) {
      const asset = variant === 3
        ? building({ w, d, base: 0.4, wallH: 4.5, pitch: 2.6,
          front: ["plaster", "lattice", "lattice", "plaster"], left: "plaster", right: "plaster",
          back: "plaster", plasterMat, postMat: toon(area.hall, { surface: "paint" }),
          roof: { style: "irimoya", h: 3.2, over: 1.15, mat: roofMat } })
        : townHouse({ w, d, plasterMat, roofMat, roofStyle: variant === 1 ? "irimoya" : "gable" });
      site.building(asset, x, z, yaw, null, { solid: false, roofPads: false });
    }
    const stone = mat.plaster(area.plaster), iron = mat.paint(0x303647), bronze = mat.paint(0xb99453);
    const stall = { wood: mat.wood(0x95603a), trim: mat.wood(0x63412b), iron, cloth: mat.cloth(area.hall) };
    for (const [i, { type, x, z, yaw, w, d }] of area.props.entries()) {
      const mesh = new Group();
      if (type === "fountain") fountainModel(mesh, stone, stone, bronze, lite);
      else if (type === "stall") stallModel(mesh, stall, i + area.route, lite);
      else if (type === "lamp") streetLamp(mesh, iron, bronze, lite);
      else planterModel(mesh, stone, i, lite);
      site.add(mesh, x, site.ground(x, z, w / 2, (d || w) / 2, yaw), z, yaw);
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
    stats() {
      return visible ? { id: visible.id, buildings: visible.houses.length, props: visible.props.length } : null;
    },
  };
}
