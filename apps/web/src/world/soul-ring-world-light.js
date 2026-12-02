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
  mvSoulOutgoing: { value: new T.Vector4() },
  mvSoulRanges: { value: new T.Vector4() },
  mvSoulAxis: { value: new T.Vector2(1, 0) },
  mvSoulStrength: { value: new T.Vector4() },
  mvSoulOcclusion: { value: null },
};

export const SOUL_LIGHT_GLSL = /* glsl */`
uniform vec4 mvSoulOrigin;
uniform vec3 mvSoulColor, mvSoulAccent;
uniform vec4 mvSoulStrength, mvSoulOutgoing, mvSoulRanges;
uniform vec2 mvSoulAxis;
uniform sampler2D mvSoulOcclusion;
float mvSoulAngle(vec3 delta) {
  return atan(delta.z, delta.x);
}
float mvSoulVisibility(vec3 delta) {
  float range = length(delta.xz);
  if (range < 0.28) return 1.0;
  float bearing = fract(mvSoulAngle(delta) / 6.2831853 + 1.0);
  float occlusion = texture2D(mvSoulOcclusion, vec2(bearing, 0.5)).r * ${MAX_REACH.toFixed(1)};
  return 1.0 - 0.92 * smoothstep(occlusion + 0.24, occlusion + 1.35 + 0.055 * range, range);
}
vec2 mvSoulWeights(vec3 direction, bool discrete) {
  if (mvSoulStrength.z <= 0.0) return vec2(1.0, 0.0);
  float bearing = dot(direction.xz, mvSoulAxis) / max(length(direction.xz), 0.8);
  if (discrete) return smoothstep(vec2(0.12), vec2(0.9), vec2(bearing, -bearing));
  // Surface colors take over from each other at the seam without losing total weight.
  float primary = smoothstep(-0.48, 0.48, bearing);
  return vec2(primary, 1.0 - primary);
}
float mvSoulFalloff(float distanceToLight, float reach) {
  float relative = distanceToLight / max(0.01, reach);
  float near = distanceToLight / 5.0;
  return (1.0 - smoothstep(0.04, 1.0, relative)) * (0.10 + 0.90 / (1.0 + near * near));
}
vec3 mvSoulIrradiance(vec3 direction, float distanceToLight, bool discrete) {
  vec2 weights = mvSoulWeights(direction, discrete);
  vec3 light = mvSoulColor * (mvSoulStrength.x * weights.x * mvSoulFalloff(distanceToLight, mvSoulRanges.x));
  if (mvSoulStrength.z > 0.0)
    light += mvSoulAccent * (mvSoulStrength.z * weights.y * mvSoulFalloff(distanceToLight, mvSoulRanges.y));
  if (mvSoulOutgoing.a > 0.0)
    light += mvSoulOutgoing.rgb * (mvSoulOutgoing.a * mvSoulFalloff(distanceToLight, mvSoulRanges.z));
  return light;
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
  const count = 8, sections = 6;
  for (let index = 0; index < count; index++) {
    const angle = (index + .31 * Math.sin(index * 2.4 + .7)) / count * TAU;
    const reach = .5 + .5 * (.5 + .5 * Math.sin(index * 2.4 + .4));
    const lift = .08 + .24 * (.5 + .5 * Math.cos(index * 2.4 + 1));
    const weight = .48 + .52 * (.5 + .5 * Math.cos(index * 3.1 + .5));
    const spread = .75 + .55 * (.5 + .5 * Math.sin(index * 1.9));
    const first = positions.length / 3;
    for (let section = 0; section <= sections; section++) {
      for (const across of [-1, 1]) {
        positions.push(Math.cos(angle), lift, Math.sin(angle));
        ribbon.push(section / sections, across);
        variation.push(reach, weight, spread);
      }
    }
    for (let section = 0; section < sections; section++) {
      const left = first + section * 2;
      indices.push(left, left + 1, left + 2, left + 2, left + 1, left + 3);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("ribbon", new T.Float32BufferAttribute(ribbon, 2));
  geometry.setAttribute("variation", new T.Float32BufferAttribute(variation, 3));
  geometry.setIndex(indices);
  const material = new T.ShaderMaterial({
    uniforms: { ...soulLightUniforms, mvSoulShadowPass: { value: false } },
    blending: T.AdditiveBlending,
    transparent: true, depthWrite: false, toneMapped: false, side: T.DoubleSide, forceSinglePass: true,
    vertexShader: /* glsl */`
      uniform vec4 mvSoulOrigin, mvSoulStrength;
      attribute vec2 ribbon;
      attribute vec3 variation;
      varying vec2 vRibbon;
      varying vec3 vDelta;
      varying vec3 vBeamDirection;
      varying float vBright;
      void main() {
        vRibbon = ribbon;
        vBright = variation.y;
        float turn = 0.035 * sin(mvSoulStrength.w * 0.36 + variation.x * 19.0);
        vec3 axis = normalize(vec3(position.x * cos(turn) - position.z * sin(turn), position.y,
          position.x * sin(turn) + position.z * cos(turn)));
        vBeamDirection = axis * 8.0;
        float range = clamp(mvSoulOrigin.w * 0.39, 4.0, 18.0) * variation.x;
        float distance = 0.75 + (0.1 + ribbon.x) * range;
        vec3 across = cross(axis, cameraPosition - mvSoulOrigin.xyz);
        if (dot(across, across) < 0.01) across = vec3(-axis.z, 0.0, axis.x);
        float width = variation.z * (0.63 + ribbon.x * 1.75 + distance * 0.11);
        vDelta = axis * distance + normalize(across) * ribbon.y * width;
        gl_Position = projectionMatrix * viewMatrix * vec4(mvSoulOrigin.xyz + vDelta, 1.0);
      }
    `,
    fragmentShader: /* glsl */`
      varying vec2 vRibbon;
      varying vec3 vDelta;
      varying vec3 vBeamDirection;
      varying float vBright;
      uniform bool mvSoulShadowPass;
      ${SOUL_LIGHT_GLSL}
      void main() {
        float across = 1.0 - smoothstep(0.14, 1.0, abs(vRibbon.y));
        float along = smoothstep(0.0, 0.31, vRibbon.x) * (1.0 - smoothstep(0.38, 1.0, vRibbon.x));
        vec3 side = vec3(-vDelta.z, 0.0, vDelta.x) * 0.045;
        float aperture = 0.5 * mvSoulVisibility(vDelta) +
          0.25 * (mvSoulVisibility(vDelta - side) + mvSoulVisibility(vDelta + side));
        float mist = smoothstep(0.17, 0.96, aperture) * along * across * vBright;
        float distanceToLight = length(vDelta);
        if (mvSoulShadowPass) {
          float gain = 0.32 * mvSoulStrength.y * mvSoulFalloff(distanceToLight, mvSoulRanges.w);
          gl_FragColor = vec4(0.012, 0.014, 0.022, gain * mist);
        } else {
          vec3 spectrum = mvSoulIrradiance(vBeamDirection, distanceToLight, true);
          float peak = max(spectrum.r, max(spectrum.g, spectrum.b));
          float gain = min(0.19, peak * 0.064);
          gl_FragColor = vec4(spectrum / max(peak, 0.001), gain * mist);
        }
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.name = "Soul ring light shafts";
  mesh.frustumCulled = false;
  mesh.renderOrder = 8;
  mesh.visible = false;
  const shadow = mesh.clone();
  shadow.name = "Soul ring shadow shafts";
  shadow.renderOrder = 7;
  shadow.material = material.clone();
  shadow.material.blending = T.NormalBlending;
  shadow.material.uniforms = { ...soulLightUniforms, mvSoulShadowPass: { value: true } };
  return { shafts: mesh, shadow };
}

