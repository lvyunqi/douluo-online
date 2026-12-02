import { createTrialPresentation, trialName } from "./world/combat-view.js";

const messages = ["", "这里是安全区", "落地后可施放", "暂时无法施放", "招式冷却中", "魂力不足", "再靠近一些"];

export function createCombatHud(scene, cast) {
  const hud = document.getElementById("combat-hud");
  const name = document.getElementById("combat-beast");
  const hp = document.getElementById("combat-beast-hp");
  const notice = document.getElementById("combat-notice");
  const vitals = document.getElementById("hud-vitals");
  const bars = [...vitals.querySelectorAll("progress")];
  const buttons = [...hud.querySelectorAll("button")];
  let config, state, presentation, receivedAt, noticeEnd = 0, lastPhase, nextInput = 0;
  const show = (text, now) => {
    if (notice.textContent !== text) notice.textContent = text;
    notice.hidden = !text;
    noticeEnd = now + 1300;
  };
  buttons.forEach((button, slot) => {
    button.addEventListener("click", () => use(slot));
  });
  addEventListener("keydown", (event) => {
    if (hud.hidden || event.repeat || event.defaultPrevented || event.isComposing ||
        event.ctrlKey || event.altKey || event.metaKey ||
        event.target.closest?.("button,input,select,textarea,[contenteditable]")) return;
    const slot = event.code === "KeyJ" ? 0 : event.code === "KeyK" ? 1 : -1;
    if (slot < 0) return;
    event.preventDefault();
    use(slot);
  });
  function use(slot) {
    const now = performance.now();
    if (hud.hidden || buttons[slot].disabled || now < nextInput || !cast(slot)) return;
    nextInput = now + 140;
    buttons[slot].animate([{ opacity: .64 }, { opacity: 1 }], { duration: 155 });
    show(slot === 0 ? "普攻" : "风刃", now);
  }
  function clear() {
    state = undefined;
    lastPhase = undefined;
    hud.hidden = vitals.hidden = true;
    presentation?.dispose();
    presentation = undefined;
  }
  function receive(packet, now = performance.now()) {
    switch (packet.type) {
      case "leave":
        clear();
        break;
      case "config":
        config = packet;
        break;
      case "state":
        if (state && packet.beastHP < state.beastHP)
          show(packet.beastHP === 0 ? "击退灵兔" : "命中", now);
        else if (state && packet.hp < state.hp)
          show(packet.hp === 0 ? "倒地 · 准备重试" : "受到反击", now);
        state = packet;
        receivedAt = now;
        hp.max = state.beastMaxHP;
        hp.value = state.beastHP;
        for (const [index, [value, max]] of [[state.hp, state.maxHP], [state.sp, state.maxSP]].entries()) {
          bars[index].max = max;
          bars[index].value = value;
          bars[index].setAttribute("aria-valuetext", `${Math.ceil(value / 100)} / ${Math.ceil(max / 100)}`);
        }
        break;
      case "reply":
        if (packet.status && messages[packet.status]) show(messages[packet.status], now);
        break;
    }
  }
  function draw(map, now, enabled, flying, inputBlocked) {
    const visible = !!(config && state);
    const interactive = visible && enabled && !inputBlocked;
    if (hud.hidden === interactive) hud.hidden = !interactive;
    if (vitals.hidden === interactive) vitals.hidden = !interactive;
    if (!visible) return;
    presentation ??= createTrialPresentation(scene);
    const x = map.ORIGIN_X - config.z / 100, z = map.ORIGIN_Z + config.x / 100;
    const ground = map.combatGround;
    presentation.update({ state, x, z, radius: config.radius, ground, now });
    if (!interactive) return;
    const elapsed = Math.max(0, now - receivedAt);
    const phase = state.down ? "倒地" : !state.beastHP ? "即将返回" : state.warning ? "准备反击" : "";
    if (phase !== lastPhase) {
      name.textContent = phase ? `${trialName} · ${phase}` : trialName;
      lastPhase = phase;
    }
    buttons.forEach((button, slot) => {
      const unavailable = flying || !!state.down || !state.beastHP || elapsed < state.cooldowns[slot]
        || elapsed < state.cast || (slot === 1 && state.sp * 100 < state.maxSP * 16);
      if (button.disabled !== unavailable) button.disabled = unavailable;
    });
    if (!notice.hidden && now >= noticeEnd) notice.hidden = true;
  }
  return {
    receive, draw, clear,
    get down() { return Boolean(state?.down); },
    snapshot: () => state && { ...state, presentation: presentation?.inspect() },
  };
}
