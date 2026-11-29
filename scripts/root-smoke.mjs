import assert from "node:assert/strict";
import { createServer } from "vite";

const vite = await createServer({
  optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, hmr: false },
  appType: "custom",
});
try {
  const load = (name) => vite.ssrLoadModule("/apps/web/src/" + name + ".ts");
  const { treeSites, treeSpecies, treeSize } = await load("botany");
  const { rootedTrunk } = await load("tree-roots");
  const { random } = await load("painted-mesh");
  for (const [map, sites] of treeSites.entries()) {
    const placed = [];
    for (const [x, z, floor, id, growth] of sites) {
      const species = treeSpecies[id],
        r = random(x * 512 + z + map * 3517);
      const { height, radius } = treeSize(floor, growth, species);
      const az = r() * 2 * Math.PI,
        lean = height * species.lean;
      const dx = lean * Math.cos(az),
        dz = lean * Math.sin(az);
      const edges = new Map();
      let pigment = 0;
      rootedTrunk(
        {
          tri(a, b, c, _color, _tone, marks = []) {
            pigment += marks.reduce((sum, v) => sum + v, 0);
            for (const [p, q] of [
              [a, b],
              [b, c],
              [c, a],
            ]) {
              const key = [p.join(","), q.join(",")].sort().join("|");
              const edge = edges.get(key) ?? {
                count: 0,
                buried: p[1] < -0.02 && q[1] < -0.02,
              };
              edge.count++;
              edges.set(key, edge);
            }
          },
        },
        x,
        z,
        radius,
        [x + dx, height * 0.43, z + dz],
        [x + 1.35 * dx, height, z + 1.35 * dz],
        az,
        growth >= 145 ? 7 : 4,
        species,
        r,
      );
      assert.ok(pigment > 0, id + " lost its splat weights");
      for (const { count, buried } of edges.values()) {
        assert.equal(count, buried ? 1 : 2, id + " has an exposed seam");
      }
      const reach = 2.66 * radius;
      for (const other of placed)
        assert.ok(
          Math.hypot(x - other.x, z - other.z) > reach + other.reach,
          id + " overlaps another root skirt",
        );
      placed.push({ x, z, reach });
    }
  }
  console.log(
    "Verified root seams, pigment and planting clearance on both maps.",
  );
} finally {
  await vite.close();
}
