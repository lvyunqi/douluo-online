import { readAppearance, saveAppearance } from "./character/appearance.js";
import { accountRequest } from "./account-api.js";
import { showGrowth, attributeNames, qualityNames, formNames, mutationNames, talent } from "./growth.js";

const $ = (id) => document.getElementById(id);
const credentials = $("credentials");
const reset = $("reset");
const create = $("character-create");
const createLink = $("character-create-link");
const awakenLink = $("character-awaken-link");
const creatorScreen = $("startup-creator");
const creatorStatus = $("creator-status");
const awakeningScreen = $("startup-awakening");
const startupLoading = $("loading");
const recovery = $("recovery");
const panel = $("character-panel");
const content = $("account-content");
const retry = $("account-retry");
const status = $("account-status");
const profile = $("character-profile");
const enterGame = $("character-enter-game");
const startupAccount = $("startup-account");

if (startupAccount) {
  enterGame.addEventListener("click", (event) => {
    event.preventDefault();
    if (!busy) admit();
  });
}
const field = (form, name) => form.elements.namedItem(name);
const labels = {
  metal: "金", wood: "木", water: "水", fire: "火", earth: "土",
  light: "光明", dark: "黑暗", ice: "冰", wind: "风",
};
const number = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 3 });
const percent = new Intl.NumberFormat("zh-CN", { style: "percent", maximumFractionDigits: 2 });
let register = false;
let busy = false;
let pendingAdmissionError;
let currentCharacter;
let creator;

function admit() {
  if (!currentCharacter?.awakened) return;
  startupAccount.dispatchEvent(new Event("account-enter"));
}

function notify(message = "", error = false) {
  const target = creatorScreen && !creatorScreen.hidden ? creatorStatus : status;
  target.textContent = message;
  target.dataset.error = error;
  if (target === creatorStatus) target.hidden = !message;
}

function show(view) {
  credentials.hidden = view !== credentials;
  reset.hidden = view !== reset;
  panel.hidden = view !== panel;
  content.hidden = false;
  retry.hidden = true;
}

function showLogin(signUp = false) {
  currentCharacter = undefined;
  leaveCreator();
  if (awakeningScreen) awakeningScreen.hidden = true;
  if (startupAccount) { startupAccount.hidden = false; startupLoading.hidden = false; }
  register = signUp;
  show(credentials);
  $("choose-login").setAttribute("aria-pressed", !register);
  $("choose-register").setAttribute("aria-pressed", register);
  $("credentials-submit").textContent = register ? "注册" : "登录";
  $("register-hint").hidden = !register;
  $("show-reset").hidden = register;
  const password = field(credentials, "password");
  password.autocomplete = register ? "new-password" : "current-password";
  password.minLength = register ? 6 : 0;
}

function leaveCreator() {
  if (!creatorScreen || creatorScreen.hidden) return;
  creator.closeCreator();
  startupLoading.hidden = false;
  startupAccount.hidden = false;
  creatorStatus.hidden = true;
}

function node(tag, text) {
  const element = document.createElement(tag);
  element.textContent = text;
  return element;
}

function renderProfile(character) {
  $("character-summary").textContent = `${character.name} · ID ${character.id} · ${character.awakened
    ? `${character.title} ${character.level} 级` : "等待武魂觉醒"}`;
  if (awakenLink) awakenLink.hidden = character.awakened;
  enterGame.hidden = !character.awakened;
  showGrowth(profile.querySelector(".character-growth"), character, (updated) => {
    currentCharacter = updated;
    if (updated) renderProfile(updated);
    else void refresh(false);
  });
  const stats = $("character-stats");
  stats.replaceChildren();
  stats.hidden = !character.awakened;
  if (character.stats && character.awakened) {
    const s = character.stats;
    const primary = attributeNames.map((name, i) =>
      [name, number.format(s.primary_eighths[i] / 8)]);
    const derived = [
      ["当前生命", character.current_hp_centi], ["当前魂力", character.current_sp_centi],
      ["生命上限", s.max_hp_centi], ["魂力上限", s.max_sp_centi],
      ["战斗生命恢复 / 秒", s.hp_regen_combat_centi_per_second],
      ["静息生命恢复 / 秒", s.hp_regen_rest_centi_per_second],
      ["魂力恢复 / 秒", s.sp_regen_centi_per_second],
      ["物理攻击", s.physical_attack_centi], ["魂力攻击", s.soul_attack_centi],
      ["物理防御", s.physical_defense_centi], ["魂力防御", s.soul_defense_centi],
    ].map(([name, value]) => [name, number.format(value / 100)]);
    derived.push(["攻击速度", percent.format(s.attack_speed_bps / 10000)]);
    derived.push(["地面移动速度倍率", percent.format(s.move_speed_bps / 10000)]);
    derived.push(["控制抗性", percent.format(s.control_resistance_bps / 10000)]);
    for (const [name, value] of [...primary, ...derived, ["暴击率", percent.format(s.crit_bps / 10000)],
      ["暴击伤害", percent.format(s.crit_multiplier_bps / 10000)]])
      stats.append(node("dt", name), node("dd", value));
  }
  $("character-elements").replaceChildren(...character.elements.map((element) => {
    const row = document.createElement("tr");
    const name = node("th", labels[element.element]);
    name.scope = "row";
    row.append(name, node("td", percent.format(element.damage_bps / 10000)),
      node("td", percent.format(element.resistance_bps / 10000)));
    return row;
  }));
}

