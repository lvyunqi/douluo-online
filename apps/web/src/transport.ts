import { Scene } from "./state";
import coreUrl from "./soul_field.wasm?url";
export type Mode = "training" | "online";
export interface Transport {
  mode: Mode;
  step(x: number, y: number, buttons: number): void;
  stop(): void;
}
interface Core extends WebAssembly.Exports {
  memory: WebAssembly.Memory;
  field_init: () => void;
  field_input: (x: number, y: number, b: number) => void;
  field_tick: () => void;
  field_snapshot: () => number;
}
export async function connect(
  mode: Mode,
  scene: Scene,
  onClose: () => void,
): Promise<Transport> {
  if (mode === "training") {
    const response = await fetch(coreUrl);
    if (!response.ok) throw Error("未找到 CI 生成的试炼核心");
    const { instance } = await WebAssembly.instantiate(
      await response.arrayBuffer(),
      {},
    );
    const api = instance.exports as Core;
    api.field_init();
    const pointer = api.field_snapshot(),
      scratch = new Uint8Array(api.memory.buffer, pointer, 18);
    const publish = () => {
      api.field_snapshot();
      scene.accept(scratch, performance.now(), 1000 / 30);
    };
    publish();
    return {
      mode,
      step(x, y, b) {
        api.field_input(x, y, b);
        api.field_tick();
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
  const socket = new WebSocket(url);
  socket.binaryType = "arraybuffer";
  const packet = new Uint8Array([1, 0, 0, 0]);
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
        scene.accept(new Uint8Array(e.data), performance.now(), 100);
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
  let tick = 0,
    previousX = 0,
    previousY = 0;
  return {
    mode,
    step(x, y, b) {
      if (socket.readyState !== WebSocket.OPEN) return;
      // Send direction changes immediately and refresh held movement every 100 ms.
      if (
        !b &&
        x === previousX &&
        y === previousY &&
        (!(x || y) || ++tick % 3 !== 0)
      )
        return;
      if (socket.bufferedAmount > 4096) {
        socket.close();
        return;
      }
      packet[1] = x;
      packet[2] = y;
      packet[3] = b;
      socket.send(packet);
      previousX = x;
      previousY = y;
    },
    stop() {
      ended = true;
      socket.close();
    },
  };
}
