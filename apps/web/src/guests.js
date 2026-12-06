import { decodeVideoSettings, encodeVideoSettings, videoSettingsCount } from "./video-settings.js";
import { accountRequest } from "./account-api.js";
import { decodeWeather, WEATHER } from "./world/planet/weather-frame.js";

const VIDEO_SETTINGS = 12;
const FLIGHT = 13;
const ACCOUNT_ADMISSION = 14;
const COMBAT = 17;
export const NAMEPLATES = 18;
const nameDecoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

export function decodeNameplates(view) {
  const names = new Map();
  for (let at = 1; at < view.byteLength;) {
    if (view.byteLength - at < 5 || names.size >= 32) return;
    const id = view.getUint32(at, true);
    const size = view.getUint8(at + 4);
    at += 5;
    if (!size || size > 64 || at + size > view.byteLength || names.has(id)) return;
    try {
      names.set(id, nameDecoder.decode(new Uint8Array(view.buffer, view.byteOffset + at, size)));
    } catch {
      return;
    }
    at += size;
  }
  return names;
}

function decodeAttributes(view, at) {
  const id = Array.from(new Uint8Array(view.buffer, view.byteOffset + at, 16),
    (value) => value.toString(16).padStart(2, "0")).join("");
  return {
    id: `soul-beast-${id}`,
    ageYears: view.getUint32(at + 16, true),
    combatPower: view.getUint32(at + 20, true),
    attack: view.getUint16(at + 24, true),
    defense: view.getUint16(at + 26, true),
    speedCms: view.getUint16(at + 28, true),
    criticalRateBps: view.getUint16(at + 30, true),
    criticalDamageBps: view.getUint16(at + 32, true),
    windDamageBps: view.getUint16(at + 34, true),
    rank: view.getUint8(at + 36),
  };
}

function decodeWolf(view, version) {
  const hasAttributes = version === 8;
  const frameAt = hasAttributes ? 35 + 37 : 35;
  const noActionLength = frameAt + 16;
  const actionLength = frameAt + (hasAttributes ? 42 : 37);
  if (view.byteLength !== noActionLength && view.byteLength !== actionLength) return;
  let attributes;
  if (hasAttributes) {
    attributes = decodeAttributes(view, 35);
    attributes.id = `wolf-${attributes.id.slice("soul-beast-".length)}`;
  }
  const frame = {
    x: view.getInt32(frameAt, true), z: view.getInt32(frameAt + 4, true),
    yaw: view.getInt16(frameAt + 8, true) / 1000, moving: view.getUint8(frameAt + 10) === 1,
    marked: view.getInt32(frameAt + 11, true), shield: view.getUint8(frameAt + 15) / 100,
    ...(attributes ? { id: attributes.id, attributes } : {}),
  };
  if (view.byteLength === actionLength) {
    const actionAt = frameAt + 16;
    const skill = view.getUint8(actionAt);
    if (skill < 1 || skill > 10) return;
    const x = view.getInt32(actionAt + (hasAttributes ? 8 : 7), true);
    const z = view.getInt32(actionAt + (hasAttributes ? 12 : 11), true);
    frame.action = {
      skill,
      motion: hasAttributes ? view.getUint8(actionAt + 1) : 0,
      elapsed: view.getUint16(actionAt + (hasAttributes ? 2 : 1), true),
      impact: view.getUint16(actionAt + (hasAttributes ? 4 : 3), true),
      duration: view.getUint16(actionAt + (hasAttributes ? 6 : 5), true),
      x, z,
      toX: x + view.getInt16(actionAt + (hasAttributes ? 16 : 15), true),
      toZ: z + view.getInt16(actionAt + (hasAttributes ? 18 : 17), true),
      width: view.getUint16(actionAt + (hasAttributes ? 20 : 19), true) / 100,
      started: hasAttributes ? view.getUint32(actionAt + 22, true) : 0,
    };
  }
  return frame;
}

