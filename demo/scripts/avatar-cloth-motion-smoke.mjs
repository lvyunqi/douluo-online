import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createServer } from "vite";

// Source-based verification runs in CI. Continuous playback exercises inertia,
// coherent panels and release from moving legs, which static seeks cannot cover.
const loader = await createServer({
  configFile: false,
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
try {
  const { ValleyAvatarRig } = await loader.ssrLoadModule("/apps/web/src/avatar/valley-rig.ts");
  const { AvatarCloth } = await loader.ssrLoadModule("/apps/web/src/avatar/cloth.ts");
  const { femaleAvatarBindPoint, fitFemaleAvatar } = await loader.ssrLoadModule("/apps/web/src/avatar/female-profile.ts");
  const { clothCapsules } = await loader.ssrLoadModule("/apps/web/src/avatar/cloth-collision.ts");
  const bytes = await readFile(new URL("../apps/asset-lab/src/assets/motion/painted-valley-clips.glb", import.meta.url));
  const asset = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset+bytes.byteLength), "");
  const rig = new ValleyAvatarRig(asset.scene,asset.animations);
  const cloth = new AvatarCloth(rig.matrices,femaleAvatarBindPoint,fitFemaleAvatar);
  const sequence = ["Idle","Walk","Run","Sprint","Jump_Start","Jump_Loop","Jump_Land","Run","Idle"];
  // Check actual clip names before running so an asset change fails explicitly.
  for (const name of sequence) assert.ok(asset.animations.some(clip => clip.name === name),name);
  const results = [];
  for (const outfit of ["hanfu","ginkgo","academy"]) {
    for (const hz of [30,60,120,240]) {
      for (const scenario of [
        { name: "transitions", clips: sequence, span: .6 },
        { name: "sustained-run", clips: ["Run"], span: 4 },
      ]) {
        cloth.setOutfit(outfit,true);
        let maxStretch = 1, penetration = 0, maxStep = 0, previous, worstFrame;
        const positions = cloth.texture.image.data;
        const step = 1/hz, duration = scenario.clips.length*scenario.span;
        for (let frame = 0; frame <= Math.round(duration*hz); frame++) {
          const seconds = frame*step;
          const clip = scenario.clips[Math.min(scenario.clips.length-1,Math.floor(seconds/scenario.span))];
          const reset = frame === 0;
          const heading = scenario.name === "transitions" ? .65*Math.sin(seconds*1.3) : 65*Math.PI/180;
          rig.sample(clip,seconds,reset ? 0 : step,1,heading,true,reset,1.2);
          cloth.sample(seconds,1.2,reset ? 0 : step,reset,rig.yaw);
          const metrics = cloth.inspect();
          if (metrics.maxStretch > maxStretch) {
            maxStretch = metrics.maxStretch;
            const solver = cloth.current.solver;
            let ratio = 1, edge;
            solver.options.edges.forEach((candidate,i) => {
              if (candidate.compliance > 1e-7 || candidate.restLength !== undefined) return;
              const a = candidate.a*3, b = candidate.b*3, p = solver.rendered;
              const stretch = Math.hypot(p[a]-p[b],p[a+1]-p[b+1],p[a+2]-p[b+2])/solver.lengths[i];
              if (stretch > ratio) {
                ratio = stretch;
                edge = { a: candidate.a, b: candidate.b, length: solver.lengths[i],
                  positionA: Array.from(p.subarray(a,a+3)), positionB: Array.from(p.subarray(b,b+3)) };
              }
            });
            worstFrame = { frame, clip, seconds, edge };
          }
          for (let at = 0; at < positions.length; at += 4) {
            const p = positions.subarray(at,at+3);
            assert.ok(p.every(Number.isFinite),`${outfit} ${clip} finite at ${hz} Hz`);
            if (previous) maxStep = Math.max(maxStep,Math.hypot(p[0]-previous[at],p[1]-previous[at+1],p[2]-previous[at+2]));
            if (at < 32*4) continue; // Pinned waist stays on the garment attachment.
            for (const { a, b, radius } of clothCapsules) {
              const start = metrics.colliders[a], end = metrics.colliders[b];
              const axis = end.map((value,i) => value-start[i]);
              const length2 = axis.reduce((sum,value) => sum+value*value,0);
              const t = Math.max(0,Math.min(1,axis.reduce((sum,value,i) => sum+(p[i]-start[i])*value,0)/length2));
              const distance = Math.hypot(...p.map((value,i) => value-start[i]-axis[i]*t));
              penetration = Math.max(penetration,radius-distance);
            }
          }
          previous = positions.slice();
        }
        results.push({outfit,hz,scenario:scenario.name,maxStretch,penetration,maxStep,worstFrame});
        console.log(JSON.stringify(results.at(-1)));
      }
    }
  }
  cloth.dispose(); rig.dispose();
  console.log("Connected cloth continuous playback",results);
  for (const result of results) {
    assert.ok(result.penetration < .001,JSON.stringify(result));
    assert.ok(result.maxStretch < 1.2,JSON.stringify(result));
    assert.ok(result.maxStep < 3,JSON.stringify(result));
  }
} finally { await loader.close(); }
