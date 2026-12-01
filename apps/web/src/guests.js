const storeKey = "douluo.east-gate.guest.v1";

// Keep the private reconnect key off URLs, labels and diagnostics.
let transient;
function guestKey() {
  let key;
  try {
    key = localStorage.getItem(storeKey);
  } catch {
    /* storage can be disabled */
  }
  if (!/^[0-9a-f]{64}$/.test(key ?? "")) {
    key = transient ??= Array.from(
      crypto.getRandomValues(new Uint8Array(32)),
      (n) => n.toString(16).padStart(2, "0"),
    ).join("");
    try {
      localStorage.setItem(storeKey, key);
    } catch {
      /* keep identity for this page */
    }
  }
  return Uint8Array.from(key.match(/../g), (byte) => parseInt(byte, 16));
}

export class Guests {
  id = 0;
  rtt = 0;
  ready = false;
  constructor(onFrame, onStatus, arrival, onTerrain) {
    this.onFrame = onFrame;
    this.onStatus = onStatus;
    this.arrival = arrival;
    this.onTerrain = onTerrain;
    this.backoff = 500;
    addEventListener("pagehide", () => {
      this.suspended = true;
      clearTimeout(this.retry);
      this.socket?.close();
    });
    addEventListener("pageshow", () => {
      if (this.suspended) {
        this.suspended = false;
        this.open();
      }
    });
    this.open();
  }
  open() {
    const host =
      location.hostname === "douluo.mryunqi.com"
        ? "dapi.mryunqi.com"
        : location.host;
    const socket = new WebSocket(
      (location.protocol === "https:" ? "wss://" : "ws://") +
        host +
        "/alpha/play",
    );
    this.socket = socket;
    this.id = 0;
    this.ready = false;
    this.probeAt = -Infinity;
    this.rtt = 0;
    socket.binaryType = "arraybuffer";
    const deadline = setTimeout(() => socket.close(), 9000);
    let reason = "连接中断，正在重连";
    socket.onopen = () => {
      const data = new Uint8Array(this.arrival === undefined ? 33 : 34);
      data[0] = 7;
      data.set(guestKey(), 1);
      if (this.arrival !== undefined) data[33] = this.arrival;
      socket.send(data);
    };
    socket.onmessage = ({ data }) => {
      if (socket !== this.socket) return;
      if (!(data instanceof ArrayBuffer) || !data.byteLength) return;
      const view = new DataView(data);
      const type = view.getUint8(0);
      if (type === 1 && view.byteLength === 5)
        this.id = view.getUint32(1, true);
      if (type === 8 && this.id && view.byteLength >= 7 && (view.byteLength - 7) % 12 === 0) {
        const players = [];
        for (let at = 7; at < view.byteLength; at += 12)
          players.push({
            id: view.getUint32(at, true),
            x: view.getInt32(at + 4, true),
            z: view.getInt32(at + 8, true),
          });
        this.onFrame(players, this.id, !this.ready, view.getUint32(1, true),
          view.getUint16(5, true), performance.now());
        this.arrival = undefined;
        if (!this.ready) this.onStatus("");
        this.ready = true;
        this.backoff = 500;
        clearTimeout(deadline);
      }
      if (
        type === 3 &&
        view.byteLength === 3 &&
        view.getUint16(1, true) === this.probeId
      )
        this.rtt = Math.round(performance.now() - this.probeAt);
      if (type === 4 && view.byteLength === 2)
        reason =
          view.getUint8(1) === 2
            ? "此角色已在另一个页面，关闭后将自动进入"
            : "角色存档暂不可用，正在重连";
      if (type === 6 && view.byteLength === 15) this.onTerrain({
        id: view.getUint32(1, true),
        x: view.getInt32(5, true) / 100,
        z: view.getInt32(9, true) / 100,
        ttl: view.getUint16(13, true) / 1000,
      });
    };
    socket.onclose = () => {
      clearTimeout(deadline);
      if (socket !== this.socket) return;
      this.ready = false;
      this.onTerrain(null);
      this.onFrame([], this.id, true);
      this.onStatus(reason);
      if (!this.suspended)
        this.retry = setTimeout(() => this.open(), this.backoff);
      this.backoff = Math.min(5000, this.backoff * 1.7);
    };
  }
  testTerrain() {
    if (!this.ready || this.socket.readyState !== WebSocket.OPEN) return false;
    this.socket.send(Uint8Array.of(6));
    return true;
  }
  command = (seq, dx, dz) => {
    if (
      !this.ready ||
      this.socket.readyState !== WebSocket.OPEN ||
      this.socket.bufferedAmount > 2048
    ) return false;
    this.socket.send(Uint8Array.of(8, seq, seq >> 8, dx, dz));
    return true;
  };
  ping() {
    const now = performance.now();
    if (!this.ready || this.socket.readyState !== WebSocket.OPEN || now - this.probeAt < 2000) return;
    this.probeId = ((this.probeId ?? 0) + 1) & 65535;
    this.probeAt = now;
    this.socket.send(Uint8Array.of(3, this.probeId, this.probeId >> 8));
  }
}