export function createSoulRingWorldLight(scene, world) {
  const texture = new T.DataTexture(new Uint8Array(DIRECTIONS), DIRECTIONS, 1, T.RedFormat);
  texture.minFilter = texture.magFilter = T.LinearFilter;
  texture.wrapS = T.RepeatWrapping;
  texture.image.data.fill(255);
  texture.needsUpdate = true;
  soulLightUniforms.mvSoulOcclusion.value = texture;
  const { mvSoulOrigin, mvSoulColor, mvSoulAccent, mvSoulStrength, mvSoulOutgoing, mvSoulRanges, mvSoulAxis } = soulLightUniforms;
  const ranges = new Float32Array(DIRECTIONS);
  const last = new T.Vector4();
  let blocked = 0, firstBlock = MAX_REACH, lastAt = -Infinity;
  const { shafts, shadow } = createShafts();
  scene.add(shadow, shafts);
  return {
    update(light, origin) {
      if (!light || !(light.primary.intensity || light.accent.intensity || light.outgoing.intensity || light.darkness)) {
        mvSoulOrigin.value.w = 0;
        mvSoulStrength.value.set(0, 0, 0, 0);
        mvSoulOutgoing.value.w = 0;
        shafts.visible = shadow.visible = false;
        last.w = 0;
        return;
      }
      const { primary, accent, outgoing, darkness, darkReach, axis, height, time } = light;
      const rangeByColor = mvSoulRanges.value.set(primary.intensity ? primary.reach : 0, accent.intensity ? accent.reach : 0,
        outgoing.intensity ? outgoing.reach : 0, darkness ? darkReach : 0);
      const reach = Math.max(rangeByColor.x, rangeByColor.y, rangeByColor.z, rangeByColor.w);
      const at = mvSoulOrigin.value.set(origin.x, origin.y + height, origin.z, reach);
      mvSoulColor.value.copy(primary.color);
      mvSoulAccent.value.copy(accent.color);
      mvSoulOutgoing.value.set(outgoing.color.r, outgoing.color.g, outgoing.color.b, outgoing.intensity);
      mvSoulAxis.value.copy(axis);
      mvSoulStrength.value.set(primary.intensity, darkness, accent.intensity, time);
      if (!last.w || Math.abs(at.w - last.w) > 2 || Math.hypot(at.x - last.x, at.y - last.y, at.z - last.z) > .58 ||
          Math.abs(time - lastAt) > .32) {
        ({ blocked, firstBlock } = sampleOcclusion(world, at, texture, ranges));
        last.copy(at);
        lastAt = time;
      }
      shafts.visible = Math.max(primary.intensity, accent.intensity, outgoing.intensity) > .75;
      shadow.visible = darkness > .025;
    },
    inspect: () => ({ blockedDirections: last.w ? blocked : 0, directionSamples: DIRECTIONS,
      firstBlock: last.w && blocked ? firstBlock : null, shafts: shafts.visible || shadow.visible,
      coloredShafts: shafts.visible, shadowShafts: shadow.visible }),
  };
}
