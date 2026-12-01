import { ShaderMaterial } from "three";

export function createAtlasSurfaceMaterial() {
  return new ShaderMaterial({
    vertexColors: true,
    vertexShader: /* glsl */ `
      attribute float landHeight;
      varying float elevation;
      varying vec3 surfaceColor;
      varying vec3 surfacePoint;
      varying vec3 surfaceNormal;

      void main() {
        elevation = landHeight;
        surfaceColor = color;
        surfacePoint = (modelMatrix * vec4(position, 1.0)).xyz;
        surfaceNormal = mat3(modelMatrix) * normal;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying float elevation;
      varying vec3 surfaceColor;
      varying vec3 surfacePoint;
      varying vec3 surfaceNormal;

      float hash(vec3 p) {
        p = fract(p * 0.1031);
        p += dot(p, p.yzx + 33.33);
        return fract((p.x + p.y) * p.z);
      }

      float noise(vec3 p) {
        vec3 cube = floor(p);
        vec3 f = fract(p);
        f *= f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(hash(cube), hash(cube + vec3(1, 0, 0)), f.x),
              mix(hash(cube + vec3(0, 1, 0)), hash(cube + vec3(1, 1, 0)), f.x), f.y),
          mix(mix(hash(cube + vec3(0, 0, 1)), hash(cube + vec3(1, 0, 1)), f.x),
              mix(hash(cube + vec3(0, 1, 1)), hash(cube + vec3(1, 1, 1)), f.x), f.y),
          f.z);
      }

      float patchNoise(vec3 p, float frequency, float footprint) {
        float coverage = 1.0 - smoothstep(0.34, 1.25, frequency * footprint);
        if (coverage <= 0.0) return 0.5;
        return mix(0.5, noise(p * frequency), coverage);
      }

      void main() {
        vec3 up = normalize(surfacePoint);
        vec3 slopeNormal = normalize(surfaceNormal);
        float footprint = max(length(dFdx(up)), length(dFdy(up)));
        if (elevation < 0.0) discard;

        // The scale of the patches is anchored to the planet as tiles refine and move.
        float broad = patchNoise(up, 70.0, footprint);
        float small = patchNoise(up, 235.0, footprint);
        float grain = patchNoise(up, 915.0, footprint);
        float fine = patchNoise(up, 4900.0, footprint);
        float terrainPattern = broad * 0.63 + small * 0.31 + grain * 0.06;
        float exposure = 1.0 - clamp(dot(slopeNormal, up), 0.0, 1.0);
        float vegetation = smoothstep(0.008, 0.07, surfaceColor.g - max(surfaceColor.r, surfaceColor.b))
          * (1.0 - smoothstep(0.05, 0.31, exposure));
        float forest = smoothstep(0.45, 0.62, terrainPattern);
        vec3 albedo = surfaceColor * mix(vec3(1.0), vec3(0.56, 0.77, 0.63), forest * vegetation);
        albedo *= 1.0 + (terrainPattern - 0.5) * 0.26 + (grain - 0.5) * 0.11;
        albedo *= 1.0 + (fine - 0.5) * mix(0.06, 0.18, smoothstep(0.03, 0.45, exposure));

        const vec3 sun = vec3(0.60, 0.64, 0.48);
        float radialSun = dot(up, sun);
        float slopeSun = dot(slopeNormal, sun);
        float indirect = smoothstep(-0.42, 0.65, radialSun);
        float direct = smoothstep(-0.05, 0.88, slopeSun);
        vec3 light = mix(vec3(0.34, 0.42, 0.54), vec3(0.48, 0.54, 0.64), indirect)
          + direct * vec3(0.77, 0.69, 0.56);
        float relief = clamp(1.0 + 0.45 * (slopeSun - radialSun), 0.62, 1.25);
        vec3 shaded = albedo * light * relief;
        // Compress the highlights so sunlit snow keeps its slope detail.
        float highlight = max(shaded.r, max(shaded.g, shaded.b));
        shaded /= 1.0 + max(0.0, highlight - 0.73) * 0.78;
        gl_FragColor = vec4(shaded, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
}
