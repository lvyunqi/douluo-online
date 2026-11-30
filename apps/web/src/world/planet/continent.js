import { fbm, smoothstep } from "../../reference/majo-world/core/util.js";
import { massifHeight } from "./massifs.js";

// Coastline control points traced in the supplied 637 × 358 map's pixel space.
// The narrow northern continuation is a production extension of the clipped source.
const coast = [
  [76,263],[88,253],[91,235],[104,239],[113,223],[105,211],[95,209],[90,189],
  [86,177],[91,163],[105,153],[101,144],[104,132],[113,122],[128,119],
  [139,110],[149,101],[151,91],[169,88],[187,79],[197,85],[192,101],
  [194,116],[204,131],[199,148],[209,156],[222,169],[235,165],[245,173],
  [256,171],[263,180],[281,182],[291,197],[307,189],[313,172],[298,158],
  [296,142],[289,125],[267,122],[246,112],[237,92],[233,76],[248,66],
  [268,61],[283,62],[287,44],[285,26],[303,8],[313,0],[325,-10],[364,-9],
  [368,11],[366,26],[383,25],[394,34],[411,35],[418,48],[424,67],[436,65],
  [443,48],[457,42],[469,49],[476,57],[474,38],[483,24],[495,17],[510,27],
  [521,46],[533,56],[529,65],[541,74],[540,96],[548,107],[553,123],
  [551,138],[539,149],[526,158],[513,152],[501,147],[487,160],[488,173],
  [481,185],[496,197],[503,216],[506,233],[516,244],[509,261],[493,267],
  [484,273],[469,273],[460,278],[439,272],[429,266],[427,251],[419,248],
  [404,255],[393,254],[381,249],[374,255],[362,269],[348,266],[331,257],
  [319,245],[313,236],[299,237],[295,252],[306,266],[304,277],[290,281],
  [287,300],[277,304],[269,322],[261,325],[247,308],[239,294],[234,281],
  [220,273],[217,283],[222,304],[214,310],[200,309],[190,299],[177,291],
  [165,283],[151,284],[141,290],[132,282],[124,298],[129,316],[139,327],
  [134,340],[122,350],[106,343],[97,335],[91,322],[82,316],[77,299],
  [80,288],[72,278],
];
const islands = [
  [[426,42],[429,29],[434,27],[435,38],[432,46]],
  [[449,37],[452,22],[458,20],[462,29],[459,37]],
  [[455,56],[458,48],[463,50],[465,58],[461,63]],
  [[470,276],[477,273],[481,278],[478,282],[472,282]],
  [[509,267],[513,264],[517,268],[512,273]],
  [[186,326],[191,319],[196,323],[195,329],[188,331]],
];

const WIDTH = 171;
const HEIGHT = 133;
const polygons = [coast, ...islands];
let field;

function signedDistance(x, y) {
  let distance = Infinity;
  let inside = false;
  for (const polygon of polygons) {
    let a = polygon.at(-1);
    let contains = false;
    for (const b of polygon) {
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const u = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy)));
      distance = Math.min(distance, (x - a[0] - u * dx) ** 2 + (y - a[1] - u * dy) ** 2);
      if ((a[1] > y) !== (b[1] > y) && x < a[0] + (y - a[1]) * dx / dy) contains = !contains;
      a = b;
    }
    inside ||= contains;
  }
  return Math.sqrt(distance) * (inside ? 1 : -1);
}

function distanceField() {
  if (field) return field;
  field = new Float32Array(WIDTH * HEIGHT);
  for (let y = 0; y < HEIGHT; y++)
    for (let x = 0; x < WIDTH; x++) field[y * WIDTH + x] = signedDistance(58 + x * 3, -19 + y * 3);
  return field;
}

const bell = (x, y, cx, cy, rx, ry) => Math.exp(-(((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2));
const lerp = (a, b, t) => a + (b - a) * t;

// One height function for every cube face and every LOD. Values are in metres.
export function continentalHeight(east, north) {
  if (Math.abs(east) > 51_000 || north < -38_000 || north > 39_000) return -210;
  const px = (312 + east / 96_000 * 484 - 58) / 3;
  const py = (176 - north / 70_000 * 352 + 19) / 3;
  if (px < 0 || py < 0 || px >= WIDTH - 1 || py >= HEIGHT - 1) return -210;
  const values = distanceField();
  const i = Math.floor(px), j = Math.floor(py), at = i + j * WIDTH;
  const edge = lerp(lerp(values[at], values[at + 1], px - i),
    lerp(values[at + WIDTH], values[at + WIDTH + 1], px - i), py - j);
  if (edge < -6) return -210;
  const dunes = fbm(east / 4100, north / 4100, 4);
  const ridge = bell(east, north, 1400, 23_000, 13_500, 8100)
    + 0.65 * bell(east, north, -24_000, -3500, 11_500, 17_000)
    + 0.54 * bell(east, north, 26_000, 4800, 14_800, 9600);
  const highland = 160 + ridge * (1000 + 530 * dunes) + dunes * 110 + massifHeight(east, north);
  const smoothCoast = smoothstep(-1.5, 10, edge + dunes * 1.8);
  return lerp(-210, highland, smoothCoast);
}
