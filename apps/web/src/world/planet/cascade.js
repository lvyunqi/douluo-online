import { BufferGeometry, CircleGeometry, Float32BufferAttribute, Group, Mesh } from "three";
import { mulberry32 } from "../../reference/majo-world/core/util.js";
import { lfMats, LU, Puffs } from "../../reference/majo-world/world/landforms/lfmats.js";
import { fallRibbon, poolMaterial } from "../../reference/majo-world/world/landforms/setpieces.js";
import { haotianCascade as site, poolEdgeScale, poolXScale, poolZScale } from "./cascade-layout.js";

function createRunnel() {
  const positions = [], indices = [];
  for (let i = 0; i < site.creek.length; i++) {
    const [u, y, halfWidth] = site.creek[i];
    positions.push(site.x + u, y, site.z - halfWidth, site.x + u, y, site.z + halfWidth);
    if (i > 0) {
      const a = (i - 1) * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  return geometry;
}

function buildCascade(mobile) {
  const group = new Group();
  group.name = "haotian-cascade";
  const { x, z, creek, pool } = site;
  const [, lip, halfWidth] = creek.at(-1);
  const mats = lfMats(), stillWater = poolMaterial();
  const outline = new CircleGeometry(1, 32).rotateX(-Math.PI / 2);
  const points = outline.getAttribute("position");
  for (let i = 1; i < points.count; i++) {
    const u = points.getX(i), v = points.getZ(i);
    const radius = pool.radius * poolEdgeScale(u, v);
    points.setXYZ(i, u * radius * poolXScale, 0, v * radius * poolZScale);
  }
  const basin = new Mesh(outline, stillWater);
  basin.position.set(x + pool.offset, pool.level, z);
  basin.renderOrder = 2;
  const creekMesh = new Mesh(createRunnel(), stillWater);
  creekMesh.renderOrder = 2;
  const fall = new Mesh(fallRibbon(x, z, lip, pool.level - 0.07, 1, 0, halfWidth * 2, 17), mats.fall);
  fall.renderOrder = 3;

  const disc = new CircleGeometry(1, 24).rotateX(-Math.PI / 2);
  const foamPoints = disc.getAttribute("position");
  const bands = [], color = [];
  for (let i = 0; i < foamPoints.count; i++) {
    const u = foamPoints.getX(i), v = foamPoints.getZ(i);
    foamPoints.setXYZ(i, x + 3.45 + u * 3.6, pool.level + 0.025, z + v * 4.1);
    bands.push(i === 0 ? 0 : 1, 0.72);
    color.push(0.84, 0.94, 0.99);
  }
  disc.setAttribute("aFoam", new Float32BufferAttribute(bands, 2));
  disc.setAttribute("color", new Float32BufferAttribute(color, 3));
  const foam = new Mesh(disc, mats.foam);
  foam.renderOrder = 4;
  const rand = mulberry32(0x7a29938);
  const spray = new Puffs();
  for (let i = 0; i < (mobile ? 9 : 18); i++) {
    const r = Math.sqrt(rand()) * 3.9;
    const a = rand() * Math.PI * 2;
    spray.add(x + 4.5 + r * Math.cos(a), pool.level + 0.28 + rand() * 1.5, z + r * Math.sin(a),
      0.98 + rand() * 2.1, 0.13 + rand() * 0.17, [0.88, 0.95, 1], 0.09, rand());
  }
  const mist = new Mesh(spray.build(), mats.puff);
  mist.renderOrder = 5;
  group.add(basin, creekMesh, fall, foam, mist);
  return group;
}

export function createCascadeLayer(scene, mobile) {
  let group, triangles = 0;
  return {
    update(camera) {
      const visible = (camera.position.x - site.x) ** 2 + (camera.position.z - site.z) ** 2 < 430 ** 2;
      if (visible && !group) {
        scene.add(group = buildCascade(mobile));
        for (const mesh of group.children) triangles += mesh.geometry.index.count / 3;
      }
      if (group) group.visible = visible;
    },
    stats: () => group?.visible
      ? { triangles, meshes: group.children.length, seconds: LU.uTime.value }
      : null,
  };
}
