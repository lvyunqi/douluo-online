import { BufferGeometry, Float32BufferAttribute, Group, Mesh, ShaderMaterial, UniformsLib, UniformsUtils } from "three";
import { smoothstep } from "../../reference/majo-world/core/util.js";
import { starDouCreeks, starDouLake as lake, starDouLakeDistance, starDouLakeEdge } from "./star-dou-hydrology.js";

function waterMaterial() {
  return new ShaderMaterial({
    name: "star-dou-water",
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    fog: true,
    uniforms: { ...UniformsUtils.clone(UniformsLib.fog), uTime: { value: 0 }, uNight: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute vec4 aWater;
      varying vec4 vWater;
      varying vec3 vLocal;
      varying vec3 vEye;
      #include <fog_pars_vertex>
      void main() {
        vWater = aWater;
        vLocal = position;
        vec4 world = modelMatrix * vec4(position, 1.0);
        vEye = cameraPosition - world.xyz;
        vec4 mvPosition = viewMatrix * world;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uNight;
      varying vec4 vWater;
      varying vec3 vLocal;
      varying vec3 vEye;
      #include <common>
      #include <fog_pars_fragment>
      void main() {
        vec2 p = vLocal.xz;
        float shore = smoothstep(.66, 1.0, vWater.x);
        float stream = vWater.z;
        float wave = sin(dot(p, vec2(.92, .48)) + uTime * .86);
        wave *= sin(dot(p, vec2(-.19, 1.31)) - uTime * 1.13);
        float dapple = .5 + .5 * sin(p.x * .13 + p.y * .16) * sin(p.x * .22 - p.y * .098);
        float current = sin(vWater.y * 2.8 - uTime * 4.4 + 1.6 * wave) * wave;
        float reflectSky = pow(1.0 - clamp(normalize(vEye).y + .032 * wave, 0.0, 1.0), 2.3);
        vec3 deep = vec3(.022, .15, .13);
        vec3 shallows = vec3(.064, .27, .183);
        vec3 sky = mix(vec3(.09, .25, .20), vec3(.35, .53, .42), dapple);
        vec3 col = mix(deep, shallows, max(shore, .36 * stream));
        col = mix(col, sky, reflectSky * .75);
        float ripples = smoothstep(.77, 1.0, wave) * (.02 + .064 * reflectSky);
        float riffles = smoothstep(.57, .96, current) * stream * (.07 + shore * .13);
        col += vec3(.66, .89, .82) * (ripples + riffles);
        col *= mix(vec3(1.0), vec3(.30, .40, .60), uNight * .82);
        float alpha = mix(.64, .91, reflectSky) * (1.0 - .73 * smoothstep(.96, 1.02, vWater.x));
        gl_FragColor = vec4(col, alpha * vWater.w);
        #include <fog_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

function buildSurface(mobile) {
  const positions = [], water = [], indices = [];
  function vertex(x, y, z, bank, length, flow, fade = 1) {
    positions.push(x, y, z);
    water.push(bank, length, flow, fade);
  }

  const slices = mobile ? 40 : 64;
  const rings = [0.56, 0.84, 0.95, 1.017];
  vertex(0, 0.016, 0, 0, 0, 0);
  for (const [band, radius] of rings.entries()) {
    for (let i = 0; i < slices; i++) {
      const theta = i * Math.PI * 2 / slices, x = Math.cos(theta), z = Math.sin(theta);
      const edge = radius * starDouLakeEdge(x, z);
      vertex(x * edge * lake.rx, 0.016, z * edge * lake.rz, radius, 0, 0);
      const at = 1 + band * slices + i;
      const next = 1 + band * slices + (i + 1) % slices;
      if (!band) indices.push(0, next, at);
      else indices.push(at - slices, next - slices, at, next - slices, next, at);
    }
  }

  for (const points of starDouCreeks) {
    const lanes = mobile ? 2 : 4;
    let length = 0;
    for (const [i, point] of points.entries()) {
      const { x, z, level, width } = point;
      const before = points[Math.max(0, i - 1)], after = points[Math.min(points.length - 1, i + 1)];
      const dx = after.x - before.x, dz = after.z - before.z;
      const tangentLength = Math.hypot(dx, dz);
      const halfWidth = width * 1.12;
      length += Math.hypot(x - before.x, z - before.z);
      for (let lane = 0; lane <= lanes; lane++) {
        const across = lane / lanes * 2 - 1;
        const u = x - dz / tangentLength * halfWidth * across;
        const v = z + dx / tangentLength * halfWidth * across;
        const fade = smoothstep(-4, 0.7, starDouLakeDistance(u, v)) * smoothstep(0, 3, length);
        const at = positions.length / 3;
        vertex(u - lake.x, level - lake.level + 0.034, v - lake.z, Math.abs(across) * 1.018, length, 1, fade);
        if (i && lane) {
          const prev = at - lanes - 1;
          indices.push(prev - 1, prev, at - 1, prev, at, at - 1);
        }
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("aWater", new Float32BufferAttribute(water, 4));
  geometry.setIndex(indices);
  return geometry;
}

/** Coordinates are relative to the surface at the centre of the lake. */
export function buildStarDouWater({ mobile = false } = {}) {
  const group = new Group();
  group.name = "star-dou-life-lake";
  const surface = new Mesh(buildSurface(mobile), waterMaterial());
  surface.renderOrder = 2;
  group.add(surface);
  return {
    group,
    update(seconds, night = 0) {
      surface.material.uniforms.uTime.value = seconds;
      surface.material.uniforms.uNight.value = night;
    },
    stats: () => ({ meshes: 1, triangles: surface.geometry.index.count / 3, level: lake.level, creeks: starDouCreeks.length }),
    dispose() {
      group.removeFromParent();
      surface.geometry.dispose();
      surface.material.dispose();
    },
  };
}

export function createStarDouWaterLayer(scene, { mobile = false } = {}) {
  const range = mobile ? 370 : 470;
  let asset;
  return {
    update(camera, seconds, night) {
      const { x, y, z } = camera.position;
      const visible = (x - lake.x) ** 2 + (y - lake.level) ** 2 + (z - lake.z) ** 2 < range ** 2;
      if (visible && !asset) {
        asset = buildStarDouWater({ mobile });
        asset.group.position.set(lake.x, lake.level, lake.z);
        scene.add(asset.group);
      }
      if (!asset) return;
      asset.group.visible = visible;
      if (visible) asset.update(seconds, night);
    },
    stats: () => asset?.group.visible ? asset.stats() : null,
  };
}
