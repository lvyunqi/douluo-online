export function trackStartupFiles(images, onChange) {
  const { files, worker, compiled } = JSON.parse(document.getElementById("startup-files").textContent);
  const absolute = (url) => new URL(url, location.href).href;
  const expected = new Set([...files, ...images.map((image) => image.src), ...(worker ? [worker] : [])].map(absolute));
  const completed = new Set();
  function report() {
    onChange(completed.size, expected.size);
  }

  function complete(url) {
    if (expected.has(url)) completed.add(url);
  }

  function collect(entries) {
    for (const entry of entries) {
      if (!entry.name.startsWith(location.origin + "/") || entry.responseStatus >= 400) continue;
      // Vite serves individual modules in development. Production has the
      // complete list of output files before any game modules are imported.
      if (!compiled && entry.initiatorType !== "audio") expected.add(entry.name);
      complete(entry.name);
    }
  }

  performance.setResourceTimingBufferSize(2048);
  const observer = new PerformanceObserver((list) => {
    collect(list.getEntries());
    report();
  });
  observer.observe({ type: "resource", buffered: true });
  report();

  return {
    async preload() {
      const pending = [...expected];
      async function loadFiles() {
        while (pending.length) {
          const url = pending.pop();
          if (completed.has(url)) continue;
          const response = await fetch(url);
          if (!response.ok) throw new Error(`Resource load failed: ${url} (${response.status})`);
          await response.blob();
          complete(url);
          report();
        }
      }
      await Promise.all(Array.from({ length: Math.min(6, pending.length) }, loadFiles));
      this.sync();
    },
    workerFinished(used) {
      if (!worker) return;
      const url = absolute(worker);
      if (used) complete(url);
      else {
        expected.delete(url);
        completed.delete(url);
      }
      report();
    },
    sync() {
      collect(performance.getEntriesByType("resource"));
      report();
    },
    stop() { observer.disconnect(); },
  };
}
