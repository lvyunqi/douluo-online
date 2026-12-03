import { readFlightSpace } from "./flight-space.js";

readFlightSpace().then((space) => {
  postMessage({ space }, space.layers.map((layer) => layer.samples.buffer));
}).catch((error) => {
  postMessage({ error: error.message || "飞行地图准备失败" });
});
