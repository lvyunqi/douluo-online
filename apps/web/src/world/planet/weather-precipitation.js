import {
  BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry,
  Mesh, ShaderMaterial, Vector2, Vector3,
} from "three";

const DESKTOP_LIMITS = [1200, 860, 540, 340];
const MOBILE_LIMITS = [640, 460, 310, 210];
const WIDTH = 42;
const HEIGHT = 26;
const CLOCK_PERIOD = 64;

// Coordinates are metres. The same seeded volume wraps around the view,
// keeping individual drops stable across horizontal camera movement.
export function createWeatherPrecipitation(scene, { mobile = false, seed = 127 } = {}) {
  const limits = mobile ? MOBILE_LIMITS : DESKTOP_LIMITS;
  const particles = new Float32Array(limits[0] * 4);
  let random = seed >>> 0;
  for (let i = 0; i < particles.length; i++) {
    random = (Math.imul(random, 1664525) + 1013904223) >>> 0;
    particles[i] = random / 4294967296;
  }

  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array([
    -1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0,
  ]), 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.setAttribute("aParticle", new InstancedBufferAttribute(particles, 4));
  geometry.instanceCount = 0;

  const uniforms = {
    uClock: { value: 0 },
    uPhase: { value: new Vector3() },
    uWind: { value: new Vector2() },
    uSnow: { value: 0 },
    uOpacity: { value: 0 },
    uNight: { value: 0 },
  };
  const material = new ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    vertexShader: `
      attribute vec4 aParticle;
      uniform float uClock, uSnow, uOpacity;
      uniform vec3 uPhase;
      uniform vec2 uWind;
      varying vec2 vCorner;
      varying float vSnow, vOpacity;

      void main() {
        float snow = 1.0 - step(uSnow, fract(aParticle.w * 267.703));
        float size = aParticle.w;
        float falls = mix(24.0 + floor(size * 11.0), 3.0 + floor(size * 4.0), snow);
        float y = (fract(aParticle.y - uClock * falls - uPhase.y) - 0.5) * ${HEIGHT.toFixed(1)};
        float fallSpeed = falls * ${(HEIGHT / CLOCK_PERIOD).toFixed(5)};
        vec2 lean = uWind / max(fallSpeed, 4.0);
        vec2 sway = 0.34 * snow * sin(6.2831853 * (uClock * vec2(13.0, 19.0) + aParticle.xz));
        vec2 xz = (fract(aParticle.xz - (uPhase.xz + lean * y + sway) / ${WIDTH.toFixed(1)}) - 0.5) * ${WIDTH.toFixed(1)};
        vec3 offset = vec3(xz.x, y + 3.5, xz.y);
        vec4 view = modelViewMatrix * vec4(offset, 1.0);
        vec2 rise = (viewMatrix * vec4(-lean.x, 1.0, -lean.y, 0.0)).xy;
        float projectedRise = length(rise);
        vec2 longAxis = projectedRise > 0.001 ? rise / projectedRise : vec2(0.0, 1.0);
        vec2 shortAxis = vec2(longAxis.y, -longAxis.x);
        float width = mix(0.017 + 0.019 * size, 0.029 + 0.061 * size, snow);
        float lengthAlong = mix((0.23 + 0.27 * size) * max(0.17, projectedRise), width, snow);
        view.xy += shortAxis * position.x * width + longAxis * position.y * lengthAlong;
        gl_Position = projectionMatrix * view;

        float distanceFade = smoothstep(1.3, 4.8, -view.z) * (1.0 - smoothstep(15.0, 21.0, length(xz)));
        float verticalFade = 1.0 - smoothstep(10.0, 12.9, abs(y));
        vCorner = position.xy;
        vSnow = snow;
        vOpacity = distanceFade * verticalFade * uOpacity * (0.53 + 0.47 * size);
      }
    `,
    fragmentShader: `
      uniform float uNight;
      varying vec2 vCorner;
      varying float vSnow, vOpacity;

      void main() {
        float streak = (1.0 - smoothstep(0.03, 1.0, abs(vCorner.x))) *
          (1.0 - smoothstep(0.22, 1.0, abs(vCorner.y)));
        float flake = 1.0 - smoothstep(0.17, 1.0, dot(vCorner, vCorner));
        vec3 rainColor = mix(vec3(0.70, 0.78, 0.82), vec3(0.18, 0.22, 0.29), uNight);
        vec3 snowColor = mix(vec3(0.89, 0.91, 0.94), vec3(0.29, 0.34, 0.43), uNight);
        float opacity = mix(0.46 * streak, 0.83 * flake, vSnow) * vOpacity;
        gl_FragColor = vec4(mix(rainColor, snowColor, vSnow), opacity);
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new Mesh(geometry, material);
  mesh.name = "Local precipitation";
  mesh.frustumCulled = false;
  mesh.renderOrder = 20;
  mesh.visible = false;
  scene.add(mesh);

  // Optional wind components are metres per second. The scalar is the sky's wind multiplier.
  function update(seconds, camera, weather, detail = 0) {
    const { rain = 0, snow = 0, wind = 1, windX = 1.7 * wind, windZ = 0.9 * wind,
      night = 0, sheltered = false } = weather;
    const intensity = Math.min(1, rain + snow);
    mesh.visible = !sheltered && intensity > 0.015;
    if (!mesh.visible) {
      geometry.instanceCount = 0;
      return;
    }

    camera.getWorldPosition(mesh.position);
    const { x, y, z } = mesh.position;
    uniforms.uWind.value.set(windX, windZ).clampLength(0, 8.5);
    uniforms.uPhase.value.set(x % WIDTH, ((y + 3.5) % HEIGHT) / HEIGHT + 0.5, z % WIDTH);
    uniforms.uClock.value = (seconds % CLOCK_PERIOD) / CLOCK_PERIOD;
    uniforms.uSnow.value = snow / (rain + snow);
    uniforms.uNight.value = night;
    uniforms.uOpacity.value = Math.min(1, intensity / 0.20);
    geometry.instanceCount = Math.ceil((limits[detail] ?? limits[0]) * intensity);
  }

  return {
    update,
    stats() { return { particles: geometry.instanceCount, draws: Number(mesh.visible) }; },
    dispose() {
      mesh.removeFromParent();
      mesh.visible = false;
      geometry.instanceCount = 0;
      geometry.dispose();
      material.dispose();
    },
  };
}
