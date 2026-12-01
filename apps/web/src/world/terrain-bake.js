import { bakeGet, bakePut } from "../reference/majo-world/core/bakecache.js";

export async function prepareTerrainField(workerFinished) {
  let used = false;
  const cached = await bakeGet("terrain-data");
  try {
    if (cached) return { buffer: cached, source: "cache" };
    if (typeof Worker === "undefined") return null;
    return await new Promise((resolve) => {
      const worker = new Worker(new URL("./terrain-bake.worker.js", import.meta.url), { type: "module" });
      const finish = (result) => {
        clearTimeout(timer);
        worker.terminate();
        resolve(result);
      };
      const timer = setTimeout(() => finish(null), 25000);
      worker.onerror = () => finish(null);
      worker.onmessage = ({ data }) => {
        used = true;
        if (data instanceof ArrayBuffer) {
          bakePut("terrain-data", data);
          finish({ buffer: data, source: "worker" });
        } else finish(null);
      };
    });
  } catch {
    return null;
  } finally {
    workerFinished(used);
  }
}
