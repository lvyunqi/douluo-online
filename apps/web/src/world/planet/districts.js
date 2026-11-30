import { Group } from "three";
import { box } from "../../reference/majo-world/core/geo.js";
import { flat, toon } from "../../reference/majo-world/core/mats.js";
import { Site, building, kura, mat, townHouse } from "../../reference/majo-world/world/builders/kit.js";
import { fountainModel, planterModel, stallModel, streetLamp } from "../../reference/majo-world/world/builders/city-market.js";
import { settlements, districtWalls } from "./district-layout.js";
import { harbor } from "./harbor-layout.js";
import { pierRail, placeHarbor } from "./harbor.js";

function wallModel(mesh, w, d, stone, coping) {
  mesh.add(box(w, 3.3, d, stone, 0, 1.65, 0), box(w, 0.22, d + 0.22, coping, 0, 3.3, 0));
  const cells = Math.ceil(w / 1.7);
  for (let i = 0; i < cells; i++)
    mesh.add(box(0.76, 0.53, d, stone, w * ((i + 0.5) / cells - 0.5), 3.64, 0));
}

export function createDistricts(G) {
  const groups = new Map();
  const cacheLimit = G.quality.mobile ? 2 : 4;
  let visible;
  for (const { x, z, halfX, halfZ, yaw, height: top, eaves, base } of districtWalls()) {
    const height = base ?? G.world.heightAt(x, z);
    const shape = halfZ ? { box: true, hw: halfX, hd: halfZ, rot: yaw } : { r: halfX };
    G.world.addCollider({ ...shape, x, z, y0: height - 1, y1: height + top, eaves, tag: "district" });
  }
  const port = settlements.find(({ id }) => id === "dongyang");
  for (const { start, end, halfWidth, top } of [harbor.quay, harbor.pier]) {
    G.world.addPlatform({ box: true, x: port.x + (start + end) / 2, z: port.z + harbor.z,
      hw: (end - start) / 2, hd: halfWidth, rot: 0, top, thick: 0.4, tag: "harbor" });
  }

  function build(area) {
    const site = new Site(area.id, area.x, area.z);
    const roofMat = flat(area.roof, { surface: "tile" });
    const plasterMat = toon(area.plaster, { surface: "plaster" });
    const lite = G.quality.mobile;
    for (const { x, z, w, d, yaw, variant } of area.houses) {
      const asset = variant === 3
        ? building({ w, d, base: 0.4, wallH: 4.5, pitch: 2.6,
          front: ["plaster", "lattice", "lattice", "plaster"], left: "plaster", right: "plaster", latticeSpacing: 0.36,
          back: "plaster", plasterMat, postMat: toon(area.hall, { surface: "paint" }),
          roof: { style: "irimoya", h: 3.2, over: 1.15, mat: roofMat } })
        : variant === 4 ? kura({ w, d, roofMat })
          : townHouse({ w, d, plasterMat, roofMat, latticeSpacing: 0.28, roofStyle: variant === 1 ? "irimoya" : "gable" });
      site.building(asset, x, z, yaw, null, { solid: false, roofPads: false });
    }
    const stone = mat.plaster(area.plaster), iron = mat.paint(0x303647), bronze = mat.paint(0xb99453);
    const stall = { wood: mat.wood(0x95603a), trim: mat.wood(0x63412b), iron, cloth: mat.cloth(area.hall) };
    for (const [i, { type, x, z, yaw, w, d, base }] of area.props.entries()) {
      const mesh = new Group();
      if (type === "fountain") fountainModel(mesh, stone, stone, bronze, lite);
      else if (type === "stall") stallModel(mesh, stall, i + area.route, lite);
      else if (type === "lamp") streetLamp(mesh, iron, bronze, lite);
      else if (type === "wall") wallModel(mesh, w, d, stone, iron);
      else if (type === "pier-rail") pierRail(mesh, w, d);
      else planterModel(mesh, stone, i, lite);
      site.add(mesh, x, base ?? site.ground(x, z, w / 2, (d || w) / 2, yaw), z, yaw);
    }
    if (area === port) placeHarbor(G, site);
    const group = site.bakeBlocks(28);
    return group;
  }

  return {
    update(camera) {
      const { x, z } = camera.position;
      const area = settlements.find((place) => Math.abs(x - place.x) < 440 && Math.abs(z - place.z) < 440);
      if (area === visible) return;
      if (visible) groups.get(visible.id).visible = false;
      visible = area;
      const paving = G.terrain.uniforms.trTown.value;
      if (area && area.paving !== false) paving.set(area.x, area.z, area.square, 1);
      else paving.w = 0;
      if (!area) return;
      const group = groups.get(area.id) ?? build(area);
      groups.delete(area.id);
      groups.set(area.id, group);
      group.visible = true;
      if (groups.size > cacheLimit) {
        const [id, oldest] = groups.entries().next().value;
        groups.delete(id);
        oldest.removeFromParent();
        oldest.traverse(({ geometry }) => {
          if (geometry && !geometry.userData.shared) geometry.dispose();
        });
      }
    },
    stats() {
      return visible ? { id: visible.id, buildings: visible.houses.length, props: visible.props.length,
        harbor: visible === port,
        cached: groups.size, cacheLimit } : null;
    },
  };
}
