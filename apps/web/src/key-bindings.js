const skillNames = "一二三四五六七八九";
export const keyboardGroups = {
  移动: [
    ["forward", "前进"], ["left", "向左"], ["backward", "后退"], ["right", "向右"],
    ["walk", "慢走"], ["jump", "跳跃 / 爬升"],
  ],
  飞行: [
    ["flight", "起飞 / 降落"], ["descend", "下降"],
    ["boost", "飞行加速"], ["recenter", "飞行视角回正"],
  ],
  界面: [
    ["soulRings", "显示 / 隐藏魂环"], ["map", "打开地图"],
    ["player", "人物属性"], ["inventory", "背包"],
  ],
  战斗: [
    ["combat", "进入 / 退出战斗"], ["attack", "普通攻击"],
    ...Array.from(skillNames, (name, i) => [`skill${i + 1}`, `第${name}魂技`]),
  ],
};

const labels = Object.fromEntries(Object.values(keyboardGroups).flat());
const defaults = {
  forward: ["KeyW", "ArrowUp"], left: ["KeyA", "ArrowLeft"],
  backward: ["KeyS", "ArrowDown"], right: ["KeyD", "ArrowRight"],
  walk: ["KeyZ"], jump: ["Space"], flight: ["KeyF"], descend: ["KeyC"],
  boost: ["ShiftLeft"], recenter: ["KeyR"], soulRings: ["KeyG"],
  map: ["KeyM"], player: ["KeyP"], inventory: ["KeyI"],
  combat: ["KeyB"], attack: ["KeyJ", "KeyR"],
  ...Object.fromEntries(Array.from(skillNames, (_, i) => {
    const slot = i + 1;
    return [`skill${slot}`, [`Digit${slot}`, `Numpad${slot}`, ...(i === 0 ? ["KeyK"] : [])]];
  })),
};

const storageKey = "douluo.keyboard-bindings.v1";
const bindable = /^(?:Key[A-Z]|(?:Digit|Numpad)[0-9]|Arrow(?:Up|Down|Left|Right)|ShiftLeft|Space)$/;
const canonical = (code) => code === "ShiftRight" ? "ShiftLeft" : code;
const names = {
  Space: "空格", ShiftLeft: "Shift", ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→",
};

export function keyLabel(code) {
  if (code.startsWith("Numpad")) return `小键盘 ${code.slice(6)}`;
  return names[canonical(code)] ?? code.replace(/^(Key|Digit)/, "");
}

function keycapLabel(code) {
  return code.startsWith("Numpad") ? `Num ${code.slice(6)}` : keyLabel(code);
}

export function gameplayKey(event) {
  if (event.defaultPrevented || event.isComposing || !event.code || event.keyCode === 229 ||
      event.altKey || event.ctrlKey || event.metaKey ||
      event.target.closest?.("input,textarea,select,[contenteditable]")) return false;
  // Keep native activation when navigating a button or link with the keyboard.
  return event.code !== "Space" || !event.target.closest?.("button:focus-visible,a:focus-visible");
}

export function setShortcut(button, keys, action) {
  const codes = keys.codes(action);
  const ariaKeys = codes.map((code) => code === "Space" ? "Space" : code.startsWith("Arrow") ? code
    : code.startsWith("Numpad") ? code.slice(6) : keyLabel(code));
  button.setAttribute("aria-keyshortcuts", [...new Set(ariaKeys)].join(" "));
  button.title = `${button.getAttribute("aria-label")}（${codes.map(keyLabel).join(" / ")}）`;
  let badge = button.querySelector(".hud-keycap");
  if (!badge) {
    badge = document.createElement("kbd");
    badge.className = "hud-keycap";
    badge.setAttribute("aria-hidden", "true");
    button.append(badge);
  }
  badge.textContent = keycapLabel(codes[0]);
}

export function createKeyBindings() {
  let overrides = {};
  const listeners = new Set();
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey));
    for (const [id, code] of Object.entries(stored ?? {})) {
      if (Object.hasOwn(defaults, id) && typeof code === "string" && bindable.test(code) &&
          code !== defaults[id][0]) overrides[id] = code;
    }
  } catch {
    // Blocked storage or unusable data leaves the defaults available.
  }

  function codes(id) { return Object.hasOwn(overrides, id) ? [overrides[id]] : defaults[id]; }

  function conflictFor(id, code, restoringDefault = false) {
    return Object.keys(defaults).find((other) => {
      if (other === id || !codes(other).includes(code)) return false;
      const sharedDefault = code === "KeyR" && restoringDefault && !Object.hasOwn(overrides, other) &&
        (id === "attack" && other === "recenter" || id === "recenter" && other === "attack");
      return !sharedDefault;
    });
  }

  // R has two default meanings, selected by whether the player is airborne.
  // Custom bindings are checked for conflicts against every active key.
  if (Object.entries(overrides).some(([id, code]) => conflictFor(id, code))) overrides = {};

  function commit() {
    let saved = false;
    try {
      if (Object.keys(overrides).length) localStorage.setItem(storageKey, JSON.stringify(overrides));
      else localStorage.removeItem(storageKey);
      saved = true;
    } catch {
      // Bindings still apply in memory for this session.
    }
    for (const listener of listeners) listener();
    return saved;
  }

  return {
    codes,
    matches: (id, code) => codes(id).includes(canonical(code)),
    bind(id, code) {
      code = canonical(code);
      if (!Object.hasOwn(defaults, id) || !bindable.test(code)) return { ok: false, reason: "invalid" };
      if (code === codes(id)[0]) return { ok: true, saved: commit() };
      const nextCodes = code === defaults[id][0] ? defaults[id] : [code];
      for (const next of nextCodes) {
        const conflict = conflictFor(id, next, nextCodes === defaults[id]);
        if (conflict) return { ok: false, reason: "conflict", conflict: labels[conflict] };
      }
      if (nextCodes === defaults[id]) delete overrides[id];
      else overrides[id] = code;
      return { ok: true, saved: commit() };
    },
    reset() { overrides = {}; return commit(); },
    subscribe(listener) { listeners.add(listener); },
  };
}
