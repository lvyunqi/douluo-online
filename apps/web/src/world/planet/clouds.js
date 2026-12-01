import * as T from "three";

const WIDTH = 512;
const HEIGHT = 256;
const RADIUS = 1.023;
const { lerp, smoothstep } = T.MathUtils;

function hash(x, y, z) {
  let seed = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 144664877);
  seed = Math.imul(seed ^ (seed >>> 13), 1274126177);
  return ((seed ^ (seed >>> 16)) >>> 0) / 4294967296;
}

function noise(x, y, z) {
  const a = Math.floor(x), b = Math.floor(y), c = Math.floor(z);
  const u = smoothstep(x - a, 0, 1), v = smoothstep(y - b, 0, 1), w = smoothstep(z - c, 0, 1);
  return lerp(
    lerp(lerp(hash(a, b, c), hash(a + 1, b, c), u), lerp(hash(a, b + 1, c), hash(a + 1, b + 1, c), u), v),
    lerp(lerp(hash(a, b, c + 1), hash(a + 1, b, c + 1), u), lerp(hash(a, b + 1, c + 1), hash(a + 1, b + 1, c + 1), u), v),
    w,
  );
}

function cloudTexture() {
  const pixels = new Uint8Array(WIDTH * HEIGHT);
  for (let row = 0; row < HEIGHT; row++) {
    const latitude = Math.PI * ((row + 0.5) / HEIGHT - 0.5);
    const radial = Math.cos(latitude), y = Math.sin(latitude);
    for (let column = 0; column < WIDTH; column++) {
      const longitude = 2 * Math.PI * (column + 0.5) / WIDTH;
      const x = radial * Math.cos(longitude), z = radial * Math.sin(longitude);
      const warpedY = y * 17 + 3 * noise(x * 6 + 5, y * 9, z * 6);
      const front = noise(x * 8 + 4, warpedY, z * 8);
      const folds = noise(x * 18, warpedY * 1.85 + 5, z * 18 + 11);
      const detail = noise(x * 49 + 6, warpedY * 4.4, z * 49);
      const density = smoothstep(front * 0.62 + folds * 0.29 + detail * 0.09, 0.52, 0.75);
      pixels[row * WIDTH + column] = Math.round(density * 255);
    }
  }
  const texture = new T.DataTexture(pixels, WIDTH, HEIGHT, T.RedFormat);
  texture.wrapS = T.RepeatWrapping;
  texture.generateMipmaps = true;
  texture.minFilter = T.LinearMipmapLinearFilter;
  texture.magFilter = T.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export function createAtlasClouds() {
  const opacity = { value: 0 };
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { densityMap: { value: null }, opacity },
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
  return { mesh, update(seconds, camera, orbitDistance) {
    const distance = orbitDistance - 1;
    const span = distance / camera.zoom;
    const clearPeaks = smoothstep(distance, 0.029, 0.072);
    opacity.value = clearPeaks * (0.17 + 0.33 * smoothstep(span, 0.10, 0.70));
    mesh.visible = opacity.value > 0.01;
    if (!mesh.visible) return;
    material.uniforms.densityMap.value ??= cloudTexture();
    mesh.rotation.y = seconds * 0.018;
  } };
}
