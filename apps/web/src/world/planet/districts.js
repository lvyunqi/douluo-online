import { Group } from "three";
import { box } from "../../reference/majo-world/core/geo.js";
import { flat, toon } from "../../reference/majo-world/core/mats.js";
import { Site, building, kura, mat, townHouse } from "../../reference/majo-world/world/builders/kit.js";
import { fountainModel, planterModel, stallModel, streetLamp } from "../../reference/majo-world/world/builders/city-market.js";
import { settlements, districtWalls } from "./district-layout.js";
import { buildDistrictSquare, districtSquareNames } from "./district-square.js";
import { harbor } from "./harbor-layout.js";
import { pierRail, placeHarbor } from "./harbor.js";
import { createShrekDecoration } from "./shrek-decoration.js";

const facadePalettes = {
  tiandou: [[0x355164, 0xeee5d0], [0x654440, 0xd4b59a], [0x4b5b62, 0xd3c6ad]],
  lingdou: [[0x456754, 0xe8dec6], [0x55706b, 0xced4bf], [0x496b54, 0xd9c8b8]],
  xingluo: [[0x443e54, 0xd8d2c9], [0x545165, 0xe6dfcf], [0x645443, 0xc4bab5]],
  mingdu: [[0x364d5a, 0xe6e0d7], [0x666452, 0xcdd9d9], [0x365b63, 0xd2c5ae]],
};

function townGarden(area, world) {
  const props = [];
  const occupied = [...area.houses, ...area.props];
  function add(kind, x, z, scale = 1, yaw = 0) {
    const radius = { tree: 1.1, planter: 1.45, green: 1.7, lamp: 0.5, bench: 1.35 }[kind] * scale;
    for (const item of occupied) {
      const dx = x - item.x, dz = z - item.z, c = Math.cos(item.yaw), s = Math.sin(item.yaw);
      if (!item.d ? dx * dx + dz * dz < (item.w / 2 + radius) ** 2 :
        Math.abs(dx * c - dz * s) < item.w / 2 + radius && Math.abs(dx * s + dz * c) < item.d / 2 + radius) return;
    }
    const wx = area.x + x, wz = area.z + z;
    if (world.slopeAt(wx, wz) > 0.33) return;
    occupied.push({ x, z, w: radius * 2, yaw: 0 });
    props.push({ kind, x: wx, z: wz, scale, yaw, theme: area.id });
  }
  for (const side of [-1, 1]) {
    for (const x of [-47, -30, -12, 5, 20, 36, 46]) {
      add("planter", x, side * 5.7, 0.85);
      add("bench", x + 2.9, side * 6.8, 0.9, side === 1 ? Math.PI : 0);
    }
    for (const [index, x] of [-42, -27, -10, 8, 24, 39].entries()) {
      add("tree", x + (side > 0 ? 3 : 0), side * (23 + (index % 2) * 4), 0.98 + (index % 3) * 0.19, x);
      add("green", x + 3, side * 20.5, 0.98);
    }
    add("tree", 52, side * 7.7, 1.14, side);
    add("tree", area.square + side * 8.8, -8.8, 1.04, side);
    add("lamp", area.square + side * 7.6, 8.6, 0.9);
  }
  return props;
}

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
    const facades = facadePalettes[area.id]?.map(([roof, plaster]) => [flat(roof, { surface: "tile" }), toon(plaster, { surface: "plaster" })]);
    for (const [index, { x, z, w, d, yaw, variant }] of area.houses.entries()) {
      const [roof, plaster] = facades?.[(index + variant) % facades.length] ?? [roofMat, plasterMat];
      const asset = variant === 3
        ? building({ w, d, base: 0.4, wallH: 4.5, pitch: 2.6,
          front: ["plaster", "lattice", "lattice", "plaster"], left: "plaster", right: "plaster", latticeSpacing: 0.36,
          back: "plaster", plasterMat: plaster, postMat: toon(area.hall, { surface: "paint" }),
          roof: { style: "irimoya", h: 3.2, over: 1.15, mat: roof } })
        : variant === 4 ? kura({ w, d, roofMat: roof })
          : townHouse({ w, d, plasterMat: plaster, roofMat: roof, latticeSpacing: 0.28, roofStyle: variant === 1 ? "irimoya" : "gable" });
      site.building(asset, x, z, yaw, null, { solid: false, roofPads: false });
    }
    const stone = mat.plaster(area.plaster), iron = mat.paint(0x303647), bronze = mat.paint(0xb99453);
    const stall = { wood: mat.wood(0x95603a), trim: mat.wood(0x63412b), iron, cloth: mat.cloth(area.hall) };
    for (const [i, { type, x, z, yaw, w, d, base }] of area.props.entries()) {
      const square = type === "fountain" && Object.hasOwn(districtSquareNames, area.id);
      const mesh = square ? buildDistrictSquare(area.id, lite) : new Group();
      if (square) {
        const y = site.ground(x, z, w / 2, w / 2, yaw);
        site.add(mesh, x, y, z, yaw);
        continue;
      }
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
    const decoration = facades ? createShrekDecoration(townGarden(area, G.world), G.world.baseHeightAt, { mobile: lite }) : null;
    if (decoration) {
      decoration.name = `${area.id}-gardens`;
      group.add(decoration);
    }
    return { group, decoration };
  }

  return {
    update(camera, night) {
      const { x, z } = camera.position;
      const area = settlements.find((place) => Math.abs(x - place.x) < 440 && Math.abs(z - place.z) < 440);
      if (area === visible) {
        if (area) groups.get(area.id).decoration?.userData.update(camera, night);
        return;
      }
      if (visible) groups.get(visible.id).group.visible = false;
      visible = area;
      const paving = G.terrain.uniforms.trTown.value;
      if (area && area.paving !== false) paving.set(area.x, area.z, area.square, 1);
      else paving.w = 0;
      if (!area) return;
      const entry = groups.get(area.id) ?? build(area);
      groups.delete(area.id);
      groups.set(area.id, entry);
      entry.group.visible = true;
      entry.decoration?.userData.update(camera, night);
      if (groups.size > cacheLimit) {
        const [id, oldest] = groups.entries().next().value;
        groups.delete(id);
        oldest.group.removeFromParent();
        oldest.decoration?.userData.dispose();
        oldest.decoration?.removeFromParent();
        oldest.group.traverse(({ geometry }) => {
          if (geometry && !geometry.userData.shared) geometry.dispose();
        });
      }
    },
    stats() {
      return visible ? { id: visible.id, buildings: visible.houses.length, props: visible.props.length,
        harbor: visible === port,
        square: districtSquareNames[visible.id] ?? null,
        garden: groups.get(visible.id).decoration?.userData.stats() ?? null,
        cached: groups.size, cacheLimit } : null;
    },
  };
}
