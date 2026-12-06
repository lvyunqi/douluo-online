import { bindRotatedScroll } from "./rotated-scroll.js";
import { gameplayKey, setShortcut } from "./key-bindings.js";
import { createTrialPresentation, trialName } from "./world/combat-view.js";
import { WOLF_SKILLS } from "./world/soul-beasts/wolf-training-skills.js";

const messages = ["", "这里是安全区", "落地后可施放", "暂时无法施放", "招式冷却中", "魂力不足", "再靠近一些"];

export function createCombatHud(scene, canPlay, cast, mobile, keyBindings) {
  const hud = document.getElementById("combat-hud");
  const toggle = hud.querySelector("#combat-toggle");
  const actions = hud.querySelector("#combat-actions");
  const viewport = hud.querySelector("#combat-overflow");
  const attack = hud.querySelector("#combat-attack");
  const skills = [...viewport.querySelectorAll("[data-combat-slot]")];
  const trial = document.getElementById("combat-trial-hud");
  const name = document.getElementById("combat-beast");
  const hp = document.getElementById("combat-beast-hp");
  const beastAttributes = document.getElementById("soul-beast-attributes");
  const attributeFields = Object.fromEntries([
    "id", "age", "rank", "power", "health", "attack", "defense", "speed", "critical", "wind",
  ].map((key) => [key, document.getElementById(`soul-beast-${key}`)]));
  const notice = document.getElementById("combat-notice");
  const vitals = document.getElementById("hud-vitals");
  const bars = [...vitals.querySelectorAll("progress")];
  const buttons = [attack, ...skills];
  const shortcuts = ["attack", ...skills.map((button) => `skill${button.dataset.combatSlot}`)];
  const trialButtons = [attack, skills[0]];
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  bindRotatedScroll(hud.closest("#game"), viewport);
  let config, state, presentation, receivedAt, noticeEnd = 0, lastPhase, nextInput = 0;
  let trialActive = false, airborne = false;
  let wolfFactory, wolfReady;
  const rankLabels = ["十年", "百年", "千年", "万年", "十万年", "四十万年", "五十万年", "七十万年以上"];
  const number = new Intl.NumberFormat("zh-CN");

  function updateAttributes(attributes, maxHP) {
    beastAttributes.hidden = !attributes;
    if (!attributes) return;
    attributeFields.id.textContent = attributes.id;
    attributeFields.age.textContent = `${number.format(attributes.ageYears)} 年`;
    attributeFields.rank.textContent = rankLabels[attributes.rank] ?? "未知";
    attributeFields.power.textContent = number.format(attributes.combatPower);
    attributeFields.health.textContent = number.format(maxHP);
    attributeFields.attack.textContent = number.format(attributes.attack);
    attributeFields.defense.textContent = number.format(attributes.defense);
    attributeFields.speed.textContent = `${(attributes.speedCms / 100).toFixed(2)} 米/秒`;
    attributeFields.critical.textContent = `${(attributes.criticalRateBps / 100).toFixed(1)}% / ${(attributes.criticalDamageBps / 100).toFixed(0)}%`;
    attributeFields.wind.textContent = `${(attributes.windDamageBps / 100).toFixed(1)}%`;
  }

  function loadWolf() {
    if (wolfReady) return wolfReady;
    wolfReady = import("./world/soul-beasts/wolf-training-view.js").then(({ createWolfTrainingPresentation }) => {
      wolfFactory = createWolfTrainingPresentation;
    }, (error) => {
      wolfReady = undefined;
      console.error(error);
    });
    return wolfReady;
  }

  function updateShortcuts() {
    setShortcut(toggle, keyBindings, "combat");
    buttons.forEach((button, index) => setShortcut(button, keyBindings, shortcuts[index]));
  }
  keyBindings.subscribe(updateShortcuts);
  updateShortcuts();
  const show = (text, now) => {
    if (notice.textContent !== text) notice.textContent = text;
    notice.hidden = !text;
    noticeEnd = now + 1300;
  };
  function setOpen(open) {
    if (!open && actions.contains(document.activeElement)) toggle.focus({ preventScroll: true });
    actions.hidden = !open;
    if (open) viewport.scrollTop = 0;
    toggle.setAttribute("aria-expanded", String(open));
    const label = open ? "退出战斗" : "进入战斗";
    toggle.setAttribute("aria-label", label);
    setShortcut(toggle, keyBindings, "combat");
  }

  function releasePointerFocus(button, event) {
    if (event.detail > 0 && document.activeElement === button) button.blur();
  }

  toggle.addEventListener("click", (event) => {
    if (!canPlay()) return;
    setOpen(actions.hidden);
    releasePointerFocus(toggle, event);
  });
  buttons.forEach((button, slot) => button.addEventListener("click", (event) => {
    releasePointerFocus(button, event);
    use(slot);
  }));
  addEventListener("keydown", (event) => {
    if (hud.hidden || !canPlay() || !gameplayKey(event)) return;
    if (keyBindings.matches("combat", event.code)) {
      event.preventDefault();
      if (!event.repeat) setOpen(actions.hidden);
      return;
    }
    if (actions.hidden) return;
    if (airborne && keyBindings.matches("recenter", event.code)) return;
    const slot = shortcuts.findIndex((action) => keyBindings.matches(action, event.code));
    const button = buttons[slot];
    if (!button) return;
    event.preventDefault();
    if (event.repeat) return;
    if (slot && (button.offsetTop < viewport.scrollTop ||
        button.offsetTop + button.offsetHeight > viewport.scrollTop + viewport.clientHeight)) {
      viewport.scrollTop = button.offsetTop;
    }
    use(slot);
  });
  function use(slot) {
    const button = buttons[slot];
    if (!canPlay() || actions.hidden || button.disabled) return;
    const now = performance.now();
    if (trialActive && slot < trialButtons.length) {
      if (now < nextInput || !cast(slot)) return;
      nextInput = now + 140;
      show(slot === 0 ? "普攻" : "风刃", now);
    }
    button.getAnimations().forEach((animation) => animation.cancel());
    button.animate([
      { scale: reducedMotion.matches ? 1 : .88, opacity: .64 },
      { scale: 1, opacity: 1 },
    ], { duration: 155, easing: "ease-out" });
  }
  function updateTrialSkill(label) {
    skills[0].setAttribute("aria-label", label);
    setShortcut(skills[0], keyBindings, "skill1");
  }
  function clear() {
    state = undefined;
    lastPhase = undefined;
    trial.hidden = vitals.hidden = true;
    beastAttributes.hidden = true;
    beastAttributes.open = false;
    trialActive = false;
    nextInput = 0;
    notice.hidden = true;
    for (const button of trialButtons) button.disabled = false;
    updateTrialSkill("第一魂技");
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
      case "state": {
        if (!!state?.wolf !== !!packet.wolf) clear();
        if (packet.wolf) loadWolf();
        if (state && packet.beastHP < state.beastHP)
          show(packet.beastHP === 0 ? (packet.wolf ? "击退疾风狼" : "击退灵兔") : "命中", now);
        else if (state && packet.hp < state.hp)
          show(packet.hp === 0 ? "倒地 · 准备重试" : "受到反击", now);
        state = packet;
        receivedAt = now;
        hp.max = state.beastMaxHP;
        hp.value = state.beastHP;
        updateAttributes(state.wolf?.attributes ?? state.soulBeastAttributes, state.beastMaxHP);
        for (const [index, [value, max]] of [[state.hp, state.maxHP], [state.sp, state.maxSP]].entries()) {
          bars[index].max = max;
          bars[index].value = value;
          bars[index].setAttribute("aria-valuetext", `${Math.ceil(value / 100)} / ${Math.ceil(max / 100)}`);
        }
        break;
      }
      case "reply":
        if (packet.status && messages[packet.status]) show(messages[packet.status], now);
        break;
    }
  }
  function draw(map, now, enabled, flying, inputBlocked, playerPosition) {
    airborne = flying;
    const visible = !!(state && (config || state.wolf));
    const interactive = visible && enabled && !inputBlocked;
    if (trial.hidden === interactive) trial.hidden = !interactive;
    if (vitals.hidden === interactive) vitals.hidden = !interactive;
    const soulBeastAttributes = state?.wolf?.attributes ?? state?.soulBeastAttributes;
    if (beastAttributes.hidden !== !soulBeastAttributes) beastAttributes.hidden = !soulBeastAttributes;
    if (!visible) return;
    if (state.wolf) {
      if (wolfFactory) presentation ??= wolfFactory(scene, { mobile });
      presentation?.update({ state, map, now, receivedAt, playerPosition });
    } else {
      presentation ??= createTrialPresentation(scene);
      const x = map.ORIGIN_X - config.z / 100, z = map.ORIGIN_Z + config.x / 100;
      presentation.update({ state, x, z, radius: config.radius, ground: map.combatGround, now });
    }
    if (!interactive) return;
    if (!trialActive) {
      trialActive = true;
      updateTrialSkill("第一魂技 · 风刃");
      if (actions.hidden) setOpen(true);
    }
    const elapsed = Math.max(0, now - receivedAt);
    const wolfSkill = WOLF_SKILLS[state.wolf?.action?.skill]?.label;
    const phase = state.down ? "倒地" : !state.beastHP ? "即将返回" : wolfSkill || (state.warning ? "准备反击" : "");
    const label = state.wolf ? "疾风狼" : trialName;
    const title = phase ? `${label} · ${phase}` : label;
    if (title !== lastPhase) {
      name.textContent = title;
      lastPhase = title;
    }
    trialButtons.forEach((button, slot) => {
      const unavailable = flying || !!state.down || !state.beastHP || elapsed < state.cooldowns[slot]
        || elapsed < state.cast || (slot === 1 && state.sp * 100 < state.maxSP * 16);
      if (button.disabled !== unavailable) button.disabled = unavailable;
    });
    if (!notice.hidden && now >= noticeEnd) notice.hidden = true;
  }
  return {
    receive, draw, clear, loadWolf,
    drawEffects(camera) { presentation?.draw?.(camera); },
    show() { hud.hidden = false; },
    get down() { return Boolean(state?.down); },
    snapshot: () => state && { ...state, presentation: presentation?.inspect() },
  };
}
