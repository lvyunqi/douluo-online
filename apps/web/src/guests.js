import { decodeVideoSettings, encodeVideoSettings, videoSettingsCount } from "./video-settings.js";

const storeKey = "douluo.east-gate.guest.v1";
const VIDEO_SETTINGS = 12;
const MOTION_SETTINGS = 14;
const motionSets = ["elaina", "valley"];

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
  constructor(onFrame, onStatus, arrival, onTerrain, onJump, video, motion) {
    this.onFrame = onFrame;
    this.onStatus = onStatus;
    this.arrival = arrival;
    this.onTerrain = onTerrain;
    this.onJump = onJump;
    this.video = video;
    this.motion = motion;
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
    this.#takeTravelRequest()?.reject(new Error("连接中断，重连后可重试传送。"));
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
    this.canTravel = false;
    this.canJump = false;
    this.videoSupported = false;
    this.motionSupported = false;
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
      if (type === VIDEO_SETTINGS) {
        if (view.byteLength === 1 + videoSettingsCount) {
          const preferences = decodeVideoSettings(new Uint8Array(data, 1));
          if (preferences) {
            this.videoSupported = true;
            if (!this.pendingVideo) this.video?.restore(preferences);
          }
        } else if (view.byteLength === 4 && this.videoRequest?.id === view.getUint16(1, true)) {
          this.#finishVideoSave(view.getUint8(3));
        }
        return;
      }
      if (type === MOTION_SETTINGS) {
        if (view.byteLength === 2) {
          const source = motionSets[view.getUint8(1)];
          if (source) {
            this.motionSupported = true;
            if (this.pendingMotion === undefined) this.motion?.restore(source);
            this.#sendMotionSettings();
          }
        } else if (view.byteLength === 4 && this.motionRequest?.id === view.getUint16(1, true)) {
          this.#finishMotionSave(view.getUint8(3));
        }
        return;
      }
      if (type === 1 && view.byteLength === 5)
        this.id = view.getUint32(1, true);
      if (type === 10 && view.byteLength === 2)
        this.canTravel = view.getUint8(1) === 1;
      if (type === 11) {
        if (view.byteLength === 2) this.canJump = view.getUint8(1) === 1;
        else if (this.ready && view.byteLength === 9)
          this.onJump(view.getUint32(1, true), view.getUint32(5, true));
        return;
      }
      if (type === 9 && view.byteLength >= 4) {
        const pending = this.travelRequest;
        if (pending?.id !== view.getUint16(1, true)) return;
        const status = view.getUint8(3);
        if (status === 0 && view.byteLength === 14) {
          this.#takeTravelRequest().resolve({
            x: view.getInt32(4, true), z: view.getInt32(8, true), seq: view.getUint16(12, true),
          });
        } else if (status !== 0 && view.byteLength === 4) {
          this.#takeTravelRequest().reject(new Error("暂时无法传送到这里，请稍后再试。"));
        }
        return;
      }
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
        const admitted = !this.ready;
        if (admitted) this.onStatus("");
        this.ready = true;
        if (admitted) {
          this.#sendVideoSettings();
          this.#sendMotionSettings();
        }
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
      clearTimeout(this.videoRequest?.deadline);
      clearTimeout(this.videoRetry);
      this.videoRequest = this.videoRetry = undefined;
      if (this.pendingVideo) this.video?.status("设置将在重连后保存");
      clearTimeout(this.motionRequest?.deadline);
      clearTimeout(this.motionRetry);
      this.motionRequest = this.motionRetry = undefined;
      if (this.pendingMotion !== undefined && this.motionSupported) this.motion?.status("重连后同步动作设置");
      this.#takeTravelRequest()?.reject(new Error("连接中断，重连后可重试传送。"));
      this.onTerrain(null);
      this.onFrame([], this.id, true);
      this.onStatus(reason);
      if (!this.suspended)
        this.retry = setTimeout(() => this.open(), this.backoff);
      this.backoff = Math.min(5000, this.backoff * 1.7);
    };
  }
  saveVideoSettings(preferences) {
    this.pendingVideo = encodeVideoSettings(preferences);
    this.#sendVideoSettings();
  }
  #sendVideoSettings() {
    if (!this.pendingVideo || this.videoRequest || this.videoRetry) return;
    if (!this.ready || this.socket.readyState !== WebSocket.OPEN) {
      this.video?.status("设置将在重连后保存");
      return;
    }
    if (!this.videoSupported) {
      this.video?.status("服务器暂未启用设置同步");
      return;
    }
    const id = this.videoId = ((this.videoId ?? 0) + 1) & 65535;
    const values = this.pendingVideo;
    const packet = new Uint8Array(3 + videoSettingsCount);
    packet.set([VIDEO_SETTINGS, id & 255, id >> 8]);
    packet.set(values, 3);
    const deadline = setTimeout(() => this.#finishVideoSave(2), 6000);
    this.videoRequest = { id, values, deadline };
    this.video?.status("正在保存画质设置…");
    this.socket.send(packet);
  }
  #finishVideoSave(status) {
    const request = this.videoRequest;
    clearTimeout(request.deadline);
    this.videoRequest = undefined;
    if (status <= 1) {
      if (this.pendingVideo === request.values) {
        this.pendingVideo = undefined;
        this.video?.status(status === 0 ? "画质设置已保存" : "画质设置保存失败");
      }
      this.#sendVideoSettings();
      return;
    }
    this.video?.status("暂时无法保存，正在重试");
    this.videoRetry = setTimeout(() => {
      this.videoRetry = undefined;
      this.#sendVideoSettings();
    }, 2500);
  }
  saveMotionSettings(source) {
    if (!motionSets.includes(source)) return;
    this.pendingMotion = source;
    this.#sendMotionSettings();
  }
  #sendMotionSettings() {
    if (this.pendingMotion === undefined || this.motionRequest || this.motionRetry) return;
    if (!this.ready || this.socket.readyState !== WebSocket.OPEN) return;
    if (!this.motionSupported) return;
    const id = this.motionId = ((this.motionId ?? 0) + 1) & 65535;
    const source = this.pendingMotion;
    const deadline = setTimeout(() => this.#finishMotionSave(2), 6000);
    this.motionRequest = { id, source, deadline };
    this.motion?.status("正在保存动作设置…");
    this.socket.send(Uint8Array.of(MOTION_SETTINGS, id & 255, id >> 8, motionSets.indexOf(source)));
  }
  #finishMotionSave(status) {
    const request = this.motionRequest;
    clearTimeout(request.deadline);
    this.motionRequest = undefined;
    if (status <= 1) {
      if (this.pendingMotion === request.source) {
        this.pendingMotion = undefined;
        this.motion?.status(status === 0 ? "动作设置已保存" : "动作设置保存失败");
      }
      this.#sendMotionSettings();
      return;
    }
    this.motion?.status("暂时无法保存动作设置，正在重试");
    this.motionRetry = setTimeout(() => {
      this.motionRetry = undefined;
      this.#sendMotionSettings();
    }, 2500);
  }
  #takeTravelRequest() {
    const request = this.travelRequest;
    this.travelRequest = undefined;
    clearTimeout(request?.deadline);
    return request;
  }
  async travel(route) {
    const socket = this.socket;
    if (!this.ready || socket.readyState !== WebSocket.OPEN) throw new Error("正在重连，请稍后再试。");
    if (!this.canTravel) throw new Error("服务器暂未开放游戏内传送。");
    if (this.travelRequest) throw new Error("正在传送，请稍候。");
    const id = this.travelId = ((this.travelId ?? 0) + 1) & 65535;
    return new Promise((resolve, reject) => {
      const deadline = setTimeout(() => {
        this.#takeTravelRequest().reject(new Error("传送确认超时，正在同步位置。"));
        // A lost confirmation leaves the movement queue's base unknown until admission.
        socket.close();
      }, 12_000);
      this.travelRequest = { id, resolve, reject, deadline };
      socket.send(Uint8Array.of(9, id, id >> 8, route));
    });
  }
  testTerrain() {
    if (!this.ready || this.socket.readyState !== WebSocket.OPEN) return false;
    this.socket.send(Uint8Array.of(6));
    return true;
  }
  jump() {
    if (!this.ready || !this.canJump || this.travelRequest || this.socket.readyState !== WebSocket.OPEN ||
        this.socket.bufferedAmount > 2048) return false;
    this.socket.send(Uint8Array.of(11));
    return true;
  }
  command = (seq, dx, dz) => {
    if (
      !this.ready ||
      this.travelRequest ||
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
