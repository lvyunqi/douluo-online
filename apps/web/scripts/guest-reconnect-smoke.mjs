import assert from "node:assert/strict";
import { test } from "node:test";
import { Guests } from "../src/guests.js";
import { WEATHER } from "../src/world/planet/weather-frame.js";

class TestSocket {
  static OPEN = 1;
  readyState = 1;
  packets = [];
  send(data) { this.packets.push(data); }
  close() { this.readyState = 2; } // A lost route never completes the closing handshake.
  receive(data) { this.onmessage({ data: data.buffer }); }
}

const tick = () => new Promise(setImmediate);

function weatherFrame(snap, cover, sampledAt = 1_800_000_000) {
  const frame = new Uint8Array(42);
  const view = new DataView(frame.buffer);
  frame.set([WEATHER, Number(snap)]);
  view.setUint32(2, sampledAt, true);
  view.setFloat32(6, cover, true);
  view.setFloat32(26, 1, true); // wind multiplier
  return frame;
}

test("a slow pong succeeds and a blackholed socket triggers a new connection", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  Object.defineProperty(globalThis, "performance", { value: { now: () => Date.now() } });
  globalThis.document = { visibilityState: "visible" };
  globalThis.location = { host: "localhost", protocol: "http:" };
  globalThis.addEventListener = () => {};
  globalThis.WebSocket = TestSocket;
  t.mock.method(globalThis, "fetch", async () => Response.json({ secret: "a".repeat(64) }));

  let players;
  const client = new Guests((rows) => { players = rows; }, () => {}, undefined, () => {});
  await tick();
  const stale = client.socket;
  stale.receive(Uint8Array.of(1, 42, 0, 0, 0));
  const frame = Uint8Array.of(8, 0, 0, 0, 0, 0, 0, 42, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
  const name = new TextEncoder().encode("星河🪶");
  stale.receive(Uint8Array.of(18, 42, 0, 0, 0, name.length, ...name));
  stale.receive(Uint8Array.of(18, 42, 0, 0, 0, name.length + 1, ...name));
  stale.receive(frame);
  assert.equal(players[0].name, "星河🪶");
  assert.equal(client.ready, true);
  stale.receive(weatherFrame(true, .5));
  assert.equal(client.weather.cover, .5);
  assert.equal(client.weather.transition, 1);
  stale.receive(weatherFrame(false, NaN));
  assert.equal(client.weather.cover, .5, "malformed weather must leave the last valid state intact");
  stale.receive(weatherFrame(true, .75));
  stale.receive(weatherFrame(false, .875));
  assert.equal(client.weather.cover, .875);
  assert.equal(client.weather.transition, 2, "the newest regular sample retains the travel transition");

  client.ping();
  t.mock.timers.tick(2500);
  client.ping();
  assert.equal(stale.packets.length, 1);
  stale.receive(stale.packets[0]);
  assert.equal(client.rtt, 2500);

  client.ping();
  t.mock.timers.tick(8000);
  client.ping();
  assert.equal(client.ready, false);
  assert.equal(client.weather, undefined);
  t.mock.timers.tick(1000);
  await tick();
  assert.notEqual(client.socket, stale);
  client.socket.receive(Uint8Array.of(1, 42, 0, 0, 0));
  client.socket.receive(frame);
  assert.equal(players[0].name, undefined, "name tables belong to the connection");
  stale.receive(weatherFrame(true, 1));
  assert.equal(client.weather, undefined);
  client.socket.receive(weatherFrame(true, .25));
  assert.equal(client.weather.cover, .25);
  assert.equal(client.weather.transition, 3);
  stale.onclose();
  assert.ok(client.socket);
});

test("a restored account tab refreshes its ticket without reopening a stale socket", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  globalThis.WebSocket = TestSocket;
  globalThis.location = { host: "localhost", protocol: "http:", search: "?account=1" };
  const events = new Map();
  globalThis.addEventListener = (type, callback) => events.set(type, callback);
  const tickets = [];
  t.mock.method(globalThis, "fetch", () => new Promise((resolve) => {
    tickets.push(() => resolve(Response.json({ secret: "a".repeat(64) })));
  }));
  const client = new Guests(() => {}, () => {}, undefined, () => {});
  tickets[0]();
  await tick();
  const stale = client.socket;
  assert.ok(stale);
  stale.onopen();
  assert.equal(stale.packets[0][0], 14);

  events.get("pagehide")();
  events.get("pageshow")();
  stale.onclose();
  tickets[1]();
  await tick();
  assert.ok(client.socket);
  assert.notEqual(client.socket, stale);
  t.mock.timers.tick(1500);
  assert.equal(tickets.length, 2);
});