function showAwakening(character) {
  leaveCreator();
  startupAccount.hidden = true;
  startupLoading.hidden = true;
  awakeningScreen.hidden = false;
  currentCharacter = character;
  const button = $("awakening-action");
  const logout = $("awakening-logout");
  const status = $("awakening-status");
  const odds = awakeningScreen.querySelector(".awakening-odds");
  $("awakening-result").hidden = true;
  $("awakening-description").textContent = "触碰觉醒石，感应你的武魂。";
  status.hidden = true;
  odds.hidden = false;
  button.disabled = false;
  button.textContent = "开始觉醒";
  button.onclick = async () => {
    button.disabled = logout.disabled = true;
    button.textContent = "感应中…";
    status.hidden = true;
    try {
      const awakened = await accountRequest("characters/awaken", {});
      currentCharacter = awakened;
      displayAwakening(awakened);
      renderProfile(awakened);
      $("awakening-description").textContent = "武魂已记录在你的角色档案中。";
      button.textContent = "进入斗罗大陆";
      button.onclick = () => {
        awakeningScreen.hidden = true;
        startupLoading.hidden = false;
        admit();
      };
    } catch (error) {
      button.textContent = "重试觉醒";
      status.textContent = error.message;
      status.hidden = false;
    } finally {
      button.disabled = logout.disabled = false;
    }
  };
  button.focus({ preventScroll: true });
}

function displayAwakening(character) {
  const [soul, second] = character.martial_souls;
  const result = $("awakening-result");
  $("awakening-quality").textContent = qualityNames[soul.quality] ?? soul.quality;
  $("awakening-name").textContent = soul.name;
  $("awakening-detail").textContent = `${formNames[soul.form]} · ${soul.role} · ${mutationNames[soul.mutation]}`;
  $("awakening-talent").textContent = `${talent(soul)}${soul.innate_level > 10 ? " · 神级武魂突破" : ""}`;
  const secondSoul = $("awakening-second-soul");
  secondSoul.hidden = !second;
  if (second) {
    secondSoul.textContent = `双生武魂 · ${second.name} · ${qualityNames[second.quality]} · ${second.role}`;
  }
  result.hidden = false;
}

async function refresh(autoEnter = true) {
  let me;
  try {
    me = await accountRequest("auth/me");
  } catch (error) {
    if (error.status !== 401) throw error;
    showLogin();
    return;
  }
  show(panel);
  const character = currentCharacter = me.character;
  profile.hidden = !character;
  if (createLink) createLink.hidden = !!character;
  if (!character && creatorScreen) {
    if (!creatorScreen.hidden) return;
    creator ??= await import("./character-creator.js");
    creator.openCreator();
    startupAccount.hidden = true;
    startupLoading.hidden = true;
    return;
  }
  if (character && !character.awakened && awakeningScreen) {
    await showAwakening(character);
    return;
  }
  leaveCreator();
  if (character) {
    renderProfile(character);
    if (startupAccount && autoEnter && character.awakened) admit();
  }
}

async function action(run, trigger, initializing = false) {
  if (busy) return;
  busy = true;
  if (trigger) trigger.disabled = true;
  notify("请稍候…");
  try {
    notify(await run());
  } catch (error) {
    if (initializing) retry.hidden = false;
    notify(error instanceof TypeError ? "连接失败，请检查网络后重试。" : error.message, true);
  } finally {
    busy = false;
    if (trigger) trigger.disabled = false;
    if (pendingAdmissionError) handleAdmissionFailure();
  }
}

