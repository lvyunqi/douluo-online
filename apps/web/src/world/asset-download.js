const stalledAfterMs = 10_000;
const retryDelaysMs = [500, 1500];

class AssetResponseError extends Error {
  constructor(url, status) {
    super(`Asset request failed with HTTP ${status}: ${url}`);
    this.retryable = status === 408 || status === 429 || status >= 500;
  }
}

async function download(url) {
  const controller = new AbortController();
  let timer;
  function sawBytes() {
    clearTimeout(timer);
    timer = setTimeout(() => controller.abort(new Error(`Asset download stalled: ${url}`)), stalledAfterMs);
  }
  try {
    sawBytes();
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) {
      controller.abort();
      throw new AssetResponseError(url, response.status);
    }
    if (!response.body) return await response.arrayBuffer();
    const reader = response.body.getReader();
    const chunks = [];
    let size = 0;
    sawBytes();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value.byteLength) continue;
      chunks.push(value);
      size += value.byteLength;
      sawBytes();
    }
    const data = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      data.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return data.buffer;
  } finally {
    clearTimeout(timer);
  }
}

export async function downloadAsset(url, onRetry) {
  for (let attempt = 0;; attempt++) {
    try {
      return await download(url);
    } catch (error) {
      const delay = retryDelaysMs[attempt];
      if (delay === undefined || error.retryable === false) throw error;
      onRetry?.();
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
}
