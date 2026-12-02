import { accountRequest } from "./account-api.js";
import { readGuestCredential, writeGuestCredential } from "./guest-identity.js";

const $ = (id) => document.getElementById(id);
const credentials = $("credentials");
const reset = $("reset");
const create = $("character-create");
const recovery = $("recovery");
const panel = $("character-panel");
const content = $("account-content");
const retry = $("account-retry");
const status = $("account-status");
const field = (form, name) => form.elements.namedItem(name);
const labels = {
  metal: "金", wood: "木", water: "水", fire: "火", earth: "土",
  light: "光明", dark: "黑暗", ice: "冰", wind: "风",
};
const number = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 3 });
const percent = new Intl.NumberFormat("zh-CN", { style: "percent", maximumFractionDigits: 2 });
let register = false;
let busy = false;

function notify(message = "", error = false) {
  status.textContent = message;
  status.dataset.error = error;
}

function show(view) {
  credentials.hidden = view !== credentials;
  reset.hidden = view !== reset;
  panel.hidden = view !== panel;
  content.hidden = false;
  retry.hidden = true;
}

function showLogin(signUp = false) {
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
  $("register-claim").hidden = !register || !readGuestCredential();
  field(credentials, "bind").checked = false;
  showRegistrationName();
}

function showRegistrationName() {
  const bind = !$("register-claim").hidden && field(credentials, "bind").checked;
  $("register-name").hidden = !bind;
  field(credentials, "name").required = bind;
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

async function refresh() {
  let me;
  try {
    me = await accountRequest("auth/me");
  } catch (error) {
    if (error.status !== 401) throw error;
    showLogin();
    return;
  }
  show(panel);
  const character = me.character;
  const hasGuest = !!readGuestCredential();
  $("claim-guest").hidden = !hasGuest;
  $("claim-hint").hidden = !hasGuest;
  $("character-profile").hidden = !character;
  create.hidden = !!character;
  if (character) renderProfile(character);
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
  }
}

const refreshView = () => action(refresh, retry, true);
retry.addEventListener("click", refreshView);
$("choose-login").addEventListener("click", () => { if (!busy) showLogin(); });
$("choose-register").addEventListener("click", () => { if (!busy) showLogin(true); });
field(credentials, "bind").addEventListener("change", showRegistrationName);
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
    const guest = signingUp && field(credentials, "bind").checked ? readGuestCredential() : null;
    if (guest) payload.claim = { credential: guest, name: field(credentials, "name").value };
    await accountRequest(signingUp ? "auth/register" : "auth/login", payload);
    if (guest && readGuestCredential() === guest) writeGuestCredential(null);
    credentials.reset();
    await refresh();
    return guest ? "游客角色已绑定。" : signingUp ? "账号已创建。" : "已登录。";
  }, event.submitter);
});

create.addEventListener("submit", (event) => {
  event.preventDefault();
  action(async () => {
    const name = field(create, "name").value;
    if (event.submitter?.value === "claim") {
      const credential = readGuestCredential();
      if (!credential) throw new Error("此浏览器没有可绑定的游客角色。");
      await accountRequest("characters/claim-guest", { name, credential });
      if (readGuestCredential() === credential) writeGuestCredential(null);
    } else await accountRequest("characters", { name });
    create.reset();
    await refresh();
    return event.submitter?.value === "claim" ? "游客角色已绑定。" : "角色已创建。";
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

$("logout").addEventListener("click", (event) => action(async () => {
  await accountRequest("auth/logout", {});
  clearRecovery();
  await refresh();
  return "已退出登录。";
}, event.currentTarget));

addEventListener("pagehide", clearRecovery);
addEventListener("pageshow", (event) => { if (event.persisted) refreshView(); });
refreshView();
