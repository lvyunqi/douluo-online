import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

const [command, ...args] = process.argv.slice(2);
const baseUrl = process.env.NEWAPI_BASE_URL?.trim();
const apiKey = process.env.NEWAPI_API_KEY?.trim();

function option(name) {
  const index = args.indexOf(name);
  return index < 0 ? undefined : args[index + 1];
}

function endpoint(path) {
  if (!baseUrl) throw new Error("Set NEWAPI_BASE_URL in .env.local first.");
  const root = baseUrl.replace(/\/+$/, "");
  return `${root.endsWith("/v1") ? root : `${root}/v1`}/${path}`;
}

function requireApiKey() {
  if (!apiKey) throw new Error("Set NEWAPI_API_KEY in .env.local first.");
}

async function request(path, init = {}) {
  requireApiKey();
  const response = await fetch(endpoint(path), {
    ...init,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      ...init.headers,
    },
    signal: AbortSignal.timeout(120_000),
  });
  const text = await response.text();
  let body;
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(`The API returned non-JSON data (HTTP ${response.status}).`);
  }

  if (!response.ok) {
    const detail = body.error?.message ?? body.message ?? `HTTP ${response.status}`;
    throw new Error(String(detail).replaceAll(apiKey, "[redacted]"));
  }
  return body;
}

async function listModels() {
  const body = await request("models");
  const models = Array.isArray(body.data)
    ? body.data
    : Array.isArray(body.models)
      ? body.models
      : [];
  const names = models.map((model) => model.id ?? model.name).filter(Boolean);
  if (!names.length) {
    console.log("The API returned no models.");
    return;
  }
  console.log(names.join("\n"));
}

async function generateImage() {
  const prompt = option("--prompt");
  const output = option("--out");
  const model = option("--model") ?? process.env.NEWAPI_IMAGE_MODEL?.trim();
  if (!model) throw new Error("Pass --model or set NEWAPI_IMAGE_MODEL in .env.local.");
  if (!prompt) throw new Error("Pass a prompt with --prompt.");
  if (!output) throw new Error("Choose an output path with --out.");

  const body = await request("images/generations", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model, prompt, size: option("--size") ?? "1024x1024", n: 1 }),
  });
  const image = body.data?.[0];
  if (!image) throw new Error("The API response did not contain an image.");

  let bytes;
  if (image.b64_json) {
    const encoded = image.b64_json.replace(/^data:[^,]+,/, "");
    bytes = Buffer.from(encoded, "base64");
  } else if (image.url) {
    const response = await fetch(image.url, { signal: AbortSignal.timeout(120_000) });
    if (!response.ok) throw new Error(`Image download failed (HTTP ${response.status}).`);
    bytes = Buffer.from(await response.arrayBuffer());
  } else {
    throw new Error("The API response did not contain b64_json or an image URL.");
  }

  const destination = resolve(output);
  await mkdir(dirname(destination), { recursive: true });
  await writeFile(destination, bytes);
  console.log(`Saved image to ${destination}`);
}

async function main() {
  if (command === "models") return listModels();
  if (command === "generate") return generateImage();
  throw new Error(
    "Usage: npm run generate:image -- models | generate --model MODEL --prompt TEXT --out PATH [--size 1024x1024]",
  );
}

main().catch((error) => {
  console.error(`Image API error: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
