import { CapacitorHttp } from "@capacitor/core";

function nativeRequest(path, body, headers, signal) {
  signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    signal?.addEventListener("abort", abort, { once: true });
    CapacitorHttp.request({
      url: `https://douluo.mryunqi.com/api/v1/${path}`,
      method: body === undefined ? "GET" : "POST",
      headers: { ...headers, Origin: "https://douluo.mryunqi.com", "Cache-Control": "no-store" },
      data: body,
      connectTimeout: 8000,
      readTimeout: 8000,
      disableRedirects: true,
    }).then((response) => {
      let data = null;
      if (response.status !== 204) {
        data = typeof response.data === "string" ? response.data : JSON.stringify(response.data);
      }
      resolve(new Response(data, { status: response.status, headers: response.headers }));
    }).catch(reject).finally(() => signal?.removeEventListener("abort", abort));
  });
}

export async function accountRequest(path, body, signal) {
  const headers = { "X-Douluo-Request": "1" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const response = import.meta.env?.MODE === "android"
    ? await nativeRequest(path, body, headers, signal)
    : await fetch(`/api/v1/${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
      credentials: "same-origin",
      signal,
    });
  if (response.status === 204) return null;
  const json = response.headers.get("content-type")?.includes("application/json")
    ? await response.json() : null;
  if (!response.ok || json === null) {
    throw Object.assign(new Error(json?.error ?? "账号服务暂时不可用，请稍后重试。"), {
      status: response.status,
    });
  }
  return json;
}
