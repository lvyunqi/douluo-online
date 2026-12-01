const SWEEP_MS = 5_000;
const IDLE_MS = 60_000;
const PRESSURE_IDLE_MS = 15_000;
const BUDGET_BYTES = 128 * 1024 * 1024;

function bufferSources(geometry) {
  const attributes = [
    geometry.index, ...Object.values(geometry.attributes), ...Object.values(geometry.morphAttributes).flat(),
  ].filter(Boolean);
  const buffers = new Set(attributes.map((attribute) => attribute.data ?? attribute));
  return [...buffers];
}

// BufferGeometry.dispose releases Three's GPU resources. The geometry and its
// typed arrays stay with the scene, so Three can upload them again on return.
export function trackGeometryResidency(renderer, budgetBytes = BUDGET_BYTES) {
  const tracked = new Map();
  const references = new Map();
  const nonRebuildable = new WeakSet();
  let frameTime = performance.now(), nextSweep = frameTime + SWEEP_MS;
  let residentBytes = 0, releasedBytes = 0, releases = 0;

  function forget({ target: geometry }) {
    const { buffers } = tracked.get(geometry);
    for (const buffer of buffers) {
      const reference = references.get(buffer);
      if (--reference.count === 0) {
        references.delete(buffer);
        residentBytes -= reference.bytes;
      }
    }
    tracked.delete(geometry);
    geometry.removeEventListener("dispose", forget);
  }

  const renderBufferDirect = renderer.renderBufferDirect;
  renderer.renderBufferDirect = function (camera, scene, geometry, material, object, group) {
    const entry = tracked.get(geometry);
    if (entry) entry.lastDraw = frameTime;
    else if (!nonRebuildable.has(geometry)) {
      const buffers = bufferSources(geometry);
      if (buffers.length === 0 || buffers.some((buffer) => !ArrayBuffer.isView(buffer.array))) {
        nonRebuildable.add(geometry);
      } else {
        for (const buffer of buffers) {
          const reference = references.get(buffer);
          if (reference) reference.count++;
          else {
            const bytes = buffer.array.byteLength;
            references.set(buffer, { count: 1, bytes });
            residentBytes += bytes;
          }
        }
        tracked.set(geometry, { buffers, lastDraw: frameTime });
        geometry.addEventListener("dispose", forget);
      }
    }
    renderBufferDirect.call(this, camera, scene, geometry, material, object, group);
  };
  renderer.domElement.addEventListener("webglcontextrestored", () => {
    for (const geometry of tracked.keys()) geometry.removeEventListener("dispose", forget);
    tracked.clear();
    references.clear();
    residentBytes = 0;
  });

  return {
    beginFrame(now) { frameTime = now; },
    sweep() {
      if (frameTime < nextSweep) return;
      nextSweep = frameTime + SWEEP_MS;
      if (renderer.getContext().isContextLost()) return;
      const idle = residentBytes > budgetBytes ? PRESSURE_IDLE_MS : IDLE_MS;
      const candidates = [...tracked].filter(([, entry]) => frameTime - entry.lastDraw >= idle);
      candidates.sort(([, a], [, b]) => a.lastDraw - b.lastDraw);
      for (const [geometry, entry] of candidates) {
        if (frameTime - entry.lastDraw < IDLE_MS && residentBytes <= budgetBytes) break;
        // Disposing a geometry also drops its attribute buffers. Leave shared
        // buffers resident so the other geometry's vertex bindings stay valid.
        if (entry.buffers.some((buffer) => references.get(buffer).count > 1)) continue;
        const before = residentBytes;
        geometry.dispose();
        releasedBytes += before - residentBytes;
        releases++;
      }
    },
    stats() { return { geometries: tracked.size, residentBytes, releasedBytes, releases, budgetBytes }; },
  };
}
