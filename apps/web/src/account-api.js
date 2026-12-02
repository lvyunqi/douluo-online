export async function accountRequest(path, body, signal) {
  const headers = { "X-Douluo-Request": "1" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const response = await fetch(`/api/v1/${path}`, {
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