export function combatPacket(view) {
  const type = view.getUint8(1);
  if (type === 0 && view.byteLength === 2) return { type: "leave" };
  if (type === 5 && view.byteLength === 4) return { type: "movement", bps: view.getUint16(2, true) };
  if (type === 2 && view.byteLength === 12) return {
    type: "config", x: view.getInt32(2, true), z: view.getInt32(6, true),
    radius: view.getUint16(10, true) / 100,
  };
  if (type === 3 && view.byteLength === 5)
    return { type: "reply", request: view.getUint16(2, true), status: view.getUint8(4) };
  if (type === 9) {
    if (view.byteLength !== 35 + 37) return;
    return {
      type: "state", hp: view.getUint32(2, true), sp: view.getUint32(6, true),
      beastHP: view.getUint32(10, true), maxHP: view.getUint32(14, true), maxSP: view.getUint32(18, true),
      beastMaxHP: view.getUint32(22, true), warning: view.getUint8(26) * 100, respawn: view.getUint8(27) * 100,
      cooldowns: [view.getUint8(28) * 100, view.getUint8(29) * 100],
      down: view.getUint8(30) * 100, cast: view.getUint8(31) * 100, slot: view.getUint8(32),
      hit: view.getUint16(33, true), soulBeastAttributes: decodeAttributes(view, 35),
    };
  }
  const wolf = type === 7 || type === 8 ? decodeWolf(view, type) : undefined;
  if (type === 7 || type === 8 ? !wolf : type !== 1 || view.byteLength !== 35) return;
  return {
    type: "state", hp: view.getUint32(2, true), sp: view.getUint32(6, true),
    beastHP: view.getUint32(10, true), maxHP: view.getUint32(14, true), maxSP: view.getUint32(18, true),
    beastMaxHP: view.getUint32(22, true), warning: view.getUint8(26) * 100, respawn: view.getUint8(27) * 100,
    cooldowns: [view.getUint8(28) * 100, view.getUint8(29) * 100],
    down: view.getUint8(30) * 100, cast: view.getUint8(31) * 100, slot: view.getUint8(32),
    hit: view.getUint16(33, true), wolf,
  };
}

