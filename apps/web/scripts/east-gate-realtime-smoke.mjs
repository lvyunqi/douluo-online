import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";

const url = process.env.DOULUO_REALTIME_URL || "ws://127.0.0.1:7788/alpha/play";
const sockets = [];
const timeout = 10_000;

async function until(check, description) {
  const deadline = performance.now() + timeout;
  while (!check() && performance.now() < deadline) await sleep(20);
  assert.ok(check(), description);
}

async function connect(route, credential = randomBytes(32)) {
  const socket = new WebSocket(url);
  sockets.push(socket);
  socket.binaryType = "arraybuffer";
  const state = { socket, credential, id: 0, seq: 0, ack: 0, rows: [], flights: [], bytes: 0,
    frames: 0, pendingPing: new Map(), rtt: [], travel: null, error: null };
  socket.addEventListener("open", () => socket.send(Uint8Array.of(7, ...credential, route)));
  socket.addEventListener("message", ({ data }) => {
    const v = new DataView(data), type = v.getUint8(0);
    if (type === 1) state.id = v.getUint32(1, true);
    if (type === 4) state.error = v.getUint8(1);
    if (type === 13 && data.byteLength === 2) {
      socket.send(Uint8Array.of(13));
    } else if (type === 8 || type === 13) {
      const start = type === 8 ? 7 : 8;
      const end = type === 8 ? v.byteLength : start + v.getUint8(7) * 12;
      state.ack = v.getUint16(5, true);
      state.rows = [];
      state.flights = [];
      for (let at = start; at < end; at += 12) {
        state.rows.push({ id: v.getUint32(at, true), x: v.getInt32(at + 4, true), z: v.getInt32(at + 8, true) });
      }
      for (let at = end; at < v.byteLength; at += 21) {
        state.flights.push({ id: v.getUint32(at, true), mode: v.getUint8(at + 4) });
      }
      state.frames++;
      state.bytes += v.byteLength;
      if (state.travel?.status === 0 && !state.travel.nextRows) state.travel.nextRows = state.rows;
    } else if (type === 3) {
      const seq = v.getUint16(1, true), sent = state.pendingPing.get(seq);
      if (sent !== undefined) state.rtt.push(performance.now() - sent);
      state.pendingPing.delete(seq);
    } else if (type === 9) {
      state.travel = { status: v.getUint8(3), request: v.getUint16(1, true) };
      if (state.travel.status === 0) {
        state.travel.x = v.getInt32(4, true);
        state.travel.z = v.getInt32(8, true);
        state.travel.ack = v.getUint16(12, true);
      }
    }
  });
  await until(() => state.error || (state.frames >= 2 && state.rows.some(({ id }) => id === state.id)), "guest admission");
  assert.equal(state.error, null);
  return state;
}

const find = (state, id = state.id) => state.rows.find((row) => row.id === id);
function fly(state, flags) {
  const seq = ++state.seq;
  state.socket.send(Uint8Array.of(13, seq, seq >> 8, 0, 100, 127, flags, 0, 0));
}
function ping(state, seq) {
  state.pendingPing.set(seq, performance.now());
  state.socket.send(Uint8Array.of(3, seq, seq >> 8));
}

try {
  const nearby = await Promise.all(Array.from({ length: 6 }, () => connect(6)));
  const distant = await connect(2);
  await until(() => nearby.every(({ rows }) => rows.length === 6), "six nearby guests visible");
  assert.deepEqual(distant.rows.map(({ id }) => id), [distant.id]);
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
} finally {
  for (const socket of sockets) socket.close();
}
