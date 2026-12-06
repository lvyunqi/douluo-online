import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
import { connect, find, sockets, until } from "./east-gate-probe.mjs";

const url = process.env.DOULUO_REALTIME_URL || "ws://127.0.0.1:7788/alpha/play";

function fly(state, flags) {
  const seq = ++state.seq;
  state.socket.send(Uint8Array.of(13, seq, seq >> 8, 0, 100, 127, flags, 0, 0));
}
function ping(state, seq) {
  state.pendingPing.set(seq, performance.now());
  state.socket.send(Uint8Array.of(3, seq, seq >> 8));
}

async function step(states, dx, dz, count) {
  for (let tick = 0; tick < count; tick++) {
    for (const state of states) {
      const seq = ++state.seq;
      state.socket.send(Uint8Array.of(8, seq, seq >> 8, dx, dz));
    }
    await sleep(34);
  }
  await until(() => states.every((state) => state.ack === state.seq), "training movement acknowledged");
}

async function compareWeather(a, b, minSecond) {
  const second = await until(
    () => [...a.weatherFrames.keys()].find((second) => second >= minSecond && b.weatherFrames.has(second)),
    "same-position guests receive the same world weather sample time",
  );
  const expected = b.weatherFrames.get(second);
  assert.ok(Number.isFinite(expected.temperature), "shared sample includes server temperature");
  assert.deepEqual({ ...a.weatherFrames.get(second), snap: expected.snap }, expected);
}

async function atlasWeather() {
  const endpoint = new URL("/api/v1/world/weather", url);
  endpoint.protocol = endpoint.protocol === "wss:" ? "https:" : "http:";
  const response = await fetch(endpoint, { signal: AbortSignal.timeout(5000) });
  assert.equal(response.status, 200);
  const second = Number(response.headers.get("x-weather-time"));
  assert.ok(second > 0 && second % 20 === 0, "atlas receives a server weather timestamp");
  const pixels = new Uint8Array(await response.arrayBuffer());
  assert.equal(pixels.length, 128 * 64);
  assert.ok(pixels.some((value) => value !== pixels[0]), "atlas has spatially varying weather");
  return { second, pixels };
}

