import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { combatPacket, decodeNameplates, NAMEPLATES } from "../src/guests.js";
import { decodeWeather, WEATHER } from "../src/world/planet/weather-frame.js";

export const sockets = [];
const timeout = 10_000;

export function testGuestPacket(credential, route, opcode = 15) {
  const token = process.env.DOULUO_TEST_GUEST_TOKEN;
  if (!/^[0-9a-f]{32}$/i.test(token ?? ""))
    throw new Error("Set DOULUO_TEST_GUEST_TOKEN to the configured test server token.");
  const prefix = Buffer.from(token, "hex");
  return route === undefined
    ? Uint8Array.of(opcode, ...prefix, ...credential)
    : Uint8Array.of(opcode, ...prefix, ...credential, route);
}

export async function until(check, description) {
  const deadline = performance.now() + timeout;
  while (performance.now() < deadline) {
    const result = await check();
    if (result) return result;
    await sleep(20);
  }
  assert.fail(description);
}

export async function connect(url, route, credential = randomBytes(32), opcode = 15) {
  const packet = opcode === 14
    ? route === undefined ? Uint8Array.of(14, ...credential) : Uint8Array.of(14, ...credential, route)
    : testGuestPacket(credential, route, opcode);
  const socket = new WebSocket(url);
  sockets.push(socket);
  socket.binaryType = "arraybuffer";
  const state = { socket, credential, id: 0, seq: 0, ack: 0, rows: [], flights: [], bytes: 0,
    frames: 0, pendingPing: new Map(), rtt: [], travel: null, error: null, names: new Map(),
    weatherFrames: new Map() };
  socket.addEventListener("open", () => socket.send(packet));
  socket.addEventListener("close", () => { state.closed = true; });
  socket.addEventListener("message", ({ data }) => {
    const v = new DataView(data), type = v.getUint8(0);
    if (type === 1) state.id = v.getUint32(1, true);
    if (type === WEATHER) {
      const weather = decodeWeather(v);
      assert.ok(weather, "malformed weather frame");
      assert.ok(!state.weather || weather.sampledAt >= state.weather.sampledAt, "weather time reversed");
      state.firstWeather ??= weather;
      state.weather = weather;
      state.weatherFrames.set(weather.sampledAt, weather);
      if (state.weatherFrames.size > 12) state.weatherFrames.delete(state.weatherFrames.keys().next().value);
      if (weather.snap && state.travel?.status === 0 && !state.travel.nextRows) state.travel.weather = weather;
    }
    if (type === NAMEPLATES) {
      const names = decodeNameplates(v);
      assert.ok(names, "malformed nameplate table");
      state.names = names;
      state.nameUpdates = (state.nameUpdates ?? 0) + 1;
    }
    if (type === 4) state.error = v.getUint8(1);
    if (type === 12 && data.byteLength === 15) state.videoSettings = [...new Uint8Array(data, 1)];
    if (type === 12 && data.byteLength === 4) state.videoSaved = { id: v.getUint16(1, true), status: v.getUint8(3) };
    if (type === 17) {
      const command = v.getUint8(1);
      if (command === 0) state.combat = null;
      if (command === 2) state.combatConfig = { x: v.getInt32(2, true), z: v.getInt32(6, true) };
      if (command === 3) state.castReply = { id: v.getUint16(2, true), status: v.getUint8(4) };
      if (command === 1) state.combat = {
        hp: v.getUint32(2, true), sp: v.getUint32(6, true), beastHP: v.getUint32(10, true),
        warning: v.getUint8(26), hit: v.getUint16(33, true),
      };
      if (command === 9) {
        state.combat = combatPacket(v);
        assert.ok(state.combat?.soulBeastAttributes, "malformed soul beast attribute state");
      }
      if (command === 7 || command === 8) {
        state.combat = combatPacket(v);
        assert.ok(state.combat?.wolf, "malformed gale wolf state");
        state.wolfFrames = (state.wolfFrames ?? 0) + 1;
        const action = state.combat.wolf.action;
        if (action) (state.wolfSkills ??= new Set()).add(action.skill);
      }
    }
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
  await until(() => state.error || state.closed || (state.frames >= 2 && state.rows.some(({ id }) => id === state.id)), "guest admission");
  assert.equal(state.error, null);
  assert.ok(!state.closed, "connection closed during guest admission");
  return state;
}

export const find = (state, id = state.id) => state.rows.find((row) => row.id === id);
