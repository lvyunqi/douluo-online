import { accountRequest } from "./account-api.js";

const $ = (id) => document.getElementById(id);
const credentials = $("credentials");
const reset = $("reset");
const create = $("character-create");
const createLink = $("character-create-link");
const creatorScreen = $("startup-creator");
const creatorStatus = $("creator-status");
const startupLoading = $("loading");
const recovery = $("recovery");
const panel = $("character-panel");
const content = $("account-content");
const retry = $("account-retry");
const status = $("account-status");
const profile = $("character-profile");
const enterGame = profile.querySelector(".account-enter");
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
  startupAccount.dispatchEvent(new CustomEvent("account-enter", {
    detail: { appearance: currentCharacter?.appearance ?? null },
  }));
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
  register = signUp;
  show(credentials);
  $("choose-login").setAttribute("aria-pressed", !register);
  $("choose-register").setAttribute("aria-pressed", register);
  $("credentials-submit").textContent = register ? "注册" : "登录";
  $("register-hint").hidden = !register;
  $("show-reset").hidden = register;
  const password = field(credentials, "password");
  password.autocomplete = register ? "new-password" : "current-password";
  password.minLength = register ? 15 : 0;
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
  $("character-summary").textContent = `${character.name} · ID ${character.id} · ${character.level === null
    ? "待觉醒" : `${character.level} 级`}`;
  const stats = $("character-stats");
  stats.replaceChildren();
  stats.hidden = character.stats === null;
  if (character.stats) {
    const s = character.stats;
    const primary = ["力量", "敏捷", "体魄", "精神", "意志"].map((name, i) =>
      [name, number.format(s.primary_eighths[i] / 8)]);
    const derived = [
      ["生命上限", s.max_hp_centi], ["魂力上限", s.max_sp_centi],
      ["物理攻击", s.physical_attack_centi], ["魂力攻击", s.soul_attack_centi],
      ["物理防御", s.physical_defense_centi], ["魂力防御", s.soul_defense_centi],
    ].map(([name, value]) => [name, number.format(value / 100)]);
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
  leaveCreator();
  if (character) {
    renderProfile(character);
    if (startupAccount && autoEnter) admit();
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
    await accountRequest("characters", { name, appearance: creator.getAppearance() });
    await refresh();
    return "角色已创建。";
  }, event.submitter);
});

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

addEventListener("keydown", (event) => {
  if (busy || startupAccount?.hidden || content.hidden || panel.hidden || profile.hidden || event.defaultPrevented ||
      event.repeat || event.isComposing || event.ctrlKey || event.altKey || event.metaKey ||
      ["Tab", "Escape", "Shift", "Control", "Alt", "Meta"].includes(event.key) ||
      /^F\d{1,2}$/.test(event.key) ||
      panel.querySelector("details[open]")) return;

  const focused = document.activeElement;
  if (focused instanceof Element && focused !== enterGame && focused.getClientRects().length &&
      focused.closest("a, button, input, select, textarea, summary, [contenteditable]:not([contenteditable='false'])")) return;

  event.preventDefault();
  enterGame.click();
});

addEventListener("pagehide", clearRecovery);
addEventListener("pageshow", (event) => { if (event.persisted) refreshView(); });
refreshView();
