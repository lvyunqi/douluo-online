import { smoothstep } from "../../reference/majo-world/core/util.js";
import { CONTINENT_SCALE, MAP_ORIGIN_NORTH, ORIGIN_Z } from "./coordinates.js";

const WARM = 8500, COLD = 24600;
const WARM_SNOW_LINE = 1170, NORTH_SNOW_DROP = 310;
const POLAR_EDGE = 25_800, POLAR_COAST = 34_100, POLAR_SNOW_DROP = 575;
const LOWER = 260, UPPER = 100;

export function snowLine(north) {
  return WARM_SNOW_LINE - NORTH_SNOW_DROP * smoothstep(WARM, COLD, north)
    - POLAR_SNOW_DROP * smoothstep(POLAR_EDGE, POLAR_COAST, north);
}

export function alpineWeight(height, north) {
  const line = snowLine(north);
  return smoothstep(line - LOWER, line - UPPER, height);
}

export const BIOME_GLSL = /* glsl */`
float worldSnowLine(vec2 p) {
  float north = ${MAP_ORIGIN_NORTH.toFixed(1)} + (${ORIGIN_Z.toFixed(1)} - p.y) / ${CONTINENT_SCALE.toFixed(1)};
  return ${WARM_SNOW_LINE.toFixed(1)} - ${NORTH_SNOW_DROP.toFixed(1)} *
    smoothstep(${WARM.toFixed(1)}, ${COLD.toFixed(1)}, north) - ${POLAR_SNOW_DROP.toFixed(1)} *
    smoothstep(${POLAR_EDGE.toFixed(1)}, ${POLAR_COAST.toFixed(1)}, north);
}
float worldAlpine(float height, float line) {
  return smoothstep(line - ${LOWER.toFixed(1)}, line - ${UPPER.toFixed(1)}, height);
}
vec3 worldAlpineTint(vec3 color, float weight, float grain) {
  vec3 cool = mix(vec3(0.73, 0.87, 0.98), vec3(1.06, 1.03, 0.83), grain);
  return color * mix(vec3(1.0), cool, weight);
}
`;
