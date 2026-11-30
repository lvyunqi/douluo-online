import { box, cyl } from "../../reference/majo-world/core/geo.js";
import { mat } from "../../reference/majo-world/world/builders/kit.js";
import { harbor } from "./harbor-layout.js";

const planks = [0x977454, 0x9f7a58, 0xa68764, 0x89674f].map((color) => mat.wood(color));
const beams = mat.wood(0x654934);
const coping = mat.stone(0xb7a48b);
const masonry = mat.stone(0x847668);

export function pierRail(group, w, d) {
  const long = w > d;
  const n = Math.ceil(Math.max(w, d) / 3.1);
  for (let i = 0; i <= n; i++) {
    const t = i / n - 0.5;
    group.add(box(0.16, 1.08, 0.16, beams, long ? (w - 0.16) * t : 0, 0.54, long ? 0 : (d - 0.16) * t));
  }
  group.add(box(w, 0.12, d, beams, 0, 0.95, 0));
  group.add(box(w, 0.07, d, beams, 0, 0.48, 0));
}

export function placeHarbor(G, site) {
  const { quay, pier, z } = harbor;
  const quayLength = quay.end - quay.start;
  const quayX = (quay.start + quay.end) / 2;
  site.add(box(quayLength, 0.37, quay.halfWidth * 2, masonry, 0, -0.185, 0), quayX, quay.top, z);
  for (const side of [-1, 1]) {
    const edge = z + side * (quay.halfWidth - 0.2);
    site.add(box(quayLength, 0.18, 0.4, coping, 0, -0.07, 0), quayX, quay.top, edge);
  }
  const lite = G.quality.mobile;
  const pierLength = pier.end - pier.start;
  const n = Math.ceil(pierLength / (lite ? 0.75 : 0.46));
  const pitch = pierLength / n;
  for (let i = 0; i < n; i++) {
    const x = pier.start + (i + 0.5) * pitch;
    site.add(box(pitch - 0.018, 0.17, pier.halfWidth * 2, planks[(i * 3 + Math.floor(i / 3)) % 4],
      0, -0.085, 0), x, pier.top, z);
  }
  for (const side of [-1, 1]) {
    const edge = z + side * (pier.halfWidth - 0.35);
    site.add(box(pierLength, 0.34, 0.27, beams, 0, -0.3, 0), (pier.start + pier.end) / 2, pier.top, edge);
    for (let x = pier.start + 1; x < pier.end; x += 4.4) {
      const bottom = site.h(x, edge) - 0.35;
      const depth = pier.top - bottom;
      if (depth > 0.4) site.add(cyl(0.2, 0.27, depth, beams, 0, -depth / 2, 0, 6), x, pier.top, edge);
    }
  }
  const boatScale = G.assets.info("bld_boat_rowing").scale;
  for (const [x, south, yaw, size] of [[185, z - 4.9, Math.PI / 2 + 0.08, 1.15], [195, z + 5.6, -Math.PI / 2 - 0.06, 1.43]]) {
    const boat = G.assets.model("bld_boat_rowing");
    if (!boat) continue;
    boat.scale.setScalar(boatScale * size);
    site.add(boat, x, -0.17, south, yaw);
    const side = Math.sign(south - z);
    const ropeStart = z + side * (pier.halfWidth - 0.14);
    const ropeLength = Math.hypot(south - ropeStart, 0.92);
    const mooring = cyl(0.035, 0.035, ropeLength, beams, 0, 0, 0, 5);
    mooring.rotation.x = Math.atan2(south - ropeStart, -0.92);
    site.add(mooring, x + size * 1.1, 1.03, (ropeStart + south) / 2);
  }
}
