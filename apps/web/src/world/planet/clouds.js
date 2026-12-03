import * as T from "three";

const WIDTH = 128;
const HEIGHT = 64;
const RADIUS = 1.023;
const { smoothstep } = T.MathUtils;
const REFRESH_MS = 20_000;

export function createAtlasClouds(requestDraw) {
  const texture = new T.DataTexture(null, WIDTH, HEIGHT, T.RedFormat);
  texture.wrapS = T.RepeatWrapping;
  texture.minFilter = T.LinearFilter;
  texture.magFilter = T.LinearFilter;
  const opacity = { value: 0 };
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { densityMap: { value: texture }, opacity },
    vertexShader: `
      varying vec2 cloudUv;
      varying vec3 cloudNormal;
      void main() {
        cloudUv = uv;
        cloudNormal = mat3(modelMatrix) * normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D densityMap;
      uniform float opacity;
      varying vec2 cloudUv;
      varying vec3 cloudNormal;
      void main() {
        float density = texture2D(densityMap, cloudUv).r;
        float sunlight = smoothstep(-0.52, 0.8, dot(normalize(cloudNormal), normalize(vec3(2.0, 3.0, 1.0))));
        vec3 color = mix(vec3(0.64, 0.75, 0.81), vec3(0.98, 0.99, 1.0), sunlight);
        gl_FragColor = vec4(color, opacity * density);
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new T.Mesh(new T.SphereGeometry(RADIUS, 80, 48), material);
  mesh.visible = false;
  let nextFetch = 0, pending = false, serverTime = null;

  async function refresh() {
    pending = true;
    let delay = REFRESH_MS;
    try {
      const response = await fetch("/api/v1/world/weather", {
        signal: AbortSignal.timeout(5000),
      });
      const stamp = Number(response.headers.get("x-weather-time"));
      if (!response.ok || !Number.isSafeInteger(stamp) || stamp <= 0) return;
      const data = new Uint8Array(await response.arrayBuffer());
      if (data.length !== WIDTH * HEIGHT) return;
      if (stamp !== serverTime) {
        texture.image.data = data;
        texture.needsUpdate = true;
        serverTime = stamp;
      }
      const maxAge = response.headers.get("cache-control")?.match(/(?:^|,\s*)max-age=(\d+)/);
      const age = Number(response.headers.get("age")) || 0;
      if (maxAge) delay = Math.min(REFRESH_MS, Math.max(1000, (Number(maxAge[1]) - age) * 1000));
    } catch {
      // Keep the last valid cloud map until the next refresh.
    } finally {
      nextFetch = performance.now() + delay;
      pending = false;
      requestDraw();
    }
  }

  return {
    mesh,
    get serverTime() { return serverTime; },
    update(now, camera, orbitDistance, playing) {
      const distance = orbitDistance - 1;
      const span = distance / camera.zoom;
      const clearPeaks = smoothstep(distance, 0.029, 0.072);
      opacity.value = clearPeaks * (0.17 + 0.33 * smoothstep(span, 0.10, 0.70));
      const inView = opacity.value > 0.01;
      mesh.visible = inView && serverTime !== null;
      if (!inView || !playing || pending) return;
      if (now >= nextFetch) {
        void refresh();
      } else {
        return nextFetch - now;
      }
    },
  };
}