try {
  const [cloudsA, cloudsB] = await Promise.all([atlasWeather(), atlasWeather()]);
  if (cloudsA.second === cloudsB.second) assert.deepEqual(cloudsA.pixels, cloudsB.pixels);
  const nearby = await Promise.all(Array.from({ length: 6 }, () => connect(url, 6)));
  const distant = await connect(url, 2);
  await until(() => nearby.every(({ rows }) => rows.length === 6), "six nearby guests visible");
  assert.deepEqual(distant.rows.map(({ id }) => id), [distant.id]);
  const [left, right] = nearby;
  const farNorth = await connect(url, 14);
  assert.ok(left.firstWeather?.snap && right.firstWeather?.snap && distant.firstWeather?.snap);
  assert.ok(farNorth.firstWeather?.snap);
  assert.ok(farNorth.firstWeather.temperature < left.firstWeather.temperature,
    "Far North is colder than the training meadow on arrival");
  assert.deepEqual([find(left).x, find(left).z], [find(right).x, find(right).z]);
  await compareWeather(left, right, Math.max(left.firstWeather.sampledAt, right.firstWeather.sampledAt) + 1);
  const distantWeatherBefore = distant.weather;
  const before = nearby.map(({ bytes }) => bytes), distantBefore = distant.frames;
  let allFlying = false;
  for (let tick = 0; tick < 75; tick++) {
    for (const state of nearby) {
      fly(state, tick === 0 ? 1 : 0);
      if (tick % 10 === 0) ping(state, tick);
    }
    await sleep(34);
    allFlying ||= nearby.every(({ flights }) => flights.filter(({ mode }) => mode === 1).length === 6);
  }
  await until(() => nearby.every((state) => state.ack === state.seq && state.pendingPing.size === 0),
    "flight input ACK and Ping replies");
  assert.ok(allFlying, "all six guests appear in the extended flight snapshots");
  assert.equal(distant.frames, distantBefore, "an unchanged distant view stays quiet");
  assert.ok(distant.weather.sampledAt > distantWeatherBefore.sampledAt, "weather updates without movement snapshots");
  await until(() => distant.weather.temperature !== distantWeatherBefore.temperature, "temperature changes while stationary");
  assert.ok(Number.isFinite(distant.weather.temperature));
  const rtt = nearby.flatMap(({ rtt }) => rtt).sort((a, b) => a - b);
  const bytes = nearby.reduce((sum, state, i) => sum + state.bytes - before[i], 0);
  console.log(JSON.stringify({ players: 6, pingSamples: rtt.length,
    localCiPingP95Ms: +rtt[Math.ceil(rtt.length * .95) - 1].toFixed(2), snapshotBytes: bytes,
    distantSnapshots: distant.frames - distantBefore }));

  const traveler = nearby[0];
  traveler.socket.send(Uint8Array.of(9, 42, 0, 2));
  await until(() => traveler.travel?.nextRows && find(distant, traveler.id) &&
    nearby.slice(1).every((state) => !find(state, traveler.id)), "travel reply and AOI update");
  assert.equal(traveler.travel.request, 42);
  assert.equal(traveler.travel.ack, traveler.seq);
  const arrival = traveler.travel.nextRows.find(({ id }) => id === traveler.id);
  assert.ok(arrival);
  assert.deepEqual([arrival.x, arrival.z], [traveler.travel.x, traveler.travel.z]);
  assert.ok(traveler.travel.nextRows.some(({ id }) => id === distant.id));
  assert.ok(traveler.travel.weather?.snap, "destination weather arrives before the first destination snapshot");
  assert.ok(Number.isFinite(traveler.travel.weather.temperature));
  assert.deepEqual([arrival.x, arrival.z], [find(distant).x, find(distant).z]);
  await compareWeather(traveler, distant, traveler.travel.weather.sampledAt + 1);
  traveler.socket.close();
  await until(() => traveler.closed && !find(distant, traveler.id), "traveler leaves before reconnect");
  const resumed = await connect(url, undefined, traveler.credential);
  assert.equal(resumed.id, traveler.id);
  assert.deepEqual([find(resumed).x, find(resumed).z], [find(distant).x, find(distant).z]);
  assert.ok(resumed.firstWeather?.snap, "reconnect receives an immediate server weather sample");
  assert.ok(Number.isFinite(resumed.firstWeather.temperature));
  await compareWeather(resumed, distant, resumed.firstWeather.sampledAt + 1);
  console.log("Server weather and temperature: shared samples, regional differences, stationary updates, travel ordering and reconnect passed.");

  const sparring = await Promise.all([connect(url, 15), connect(url, 15)]);
  for (const state of [...sparring, distant]) state.socket.send(Uint8Array.of(17, 2));
  await until(() => sparring.every((state) => state.combat?.wolf) && distant.combatConfig, "training encounter opened");
  for (const state of sparring) {
    assert.equal(state.combat.beastHP, state.combat.beastMaxHP);
    assert.deepEqual([state.combat.wolf.x, state.combat.wolf.z], [77_600, 38_400]);
  }
  await step(sparring, 0, 127, 51);
  sparring[0].socket.send(Uint8Array.of(17, 3, 1, 0, 1));
  await until(() => sparring[0].castReply?.id === 1, "soul skill acknowledged in the arena");
  assert.equal(sparring[0].castReply.status, 0);
  await until(() => sparring.every((state) => state.combat?.beastHP < state.combat.beastMaxHP), "both clients see damage to the wolf");
  assert.equal(sparring[0].combat.beastHP, sparring[1].combat.beastHP);
  await until(() => sparring.every((state) => state.wolfSkills?.size >= 2), "wolf chained multiple skills");
  assert.deepEqual([...sparring[0].wolfSkills], [...sparring[1].wolfSkills]);
  assert.equal(distant.wolfFrames, undefined, "the arena stays quiet on other maps");
  for (const state of sparring) state.socket.send(Uint8Array.of(9, 1, 0, 2));
  await until(() => sparring.every((state) => state.travel?.nextRows && state.combat === null), "leaving the arena clears the encounter");
  console.log("Gale wolf training route, shared HP, linked skills and combat visibility passed.");
} finally {
  for (const socket of sockets) socket.close();
}