export class Guests {
  id = 0;
  rtt = 0;
  ready = false;
  weatherTransition = 0;
  constructor(onFrame, onStatus, arrival, onTerrain, onJump, video, initialTicket, onAuthenticationRequired, onCombat) {
    this.onFrame = onFrame;
    this.onStatus = onStatus;
    this.arrival = arrival;
    this.onTerrain = onTerrain;
    this.onJump = onJump;
    this.video = video;
    this.onCombat = onCombat;
    this.initialTicket = initialTicket;
    this.onAuthenticationRequired = onAuthenticationRequired;
    this.backoff = 500;
    addEventListener("pagehide", () => {
      this.suspended = true;
      clearTimeout(this.retry);
      this.ticketRequest?.abort();
      this.ticketRequest = undefined;
      this.expire?.();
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
    if (this.suspended || this.authenticationRequired || this.socket || this.ticketRequest) return;
    clearTimeout(this.retry);
    this.#takeTravelRequest()?.reject(new Error("连接中断，重连后可重试传送。"));
    const request = this.ticketRequest = new AbortController();
    const deadline = setTimeout(() => request.abort(), 8000);
    const ticket = this.initialTicket;
    this.initialTicket = undefined;
    const admission = ticket ? Promise.resolve({ secret: ticket })
      : accountRequest("characters/play-ticket", {}, request.signal);
    admission.then(({ secret }) => {
      if (request !== this.ticketRequest || this.suspended) return;
      if (!/^[0-9a-f]{64}$/.test(secret ?? "")) throw new Error("入场凭据无效");
      this.#openSocket(Uint8Array.from(secret.match(/../g), (byte) => parseInt(byte, 16)));
    }).catch((error) => {
      if (request !== this.ticketRequest || this.suspended) return;
      if (error.status === 401 || error.status === 409) {
        this.authenticationRequired = true;
        this.onAuthenticationRequired((secret) => {
          this.initialTicket = secret;
          this.authenticationRequired = false;
          this.open();
        });
        return;
      }
      this.onStatus("正在重新获取入场凭据");
      this.#retry();
    }).finally(() => {
      clearTimeout(deadline);
      if (request === this.ticketRequest) this.ticketRequest = undefined;
    });
  }
  #retry() {
    if (!this.suspended && !this.authenticationRequired)
      this.retry = setTimeout(() => this.open(), this.backoff * (0.8 + Math.random() * 0.4));
    this.backoff = Math.min(5000, this.backoff * 1.7);
  }
  #openSocket(ticket) {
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
    this.canFly = false;
    this.videoSupported = false;
    this.combatSupported = false;
    this.combatSequence = 0;
    this.probeAt = -Infinity;
    this.probePending = false;
    this.rtt = 0;
    socket.binaryType = "arraybuffer";
    const expire = this.expire = () => {
      socket.close();
      disconnected();
    };
    const deadline = setTimeout(expire, 9000);
    let names;
    let reason = "连接中断，正在重连";
    socket.onopen = () => {
      const data = new Uint8Array(this.arrival === undefined ? 33 : 34);
      data[0] = ACCOUNT_ADMISSION;
      data.set(ticket, 1);
      if (this.arrival !== undefined) data[33] = this.arrival;
      socket.send(data);
    };
    socket.onmessage = ({ data }) => {
      if (socket !== this.socket) return;
      if (!(data instanceof ArrayBuffer) || !data.byteLength) return;
      const view = new DataView(data);
      const type = view.getUint8(0);
      if (type === WEATHER) {
        const weather = decodeWeather(view);
        if (weather && this.id) {
          if (weather.snap) this.weatherTransition++;
          weather.transition = this.weatherTransition;
          this.weather = weather;
        }
        return;
      }
      if (type === NAMEPLATES) {
        names = decodeNameplates(view) ?? names;
        return;
      }
      if (type === COMBAT && view.byteLength >= 2) {
        if (!this.onCombat) return;
        if (view.byteLength === 2 && view.getUint8(1) === 4) {
          this.combatSupported = true;
          socket.send(Uint8Array.of(COMBAT, 2));
        } else {
          const packet = combatPacket(view);
          if (packet) this.onCombat(packet);
        }
        return;
      }
      if (type === FLIGHT && view.byteLength === 2) {
        this.canFly = view.getUint8(1) === 1;
        if (this.canFly) socket.send(Uint8Array.of(FLIGHT));
        return;
      }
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
      if ((type === 8 || type === FLIGHT) && this.id && view.byteLength >= 7) {
        const start = type === FLIGHT ? 8 : 7;
        if (view.byteLength < start) return;
        const end = type === FLIGHT ? start + 12 * view.getUint8(7) : view.byteLength;
        if (end > view.byteLength || (end - start) % 12 || (view.byteLength - end) % 21) return;
        const players = [];
        for (let at = start; at < end; at += 12) {
          const id = view.getUint32(at, true);
          players.push({
            id,
            name: names?.get(id),
            x: view.getInt32(at + 4, true),
            z: view.getInt32(at + 8, true),
          });
        }
        let index = 0;
        // Both tables use the room's ascending player ID order.
        for (let at = end; at < view.byteLength; at += 21) {
          const id = view.getUint32(at, true);
          while (index < players.length && players[index].id < id) index++;
          const p = players[index];
          if (p?.id === id) p.flight = { mode: view.getUint8(at + 4), y: view.getInt32(at + 5, true),
            heading: view.getInt16(at + 9, true), course: view.getInt16(at + 11, true),
            bank: view.getInt16(at + 13, true), speed: view.getInt16(at + 15, true),
            vy: view.getInt16(at + 17, true), gust: view.getUint16(at + 19, true) };
        }
        this.onFrame(players, this.id, !this.ready, view.getUint32(1, true),
          view.getUint16(5, true), performance.now());
        this.arrival = undefined;
        const admitted = !this.ready;
        if (admitted) this.onStatus("");
        this.ready = true;
        if (admitted) this.#sendVideoSettings();
        this.backoff = 500;
        clearTimeout(deadline);
      }
      if (
        type === 3 &&
        view.byteLength === 3 &&
        view.getUint16(1, true) === this.probeId
      ) {
        this.probePending = false;
        this.rtt = Math.round(performance.now() - this.probeAt);
      }
      if (type === 4 && view.byteLength === 2) {
        const error = view.getUint8(1);
        reason = error === 2 ? "此角色已在另一个页面，关闭后将自动进入"
          : error === 4 ? "正在重新获取入场凭据"
          : "角色存档暂不可用，正在重连";
      }
      if (type === 6) {
        if (view.byteLength === 15) {
          const x = view.getInt32(5, true);
          const z = view.getInt32(9, true);
          this.onTerrain({
            id: view.getUint32(1, true), x: x / 100, z: z / 100,
            fromX: x / 100, fromZ: z / 100, yaw: 0, kind: 0,
            ttl: view.getUint16(13, true) / 1000,
          });
        } else if (view.byteLength >= 3 && view.getUint8(1) === 1) {
          const count = view.getUint8(2);
          if (count > 12 || view.byteLength !== 3 + count * 25) return;
          for (let index = 0; index < count; index++) {
            const at = 3 + index * 25;
            this.onTerrain({
              id: view.getUint32(at, true),
              x: view.getInt32(at + 4, true) / 100,
              z: view.getInt32(at + 8, true) / 100,
              ttl: view.getUint16(at + 12, true) / 1000,
              kind: view.getUint8(at + 14),
              yaw: view.getInt16(at + 15, true) / 1000,
              fromX: view.getInt32(at + 17, true) / 100,
              fromZ: view.getInt32(at + 21, true) / 100,
            });
          }
        }
      }
    };
    const disconnected = () => {
      clearTimeout(deadline);
      if (socket !== this.socket) return;
      this.socket = undefined;
      this.ready = false;
      this.weather = undefined;
      clearTimeout(this.videoRequest?.deadline);
      clearTimeout(this.videoRetry);
      this.videoRequest = this.videoRetry = undefined;
      if (this.pendingVideo) this.video?.status("设置将在重连后保存");
      this.#takeTravelRequest()?.reject(new Error("连接中断，重连后可重试传送。"));
      this.onTerrain(null);
      this.onCombat?.({ type: "leave" });
      this.onFrame([], this.id, true);
      this.onStatus(reason);
      this.#retry();
    };
    socket.onclose = disconnected;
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
      this.expire();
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
  cast(slot) {
    if (!this.ready || !this.combatSupported || this.travelRequest || this.socket.readyState !== WebSocket.OPEN ||
        this.socket.bufferedAmount > 2048) return false;
    const seq = this.combatSequence = (this.combatSequence + 1) & 65535;
    this.socket.send(Uint8Array.of(COMBAT, 3, seq, seq >> 8, slot));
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
  flightCommand = (seq, turn, throttle, rise, flags, yaw) => {
    if (!this.ready || !this.canFly || this.travelRequest || this.socket.readyState !== WebSocket.OPEN ||
      this.socket.bufferedAmount > 2048) return false;
    this.socket.send(Uint8Array.of(FLIGHT, seq, seq >> 8, turn, throttle, rise, flags, yaw, yaw >> 8));
    return true;
  };
  ping() {
    const now = performance.now();
    if (!this.ready || this.socket.readyState !== WebSocket.OPEN) return;
    const elapsed = now - this.probeAt;
    if (this.probePending) {
      if (elapsed >= 8000 && document.visibilityState === "visible") this.expire();
      return;
    }
    if (elapsed < 2000) return;
    this.probeId = ((this.probeId ?? 0) + 1) & 65535;
    this.probeAt = now;
    this.probePending = true;
    this.socket.send(Uint8Array.of(3, this.probeId, this.probeId >> 8));
  }
}
