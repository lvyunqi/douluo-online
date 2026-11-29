import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RepeatWrapping,
} from "three";
import { random } from "./painted-mesh";

// A seamless angular strip. Bake the front surface of overlapping ellipsoids
// once, so lighting can change at runtime with one filtered texture lookup.
export function cloudStrip() {
  const width = 512,
    height = 96;
  const data = new Uint8Array(width * height * 4);
  const front = new Float32Array(width * height);
  const rng = random(12091);
  function lobe(
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    depth: number,
    base: number,
    rank: number,
  ) {
    const low = Math.max(0, Math.floor(cy - ry));
    const high = Math.min(height - 1, Math.ceil(cy + ry));
    for (let y = low; y <= high; y++) {
      const ny = (y + 0.5 - cy) / ry;
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const nx = (x + 0.5 - cx) / rx;
        const q = 1 - nx * nx - ny * ny;
        if (q <= 0) continue;
        // Undersides share a gently uneven base. Each dome retains its own rim.
        const bottom = y + 0.5 - base - 0.7 * Math.sin(x * 0.35);
        if (bottom < 0) continue;
        const z = Math.sqrt(q);
        const index = y * width + (((x % width) + width) % width);
        const surface = z * depth;
        if (surface <= front[index]) continue;
        front[index] = surface;
        const offset = index * 4;
        const alpha = Math.min(1, q * Math.min(rx, ry), bottom);
        data[offset] = Math.round(alpha * 127.5 * (1 + nx));
        data[offset + 1] = Math.round(
          alpha *
            127.5 *
            (1 + Math.max(-1, ny - Math.max(0, 1 - bottom / 3) * 0.45)),
        );
        data[offset + 2] = Math.round(rank * alpha);
        data[offset + 3] = Math.round(255 * alpha);
      }
    }
  }
  for (let row = 0; row < 3; row++) {
    const count = [9, 7, 5][row],
      stride = width / count;
    for (let group = 0; group < count; group++) {
      const cx = (group + 0.2 + rng() * 0.55) * stride;
      const base = [3, 25, 57][row] + rng() * 4;
      const span = stride * (0.17 + rng() * 0.19);
      const lift = (5 + row * 2.3) * (0.9 + rng() * 0.44);
      const crown = rng() * 0.8 - 0.4;
      const rank = Math.round((0.15 + rng() * 1.47) * 140);
      lobe(cx, base + 2, span, lift * 0.62, 3, base, rank);
      for (let n = 0; n < 7; n++) {
        const t = (n - 3) * 0.28;
        const h =
          lift * (1.21 - 0.68 * Math.abs(t - crown)) * (0.76 + rng() * 0.5);
        lobe(
          cx + t * span,
          base + h * 0.52,
          span * (0.19 + rng() * 0.19),
          h,
          4 + rng() * 3,
          base,
          rank,
        );
      }
    }
  }
  const texture = new DataTexture(data, width, height);
  texture.wrapS = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

// Intersect a world ray with the cloud deck at y=240. Multiplying through
// by ray.y avoids division near the horizon. All passes use the map centre
// as their angular origin, so an orbiting camera cannot drag a ground shadow.
export const cloudField = `
uniform sampler2D cloudMap;
uniform float uClouds,uCloudDrift;
vec3 deckRay(vec3 origin,vec3 ray){
  return normalize(vec3(origin.x-320.,240.,origin.z-192.)*ray.y+
    vec3(ray.x,0.,ray.z)*(240.-origin.y));
}
vec2 cloudAngular(vec3 ray){
  float azimuth=atan(ray.z,ray.x)*.15915494+.5;
  float elevation=min((ray.y-.015)/.615,.46+(ray.y-.2979)*.78);
  return vec2(azimuth,elevation);
}
vec2 cloudUV(vec2 angular){
  float elevation=angular.y;
  // The empty strips between banks let their velocities differ without
  // tearing a silhouette. Integer velocities keep the wrapped phase seamless.
  float speed=1.+step(23./96.,elevation)+step(54./96.,elevation);
  float advected=angular.x+uCloudDrift*speed;
  float swell=sin(6.2831853*(advected*7.+uCloudDrift*11.));
  return vec2(advected,elevation+swell*.005);
}
float rankedCoverage(vec4 sampleInk){
  float rank=sampleInk.b/max(.004,sampleInk.a)*1.72;
  return sampleInk.a*smoothstep(rank-.14,rank+.02,uClouds);
}
`;

export const cloudShader =
  cloudField +
  `
vec3 paintClouds(vec3 sky,vec3 origin,vec3 viewRay,vec3 lightDir,float day,float dusk,float gain){
  if(viewRay.y<.008 || uClouds<=0. || gain<=0.) return sky;
  vec3 ray=deckRay(origin,viewRay);
  vec2 angular=cloudAngular(ray),uv=cloudUV(angular);
  // Give the mip sampler continuous derivatives across the longitude seam.
  vec2 dx=dFdx(angular),dy=dFdy(angular);
  dx.x-=round(dx.x);dy.x-=round(dy.x);
  vec4 cloud=textureGrad(cloudMap,uv,dx,dy);
  if(cloud.a<.004) return sky;
  float coverage=smoothstep(.27,.69,cloud.a)*rankedCoverage(cloud)/cloud.a;
  if(coverage<.004) return sky;
  vec2 normal=cloud.rg/cloud.a*2.-1.;
  vec2 east=vec2(-ray.z,ray.x)*inversesqrt(max(.000001,dot(ray.xz,ray.xz)));
  float side=dot(lightDir.xz,east);
  float light=normal.y*.65+normal.x*side*.52+lightDir.y*.17;
  float mid=smoothstep(-.29,-.16,light),rim=smoothstep(.29,.40,light);
  vec3 shade=mix(vec3(.044,.072,.13),vec3(.32,.43,.55),day);
  vec3 cap=mix(vec3(.14,.20,.31),vec3(.97,.95,.87),day);
  shade=mix(shade,vec3(.32,.20,.29),dusk*.65);
  cap=mix(cap,vec3(1.,.57,.34),dusk*.86);
  vec3 ink=mix(shade,cap,.48*mid+.52*rim);
  return mix(sky,ink,min(1.,coverage*gain));
}`;
