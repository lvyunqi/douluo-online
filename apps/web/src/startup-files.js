export function trackStartupFiles(onChange) {
  const { files, worker, compiled } = JSON.parse(document.getElementById("startup-files").textContent);
  const poster = document.querySelector(".journey-art img");
  const absolute = (url) => new URL(url, location.href).href;
  const expected = new Set([...files, poster.src, ...(worker ? [worker] : [])].map(absolute));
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
      if (!compiled) expected.add(entry.name);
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
