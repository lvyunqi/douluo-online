import * as T from "three";

const DIRECTIONS = 128;
const MAX_REACH = 64;
const TAU = Math.PI * 2;
const rays = Array.from({ length: DIRECTIONS }, (_, index) => {
  const angle = (index + .5) / DIRECTIONS * TAU;
  return [Math.cos(angle), Math.sin(angle)];
});

export const soulLightUniforms = {
  mvSoulOrigin: { value: new T.Vector4() },
  mvSoulColor: { value: new T.Color() },
  mvSoulAccent: { value: new T.Color() },
  mvSoulStrength: { value: new T.Vector4() },
  mvSoulOcclusion: { value: null },
};

export const SOUL_LIGHT_GLSL = /* glsl */`
uniform vec4 mvSoulOrigin;
uniform vec3 mvSoulColor, mvSoulAccent;
uniform vec4 mvSoulStrength;
uniform sampler2D mvSoulOcclusion;
float mvSoulAngle(vec3 delta) {
  return atan(delta.z, delta.x);
}
float mvSoulVisibility(vec3 delta) {
  float range = length(delta.xz);
  if (range < 0.28) return 1.0;
  float bearing = fract(mvSoulAngle(delta) / 6.2831853 + 1.0);
  float occlusion = texture2D(mvSoulOcclusion, vec2(bearing, 0.5)).r * ${MAX_REACH.toFixed(1)};
  return 1.0 - 0.83 * smoothstep(occlusion + 0.24, occlusion + 1.5 + 0.055 * range, range);
}
vec3 mvSoulSpectrum(vec3 delta) {
  if (mvSoulStrength.z == 0.0 || dot(delta.xz, delta.xz) < 0.00001) return mvSoulColor;
  float lobes = 0.5 + 0.5 * cos(2.0 * mvSoulAngle(delta) - mvSoulStrength.w);
  return mix(mvSoulColor, mvSoulAccent, mvSoulStrength.z * smoothstep(0.28, 0.72, lobes));
}
float mvSoulAttenuation(vec3 delta, float distanceToLight) {
  float relative = distanceToLight / mvSoulOrigin.w;
  return (1.0 - smoothstep(0.08, 1.0, relative)) *
    mix(0.28, 1.0, exp2(-distanceToLight / 3.4)) * mvSoulVisibility(delta);
}
`;

function hitCircle(x, z, dx, dz, radius) {
  const along = x * dx + z * dz;
  const disc = along * along - (x * x + z * z - radius * radius);
  return disc > 0 ? along - Math.sqrt(disc) : Infinity;
}

function hitBox(centerX, centerZ, dx, dz, halfX, halfZ) {
  let near = -Infinity, far = Infinity;
  for (const [center, direction, half] of [[centerX, dx, halfX], [centerZ, dz, halfZ]]) {
    if (Math.abs(direction) < 1e-5) {
      if (Math.abs(center) > half) return Infinity;
      continue;
    }
    const a = (center - half) / direction, b = (center + half) / direction;
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
  }
  return near <= far ? near : Infinity;
}

function sampleOcclusion(world, at, texture, ranges) {
  ranges.fill(MAX_REACH);
  const { x, y, z, w: reach } = at;
  world.collidersNear(x, z, reach, (collider) => {
    if (y < collider.y0 - .35 || y > collider.y1 + .35) return;
    const cx = collider.x - x, cz = collider.z - z;
    const radius = collider.box ? Math.hypot(collider.hw, collider.hd) : collider.r;
    if (!(radius >= .12) || Math.hypot(cx, cz) > reach + radius) return;
    const cos = Math.cos(collider.rot || 0), sin = Math.sin(collider.rot || 0);
    const localX = cx * cos - cz * sin, localZ = cx * sin + cz * cos;
    for (let index = 0; index < DIRECTIONS; index++) {
      const [dx, dz] = rays[index];
      const hit = collider.box
        ? hitBox(localX, localZ, dx * cos - dz * sin, dx * sin + dz * cos, collider.hw, collider.hd)
        : hitCircle(cx, cz, dx, dz, radius);
      if (hit > .18 && hit < ranges[index]) ranges[index] = hit;
    }
  });
  let blocked = 0, firstBlock = MAX_REACH;
  for (let index = 0; index < DIRECTIONS; index++) {
    texture.image.data[index] = Math.round(ranges[index] / MAX_REACH * 255);
    if (ranges[index] >= reach) continue;
    blocked++;
    firstBlock = Math.min(firstBlock, ranges[index]);
  }
  texture.needsUpdate = true;
  return { blocked, firstBlock };
}

