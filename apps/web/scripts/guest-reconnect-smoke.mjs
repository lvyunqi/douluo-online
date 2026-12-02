import assert from "node:assert/strict";
import { test } from "node:test";
import { Guests } from "../src/guests.js";

test("a slow pong succeeds and a blackholed socket triggers a new connection", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  Object.defineProperty(globalThis, "performance", { value: { now: () => Date.now() } });
  globalThis.document = { visibilityState: "visible" };
  globalThis.location = { host: "localhost", protocol: "http:" };
  globalThis.addEventListener = () => {};
  globalThis.WebSocket = class {
    static OPEN = 1;
    readyState = 1;
    packets = [];
    send(data) { this.packets.push(data); }
    close() { this.readyState = 2; } // A lost route never completes the closing handshake.
    receive(data) { this.onmessage({ data: data.buffer }); }
  };

  const client = new Guests(() => {}, () => {}, undefined, () => {});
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
  assert.notEqual(client.socket, stale);
  stale.onclose();
  assert.ok(client.socket);
});