const refreshView = () => action(refresh, retry, true);
function handleAdmissionFailure() {
  const message = pendingAdmissionError;
  pendingAdmissionError = undefined;
  void action(async () => {
    await refresh(false);
    return message;
  }, undefined, true);
}
startupAccount?.addEventListener("account-admission-failed", (event) => {
  pendingAdmissionError = event.detail;
  if (!busy) handleAdmissionFailure();
});
retry.addEventListener("click", refreshView);
$("choose-login").addEventListener("click", () => { if (!busy) showLogin(); });
$("choose-register").addEventListener("click", () => { if (!busy) showLogin(true); });
$("show-reset").addEventListener("click", () => {
  if (busy) return;
  field(reset, "login").value = field(credentials, "login").value;
  show(reset);
  field(reset, "login").focus();
  notify();
});
$("cancel-reset").addEventListener("click", () => {
  if (busy) return;
  reset.reset();
  showLogin();
  field(credentials, "login").focus();
  notify();
});

credentials.addEventListener("submit", (event) => {
  event.preventDefault();
  action(async () => {
    const signingUp = register;
    const payload = { login: field(credentials, "login").value, password: field(credentials, "password").value };
    await accountRequest(signingUp ? "auth/register" : "auth/login", payload);
    credentials.reset();
    await refresh();
    if (creatorScreen?.hidden !== false) return signingUp ? "账号已创建。" : "已登录。";
  }, event.submitter);
});

create?.addEventListener("submit", (event) => {
  event.preventDefault();
  const nameInput = field(create, "name");
  const name = nameInput.value.trim().normalize("NFC");
  if (!name || [...name].length > 16) {
    notify("角色名需为 1–16 个字符。", true);
    nameInput.focus();
    return;
  }
  action(async () => {
    const { id } = await accountRequest("characters", { name });
    const appearance = creator.getAppearance();
    if (appearance) {
      try { saveAppearance(appearance, id); }
      catch { console.warn("角色外观未能保存到浏览器"); }
    }
    await refresh();
    return "角色已创建。";
  }, event.submitter);
});

$("awakening-logout")?.addEventListener("click", logOut);

function clearRecovery() {
  $("recovery-secret").value = "";
  $("recovery-result").hidden = true;
  recovery.reset();
}

recovery.addEventListener("submit", (event) => {
  event.preventDefault();
  action(async () => {
    const password = field(recovery, "password").value;
    clearRecovery();
    const { secret } = await accountRequest("auth/recovery-code", { password });
    $("recovery-secret").value = secret;
    $("recovery-result").hidden = false;
    return "请保存此恢复码。";
  }, event.submitter);
});

$("copy-recovery").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText($("recovery-secret").value);
    notify("恢复码已复制。");
  } catch {
    notify("请选中恢复码手动复制。");
  }
});

reset.addEventListener("submit", (event) => {
  event.preventDefault();
  action(async () => {
    const payload = Object.fromEntries(new FormData(reset));
    await accountRequest("auth/reset-password", payload);
    reset.reset();
    await refresh();
    return "密码已更新，请重新登录。";
  }, event.submitter);
});

function logOut(event) {
  action(async () => {
    await accountRequest("auth/logout", {});
    clearRecovery();
    showLogin();
    return "已退出登录。";
  }, event.currentTarget);
}

$("logout").addEventListener("click", logOut);
$("creator-logout")?.addEventListener("click", logOut);
$("account-edit-appearance")?.addEventListener("click", async () => {
  const id = currentCharacter?.id;
  if (busy || !id) return;
  try {
    const { openAppearanceEditor } = await import("./character/editor.js");
    if (currentCharacter?.id === id && !startupAccount.hidden)
      openAppearanceEditor(readAppearance(id), value => saveAppearance(value, id));
  } catch {
    notify("无法加载捏脸与外观，请重试。", true);
  }
});

addEventListener("keydown", (event) => {
  if (busy || $("character-editor")?.open || startupAccount?.hidden || content.hidden || panel.hidden || profile.hidden || event.defaultPrevented ||
      event.repeat || event.isComposing || event.ctrlKey || event.altKey || event.metaKey ||
      ["Tab", "Escape", "Shift", "Control", "Alt", "Meta"].includes(event.key) ||
      /^F\d{1,2}$/.test(event.key) ||
      panel.querySelector("details[open]") || !currentCharacter?.awakened) return;

  const focused = document.activeElement;
  if (focused instanceof Element && focused !== enterGame && focused.getClientRects().length &&
      focused.closest("a, button, input, select, textarea, summary, [contenteditable]:not([contenteditable='false'])")) return;

  event.preventDefault();
  enterGame.click();
});

addEventListener("pagehide", clearRecovery);
addEventListener("pageshow", (event) => { if (event.persisted) refreshView(); });
refreshView();