function createShafts() {
  const positions = [], ribbon = [], variation = [], indices = [];
  for (let index = 0; index < 16; index++) {
    const angle = (index + .26 * Math.sin(index * 4.8)) / 16 * TAU;
    const reach = .49 + .43 * (.5 + .5 * Math.sin(index * 2.399));
    const lift = .12 + .48 * (.5 + .5 * Math.cos(index * 2.399 + 1));
    const weight = .52 + .48 * (.5 + .5 * Math.sin(index * 3.122 + 1));
    const first = positions.length / 3;
    for (const [along, across] of [[0, -1], [0, 1], [1, -1], [1, 1]]) {
      positions.push(Math.cos(angle), lift, Math.sin(angle));
      ribbon.push(along, across);
      variation.push(reach, weight);
    }
    indices.push(first, first + 1, first + 2, first + 2, first + 1, first + 3);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("ribbon", new T.Float32BufferAttribute(ribbon, 2));
  geometry.setAttribute("variation", new T.Float32BufferAttribute(variation, 2));
  geometry.setIndex(indices);
  const material = new T.ShaderMaterial({
    uniforms: soulLightUniforms,
    transparent: true, depthWrite: false, toneMapped: false, side: T.DoubleSide, forceSinglePass: true,
    vertexShader: /* glsl */`
      uniform vec4 mvSoulOrigin, mvSoulStrength;
      attribute vec2 ribbon, variation;
      varying vec2 vRibbon;
      varying vec3 vDelta;
      varying float vBright;
      void main() {
        vRibbon = ribbon;
        vBright = variation.y;
        float turn = 0.055 * sin(mvSoulStrength.w * .58 + variation.x * 19.0);
        vec3 axis = vec3(position.x * cos(turn) - position.z * sin(turn), position.y,
          position.x * sin(turn) + position.z * cos(turn));
        float range = clamp(mvSoulOrigin.w * 0.32, 2.5, 15.0) * variation.x;
        vec3 center = axis * (0.42 + ribbon.x * range);
        vec3 across = cross(normalize(axis), normalize(cameraPosition - mvSoulOrigin.xyz - center + vec3(0.0, .001, 0.0)));
        vDelta = center + across * ribbon.y * (0.10 + ribbon.x * (0.46 + 0.028 * range));
        gl_Position = projectionMatrix * viewMatrix * vec4(mvSoulOrigin.xyz + vDelta, 1.0);
      }
    `,
    fragmentShader: /* glsl */`
      varying vec2 vRibbon;
      varying vec3 vDelta;
      varying float vBright;
      ${SOUL_LIGHT_GLSL}
      void main() {
        float across = 1.0 - smoothstep(0.0, 1.0, abs(vRibbon.y));
        float along = smoothstep(0.025, 0.21, vRibbon.x) * (1.0 - smoothstep(0.34, 1.0, vRibbon.x));
        float stripes = 0.87 + 0.13 * sin(vRibbon.x * 15.0 - mvSoulStrength.w * 1.9);
        float mist = mvSoulVisibility(vDelta) * along * across * across * stripes * vBright;
        float gain = min(0.36, mvSoulStrength.x * 0.059 + mvSoulStrength.y * 0.65);
        gl_FragColor = vec4(mvSoulSpectrum(vDelta), gain * mist);
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.name = "Soul ring light shafts";
  mesh.frustumCulled = false;
  mesh.renderOrder = 8;
  mesh.visible = false;
  return mesh;
}

export function createSoulRingWorldLight(scene, world) {
  const texture = new T.DataTexture(new Uint8Array(DIRECTIONS), DIRECTIONS, 1, T.RedFormat);
  texture.minFilter = texture.magFilter = T.LinearFilter;
  texture.wrapS = T.RepeatWrapping;
  texture.image.data.fill(255);
  texture.needsUpdate = true;
  soulLightUniforms.mvSoulOcclusion.value = texture;
  const { mvSoulOrigin, mvSoulColor, mvSoulAccent, mvSoulStrength } = soulLightUniforms;
  const ranges = new Float32Array(DIRECTIONS);
  const last = new T.Vector4();
  let blocked = 0, firstBlock = MAX_REACH, lastAt = -Infinity;
  const shafts = createShafts();
  scene.add(shafts);
  return {
    update(light, origin) {
      if (!light?.intensity) {
        mvSoulStrength.value.set(0, 0, 0, 0);
        shafts.visible = false;
        last.w = 0;
        return;
      }
      const at = mvSoulOrigin.value.set(origin.x, origin.y + light.height, origin.z, light.reach);
      mvSoulColor.value.copy(light.color);
      mvSoulAccent.value.copy(light.accent);
      mvSoulStrength.value.set(light.intensity * (1 - light.darkness), light.intensity * light.darkness * .22,
        light.split, light.time);
      if (!last.w || Math.abs(at.w - last.w) > 2 || Math.hypot(at.x - last.x, at.y - last.y, at.z - last.z) > .58 ||
          Math.abs(light.time - lastAt) > .32) {
        ({ blocked, firstBlock } = sampleOcclusion(world, at, texture, ranges));
        last.copy(at);
        lastAt = light.time;
      }
      shafts.visible = light.intensity > .88;
      shafts.material.blending = light.darkness > .5 ? T.NormalBlending : T.AdditiveBlending;
    },
    inspect: () => ({ blockedDirections: last.w ? blocked : 0, directionSamples: DIRECTIONS,
      firstBlock: last.w && blocked ? firstBlock : null, shafts: shafts.visible }),
  };
}
