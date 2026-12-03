import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";
import { connect, find, sockets, until } from "./east-gate-probe.mjs";

const addresses = { a: "127.0.0.1:7791", b: "127.0.0.1:7792" };
const peers = Object.entries(addresses).map(([id, address]) => `${id}=${address}`).join(",");
const token = "ci-east-gate-cluster-token-for-tests";
const authorized = { authorization: `Bearer ${token}` };
const nodes = [];

function start(id) {
  const child = spawn(process.argv[2], [], {
    stdio: "inherit",
    env: { ...process.env, DEMO_BIND: addresses[id], DOULUO_CLUSTER_NODE: id,
      DOULUO_CLUSTER_PEERS: peers, DOULUO_CLUSTER_TOKEN: token },
  });
  nodes.push(child);
  return child;
}

async function stop(child) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const exited = once(child, "exit");
  child.kill("SIGKILL");
  await exited;
}

async function status(id, path = "/alpha/ready", headers) {
  try {
    const response = await fetch(`http://${addresses[id]}${path}`, {
      headers, signal: AbortSignal.timeout(1500),
    });
    return response.status;
  } catch {
    return 0;
  }
}

const play = (id, route, credential) => connect(`ws://${addresses[id]}/alpha/play`, route, credential);
const authority = (id) => status(id, "/alpha/internal/ready", authorized);
const sharesWorld = (a, b) => find(a, b.id) && find(b, a.id);

async function account(id, path, body, expected, cookie) {
  const origin = `http://${addresses[id]}`;
  const response = await fetch(origin + "/api/v1/" + path, {
    method: "POST",
    headers: { Origin: origin, "X-Douluo-Request": "1", "Content-Type": "application/json",
      ...(path === "characters/claim-guest" ? { Authorization: `Bearer ${process.env.DOULUO_TEST_GUEST_TOKEN}` } : {}),
      ...(cookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });
  assert.equal(response.status, expected, path);
  return response;
}

try {
  const main = start("a");
  await until(async () => await authority("a") === 200, "A acquires the initial world lease");
  start("b");
  await until(async () => await status("b") === 200, "B is ready with A as upstream");
  assert.equal(await authority("b"), 503);
  assert.equal(await status("a", "/alpha/internal/ready"), 401);

  const direct = await play("a", 6);
  const forwarded = await play("b", 6);
  await until(() => sharesWorld(direct, forwarded), "A and B expose the same game world");
  const sharedSecond = await until(
    () => [...direct.weatherFrames.keys()].find((second) => forwarded.weatherFrames.has(second)),
    "both ingress nodes relay the same weather epoch",
  );
  const localWeather = direct.weatherFrames.get(sharedSecond);
  const relayedWeather = forwarded.weatherFrames.get(sharedSecond);
  assert.ok(Number.isFinite(relayedWeather.temperature));
  assert.deepEqual({ ...relayedWeather, snap: localWeather.snap }, localWeather);
  forwarded.socket.send(Uint8Array.of(9, 42, 0, 2));
  await until(() => forwarded.travel?.status === 0 && find(forwarded)?.x === forwarded.travel.x &&
    find(forwarded)?.z === forwarded.travel.z, "B relays commands and authoritative snapshots");
  const { x, z } = forwarded.travel;
  await sleep(2500); // Give the two-second periodic save time to commit before a hard kill.

  const failedAt = performance.now();
  await stop(main);
  await until(() => direct.closed && forwarded.closed, "both routes release connections after A dies");
  await until(async () => await authority("b") === 200, "B acquires the world lease after A dies");
  const takeoverMs = performance.now() - failedAt;
  const recovered = await play("b", undefined, forwarded.credential);
  assert.equal(recovered.id, forwarded.id);
  assert.deepEqual(find(recovered), { id: forwarded.id, x, z });
  assert.ok(Number.isFinite(recovered.firstWeather?.temperature), "temperature resumes after authority failover");

  start("a");
  await until(async () => await status("a") === 200, "A rejoins and forwards to B");
  assert.equal(await authority("a"), 503);
  const reconnected = await play("a", 2, direct.credential);
  assert.equal(reconnected.id, direct.id);
  await until(() => sharesWorld(recovered, reconnected), "A and B share B's world after failover");
  const login = "cluster_" + randomBytes(6).toString("hex");
  const registration = await account("a", "auth/register", { login, password: randomBytes(16).toString("hex") }, 204);
  const session = registration.headers.get("set-cookie").split(";")[0];
  const { id } = await (await account("b", "characters/claim-guest", {
    name: "Cluster guest", credential: reconnected.credential.toString("hex"),
  }, 200, session)).json();
  assert.equal(id, reconnected.id);
  await until(() => reconnected.closed, "forwarded guest loses access after claim");
  await account("b", "characters/awaken", {}, 200, session);
  const { secret } = await (await account("a", "characters/play-ticket", {}, 200, session)).json();
  const member = await connect(`ws://${addresses.a}/alpha/play`, undefined, Buffer.from(secret, "hex"), 14);
  assert.equal(member.id, id);
  await until(() => sharesWorld(recovered, member), "account ticket reaches the current authority");
  console.log(JSON.stringify({ nodes: 2, takeoverMs: Math.round(takeoverMs),
    restoredId: true, restoredPosition: true, restartedNodeProxies: true, accountThroughFollower: true }));
} finally {
  for (const socket of sockets) socket.close();
  await Promise.all(nodes.map(stop));
}
