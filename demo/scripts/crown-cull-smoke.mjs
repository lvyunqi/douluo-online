import assert from "node:assert/strict";
import { createServer } from "vite";
import { Color, Frustum, Matrix4, PerspectiveCamera, Vector3 } from "three";

const vite = await createServer({
  configFile: false,
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});

try {
  const load = (name) => vite.ssrLoadModule(`/apps/web/src/${name}.ts`);
  const [{ groveArt }, { CrownLibrary }, { PlantWind }] = await Promise.all([
    load("vegetation"),
    load("leaf-brushes"),
    load("plant-wind"),
  ]);
  const uniforms = {
    uDirectVisibility: { value: 1 },
    uKeyDirection: { value: new Vector3(0, 1, 0) },
    uFogColor: { value: new Color() },
    uAmbientColor: { value: new Vector3(0.2, 0.3, 0.4) },
    uKeyColor: { value: new Vector3(1, 1, 1) },
    uLeafPigment: { value: 1 },
    uShadowStrength: { value: 0 },
    uForestDepth: { value: null },
    uShadowMatrix: { value: new Matrix4() },
    uTreeClearanceSq: { value: 0 },
  };
  const camera = new PerspectiveCamera(41, 16 / 9, 1, 1150);
  const frustum = new Frustum();
  const viewProjection = new Matrix4();
  let testedViews = 0;
  let testedCrowns = 0;

  for (let map = 0; map < 2; map++) {
    const art = groveArt(map);
    const library = new CrownLibrary();
    library.build(art.crowns, art.cameraTrees, new PlantWind(), uniforms);

    for (let view = 0; view < 72; view++) {
      const angle = (view * Math.PI * 2) / 72;
      const distance = 58 + ((view * 47) % 230);
      const targetX = 320 + Math.sin(angle * 1.7) * 180;
      const targetZ = 192 + Math.cos(angle * 1.3) * 118;
      camera.position.set(
        targetX + Math.cos(angle) * distance,
        8 + ((view * 19) % 132),
        targetZ + Math.sin(angle) * distance,
      );
      camera.lookAt(targetX, 3 + ((view * 11) % 42), targetZ);
      camera.updateMatrixWorld();
      viewProjection.multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse,
      );
      frustum.setFromProjectionMatrix(viewProjection);
      library.cull(frustum, camera.position);
      library.cullCasters(frustum);
      testedViews++;

      for (const batch of library.batches) {
        const selected = new Set([
          ...batch.nearIds.slice(0, batch.near.count),
          ...batch.farIds.slice(0, batch.far.count),
        ]);
        const casters = batch.casterIds.slice(0, batch.caster.count);
        assert.deepEqual(
          casters,
          batch.records
            .filter((record) => frustum.intersectsSphere(record.casterBounds))
            .map((record) => record.index),
        );
        let expectedCount = 0;
        for (const record of batch.records) {
          const visible = frustum.intersectsSphere(record.bounds);
          if (visible) expectedCount++;
          assert.equal(
            selected.has(record.index),
            visible,
            `map ${map}, view ${view}, crown ${record.index}`,
          );
          testedCrowns++;
        }
        assert.equal(selected.size, expectedCount);
      }
    }
  }

  console.log(
    `Crown broad-phase matched individual frustum results across ${testedViews} views and ${testedCrowns} tree checks.`,
  );
} finally {
  await vite.close();
}
