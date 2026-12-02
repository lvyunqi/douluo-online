import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const source = await readFile(new URL("../src/account-api.js", import.meta.url), "utf8");
const coreImport = /import\s*\{\s*CapacitorHttp\s*\}\s*from\s*["']@capacitor\/core["'];?/;
assert.match(source, coreImport);
assert.ok(source.includes("import.meta.env?.MODE"));
let moduleId = 0;

async function transport(mode, request) {
  globalThis.androidAccountHttpMock = { request };
  const transformed = source.replace(coreImport,
    "const CapacitorHttp = globalThis.androidAccountHttpMock;")
    .replaceAll("import.meta.env?.MODE", JSON.stringify(mode));
  const url = "data:text/javascript;base64," +
    Buffer.from(`${transformed}\n// Smoke module ${moduleId++}`).toString("base64");
  return (await import(url)).accountRequest;
}

function nativeResponse(status, data, headers = { "Content-Type": "application/json" }) {
  return { status, data, headers, url: "https://douluo.mryunqi.com/api/v1/auth/me" };
}

test("account requests preserve browser behavior and use the Android native transport", async (t) => {
  t.after(() => { delete globalThis.androidAccountHttpMock; });

  await t.test("browser GET and POST retain same-origin fetch options", async (t) => {
    const native = t.mock.fn(() => { throw Error("Unexpected native request"); });
    const requests = [];
    t.mock.method(globalThis, "fetch", async (url, options) => {
      requests.push({ url, options });
      return Response.json({ character: null });
    });
    const request = await transport("production", native);
    const controller = new AbortController();
    assert.deepEqual(await request("auth/me", undefined, controller.signal), { character: null });
    assert.equal(requests[0].url, "/api/v1/auth/me");
    assert.deepEqual(requests[0].options, {
      method: "GET",
      headers: { "X-Douluo-Request": "1" },
      body: undefined,
      cache: "no-store",
      credentials: "same-origin",
      signal: controller.signal,
    });
    const body = { login: "test-account", password: "test-password" };
    await request("auth/login", body);
    assert.equal(requests[1].url, "/api/v1/auth/login");
    assert.equal(requests[1].options.method, "POST");
    assert.equal(requests[1].options.headers["Content-Type"], "application/json");
    assert.equal(requests[1].options.body, JSON.stringify(body));
    assert.equal(native.mock.callCount(), 0);
  });

  await t.test("Android locks the API origin and sends JSON through the native plugin", async (t) => {
    t.mock.method(globalThis, "fetch", () => { throw Error("Unexpected browser fetch"); });
    const native = t.mock.fn(async () => nativeResponse(200, { character: null }));
    const request = await transport("android", native);
    assert.deepEqual(await request("auth/me"), { character: null });
    const get = native.mock.calls[0].arguments[0];
    assert.equal(get.url, "https://douluo.mryunqi.com/api/v1/auth/me");
    assert.equal(get.method, "GET");
    assert.equal(get.headers.Origin, "https://douluo.mryunqi.com");
    assert.equal(get.headers["X-Douluo-Request"], "1");
    assert.equal(get.headers["Content-Type"], undefined);
    assert.equal(get.disableRedirects, true);
    assert.equal(get.connectTimeout, 8000);
    assert.equal(get.readTimeout, 8000);
    const body = { login: "test-account", password: "test-password" };
    await request("auth/login", body);
    const post = native.mock.calls[1].arguments[0];
    assert.equal(post.url, "https://douluo.mryunqi.com/api/v1/auth/login");
    assert.equal(post.method, "POST");
    assert.equal(post.headers["Content-Type"], "application/json");
    assert.deepEqual(post.data, body);
  });

  await t.test("Android accepts an empty 204 response", async () => {
    const request = await transport("android", async () => nativeResponse(204, "", {}));
    assert.equal(await request("auth/logout", {}), null);
  });

  await t.test("Android preserves JSON error status and message", async () => {
    const request = await transport("android", async () => nativeResponse(401, { error: "请先登录" }));
    await assert.rejects(request("auth/me"), { status: 401, message: "请先登录" });
  });

  await t.test("Android rejects non-JSON responses through the shared parser", async () => {
    const request = await transport("android", async () => nativeResponse(502, "Bad Gateway", {
      "Content-Type": "text/plain",
    }));
    await assert.rejects(request("auth/me"), {
      status: 502, message: "账号服务暂时不可用，请稍后重试。",
    });
  });

  await t.test("an already aborted Android request never reaches the native plugin", async (t) => {
    const native = t.mock.fn(async () => nativeResponse(200, {}));
    const request = await transport("android", native);
    const controller = new AbortController();
    controller.abort();
    await assert.rejects(request("auth/me", undefined, controller.signal), { name: "AbortError" });
    assert.equal(native.mock.callCount(), 0);
  });

  await t.test("aborting an Android request rejects before its native response arrives", async (t) => {
    let complete;
    const native = t.mock.fn(() => new Promise((resolve) => { complete = resolve; }));
    const request = await transport("android", native);
    const controller = new AbortController();
    const pending = request("characters/play-ticket", {}, controller.signal);
    assert.equal(native.mock.callCount(), 1);
    controller.abort();
    await assert.rejects(pending, { name: "AbortError" });
    complete(nativeResponse(200, { secret: "a".repeat(64) }));
    await new Promise(setImmediate);
  });

  await t.test("native connection failures propagate to the caller", async () => {
    const failure = new Error("Native connection failed");
    const request = await transport("android", async () => { throw failure; });
    await assert.rejects(request("auth/me"), (error) => error === failure);
  });
});
