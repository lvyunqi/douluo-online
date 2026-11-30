import { ResourceCache } from "@game-engine/web";
import { Prediction } from "./prediction";
import { jumpMs } from "./locomotion";
import { tickSeconds } from "./physics";
import { Scene } from "./state";
import type { TrialState } from "./demo-controls";
import coreUrl from "./soul_field.wasm?url";

const coreModules = new ResourceCache(async (url: string) => {
  const response = await fetch(url);
  if (!response.ok) throw Error("未找到 CI 生成的试炼核心");
  const mime = response.headers.get("Content-Type");
  return mime === "application/wasm" && WebAssembly.compileStreaming
    ? WebAssembly.compileStreaming(response)
    : WebAssembly.compile(await response.arrayBuffer());
});
export type Mode = "training" | "online";
export interface Transport {
  mode: Mode;
  readonly rttMs?: number | null;
  step(x: number, y: number, buttons: number): void;
  stop(): void;
  setTrial?(state: Partial<TrialState>): void;
}
interface Core extends WebAssembly.Exports {
  memory: WebAssembly.Memory;
  field_move: (
    map: number,
    x: number,
    y: number,
    dx: number,
    dy: number,
  ) => number;
  field_init: () => void;
  field_input: (x: number, y: number, b: number) => void;
  field_tick: () => void;
  field_training_state: (
    map: number,
    phase: number,
    hp: number,
    beastHP: number,
  ) => number;
  field_snapshot: () => number;
}
export async function connect(
  mode: Mode,
  scene: Scene,
  onClose: () => void,
): Promise<Transport> {
  const instance = await WebAssembly.instantiate(await coreModules.get(coreUrl));
  const core = instance.exports as Core;
  if (mode === "training") {
    core.field_init();
    const pointer = core.field_snapshot(),
      scratch = new Uint8Array(core.memory.buffer, pointer, 18);
    const publish = () => {
      core.field_snapshot();
      scene.accept(scratch, performance.now(), tickSeconds * 1000);
    };
    publish();
    return {
      mode,
      setTrial(state) {
        const keys = ["map", "phase", "hp", "beastHP"] as const;
        if (
          !state ||
          !Object.keys(state).length ||
          Object.keys(state).some((k) => !keys.some((key) => key === k))
        )
          throw Error("未知的单人试炼参数");
        for (const key of keys)
          if (
            Object.hasOwn(state, key) &&
            (!Number.isInteger(state[key]) ||
              state[key]! < 0 ||
              state[key]! > (key === "map" ? 1 : key === "phase" ? 3 : 5))
          )
            throw Error("试炼参数超出范围");
        if (
          !core.field_training_state(
            state.map ?? -1,
            state.phase ?? -1,
            state.hp ?? -1,
            state.beastHP ?? -1,
          )
        )
          throw Error("试炼状态设置失败");
        publish();
      },
      step(x, y, b) {
        core.field_input(x, y, b);
        core.field_tick();
        publish();
      },
      stop() {},
    };
  }
  const api =
    location.hostname === "douluo.mryunqi.com"
      ? "https://dapi.mryunqi.com"
      : location.origin;
  const url = new URL("/play", api);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  url.searchParams.set("v", "2");
  const prediction = new Prediction(core.field_move);
  scene.prediction = prediction;
  const socket = new WebSocket(url);
  socket.binaryType = "arraybuffer";
  const packet = new Uint8Array(7);
  const probe = new Uint8Array([3, 0, 0]);
  const probeInterval = 2000;
  let probeId = 0;
  let probeAt = -Infinity;
  let responseAt = -Infinity;
  let rttMs: number | null = null;
  let ended = false;
  await new Promise<void>((resolve, reject) => {
    let initialized = false;
    const fail = () => {
      clearTimeout(timer);
      if (initialized) {
        if (!ended) {
          ended = true;
          onClose();
        }
      } else
        reject(Error("联机服务未响应，请从 Rust 服务地址进入或选择单人试炼。"));
    };
    const timer = setTimeout(() => {
      socket.close();
      fail();
    }, 6000);
    socket.onmessage = (e) => {
      try {
        const bytes = new Uint8Array(e.data);
        const now = performance.now();
        if (bytes.length === 3 && bytes[0] === 3) {
          const roundTrip = now - probeAt;
          if (
            bytes[1] === probe[1] &&
            bytes[2] === probe[2] &&
            roundTrip < probeInterval
          ) {
            rttMs = Math.round(roundTrip);
            responseAt = now;
          }
          return;
        }
        if (bytes[0] !== 2 || bytes.length < 25) throw Error("缺少预测快照");
        const end = bytes.length - 7;
        const trailer = new DataView(e.data, end);
        const tick = trailer.getUint32(3, true);
        const spacing = (tick - prediction.tick) >>> 0;
        const warp = !scene.ready || scene.map !== bytes[2];
        const down = !!scene.player.down;
        bytes[0] = 1;
        scene.accept(
          bytes.subarray(0, end),
          now,
          Math.max(75, Math.min(150, spacing * tickSeconds * 1000)),
        );
        const p = scene.player,
          fraction = bytes[end + 2];
        prediction.reconcile(
          scene.map,
          p.x * 64 + (fraction & 3),
          p.y * 64 + (fraction >> 2),
          trailer.getUint16(0, true),
          tick,
          warp || !!p.down !== down,
        );
        initialized = true;
        clearTimeout(timer);
        resolve();
      } catch {
        socket.close();
        fail();
      }
    };
    socket.onerror = fail;
    socket.onclose = fail;
  });
  return {
    mode,
    get rttMs() {
      return performance.now() - responseAt < 3 * probeInterval ? rttMs : null;
    },
    step(x, y, b) {
      prediction.beginTick();
      if (socket.readyState !== WebSocket.OPEN || socket.bufferedAmount > 4096)
        return;
      const now = performance.now();
      if (now - probeAt >= probeInterval) {
        probeId++;
        probe[1] = probeId & 255;
        probe[2] = probeId >> 8;
        probeAt = now;
        socket.send(probe);
      }
      if (scene.player.down || !(x || y || b) || prediction.full) return;
      const seq = prediction.command(scene.map, x, y);
      if (
        b & 4 &&
        now - scene.player.jumpAt >= jumpMs &&
        !scene.player.jumpBucket
      )
        scene.player.jumpAt = now;
      packet[0] = 2;
      packet[1] = seq & 255;
      packet[2] = seq >> 8;
      packet[3] = scene.map;
      packet[4] = x;
      packet[5] = y;
      packet[6] = b;
      socket.send(packet);
    },
    stop() {
      ended = true;
      socket.close();
    },
  };
}
