import assert from "node:assert/strict";
import { test } from "node:test";
import { Guests } from "../src/guests.js";

class TestSocket {
  static OPEN = 1;
  readyState = 1;
  packets = [];
  send(data) { this.packets.push(data); }
  close() { this.readyState = 2; } // A lost route never completes the closing handshake.
  receive(data) { this.onmessage({ data: data.buffer }); }
}

const tick = () => new Promise(setImmediate);

test("a slow pong succeeds and a blackholed socket triggers a new connection", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  Object.defineProperty(globalThis, "performance", { value: { now: () => Date.now() } });
  globalThis.document = { visibilityState: "visible" };
  globalThis.location = { host: "localhost", protocol: "http:" };
  globalThis.addEventListener = () => {};
  globalThis.WebSocket = TestSocket;
  t.mock.method(globalThis, "fetch", async () => Response.json({ secret: "a".repeat(64) }));

  const client = new Guests(() => {}, () => {}, undefined, () => {});
  await tick();
  const stale = client.socket;
  stale.receive(Uint8Array.of(1, 42, 0, 0, 0));
  stale.receive(Uint8Array.of(8, 0, 0, 0, 0, 0, 0, 42, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0));
  assert.equal(client.ready, true);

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
  t.mock.timers.tick(1000);
  await tick();
  assert.notEqual(client.socket, stale);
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
