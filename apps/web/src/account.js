import { accountRequest } from "./account-api.js";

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
const attributeNames = ["力量", "敏捷", "体魄", "精神", "意志"];
const attributeKeys = ["strength", "agility", "vitality", "spirit", "will"];
const qualityNames = { waste: "废武魂", common: "普通武魂", excellent: "优秀武魂", top: "顶级武魂", divine: "神级武魂" };
const formNames = { beast: "兽武魂", tool: "器武魂", body: "本体武魂" };
const mutationNames = { none: "稳定觉醒", beneficial: "良性变异", unstable: "异变武魂" };
let register = false;
let busy = false;
let pendingAdmissionError;
let currentCharacter;
let creator;

function admit() {
  if (!currentCharacter?.awakened) return;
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
  if (awakeningScreen) awakeningScreen.hidden = true;
  if (startupAccount) startupAccount.hidden = false;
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
  $("character-summary").textContent = `${character.name} · ID ${character.id} · ${character.awakened
    ? `${character.title} ${character.level} 级` : "等待武魂觉醒"}`;
  if (awakenLink) awakenLink.hidden = character.awakened;
  enterGame.hidden = !character.awakened;
  renderGrowth(character);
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

function renderGrowth(character) {
  const title = $("character-growth-title");
  const souls = $("character-souls");
  const progress = $("character-xp");
  const experience = $("character-xp-label");
  const gate = $("character-gate");
  const controls = $("attribute-controls");
  const points = $("attribute-points");
  const section = title.closest(".character-growth");
  section.hidden = !character.awakened;
  controls.replaceChildren();
  souls.replaceChildren();
  if (!character.awakened) return;

  title.textContent = `${character.title} · ${character.level} 级`;
  const need = character.xp_to_next_level ?? 0;
  progress.max = Math.max(1, need);
  progress.value = Math.min(character.xp_into_level, need);
  experience.textContent = character.level >= 150 ? "已达到当前版本等级上限"
    : character.next_gate?.available ? "已到突破关口，溢出经验不累计"
      : `${number.format(character.xp_into_level)} / ${number.format(need)} 魂力经验`;

  const next = character.next_gate;
  if (!next) gate.textContent = "当前没有待突破的关口。";
  else if (next.kind === "level_cap") gate.textContent = "已达到当前版本的 150 级上限。";
  else if (next.kind === "soul_ring") {
    const remaining = Math.max(0, next.level - character.level);
    gate.textContent = remaining
      ? `第 ${next.ring_slot} 魂环 · ${next.level} 级突破 · 还需 ${remaining} 级${next.minimum_years ? ` · 建议最低 ${number.format(next.minimum_years)} 年` : ""}`
      : `已到 ${next.level} 级瓶颈，吸收第 ${next.ring_slot} 魂环后继续修炼${next.minimum_years ? ` · 建议最低 ${number.format(next.minimum_years)} 年` : ""}`;
  } else if (next.kind === "divine_trial") {
    gate.textContent = `第九魂环齐备后，完成 ${next.level} 级神级晋升试炼。`;
  } else if (next.available) {
    gate.textContent = `已到 ${next.level} 级神级关口，需要完成试炼并获得 ${next.seals_required} 枚神性环印。`;
  } else if (character.level >= next.level) {
    gate.textContent = `${next.level} 级神级试炼已完成，可以继续修炼。`;
  } else {
    gate.textContent = `下一个神级关口：${next.level} 级 · 需要 ${next.seals_required} 枚神性环印。`;
  }

  for (const soul of character.martial_souls) {
    const card = document.createElement("div");
    card.className = "character-soul";
    const name = node("strong", soul.name);
    const quality = node("span", qualityNames[soul.quality] ?? soul.quality);
    const detail = node("small", `${formNames[soul.form] ?? soul.form} · ${soul.role} · 先天满魂力 ${soul.innate_level} 级 · ${mutationNames[soul.mutation] ?? soul.mutation}`);
    if (soul.innate_level > 10) detail.append(node("small", " · 神级武魂先天突破"));
    const rings = character.soul_rings.filter((ring) => ring.weapon_slot === soul.slot_no);
    const ringList = node("small", rings.length
      ? `已吸收 ${rings.length} / 9 枚魂环 · ${rings.map((ring) => `${ring.ring_slot}环 ${number.format(ring.years)}年`).join("、")}`
      : "尚未吸收魂环");
    card.append(name, quality, detail, ringList);
    souls.append(card);
  }

  for (const reward of character.pending_soul_rings) {
    const card = document.createElement("div");
    card.className = "character-soul character-soul-reward";
    const name = node("strong", `第 ${reward.ring_slot} 魂环 · ${number.format(reward.years)} 年`);
    const source = node("span", "待吸收");
    const detail = node("small", "魂兽猎场获得 · 吸收后开启下一阶段修炼");
    const absorb = node("button", "吸收魂环");
    absorb.type = "button";
    absorb.className = "soul-ring-absorb";
    absorb.addEventListener("click", () => absorbSoulRing(reward.event_id, absorb));
    card.append(name, source, detail, absorb);
    souls.append(card);
  }

  points.textContent = `剩余 ${character.free_attribute_points} 点`;
  for (let index = 0; index < attributeNames.length; index += 1) {
    const row = document.createElement("div");
    row.className = "attribute-row";
    const label = node("span", attributeNames[index]);
    const value = node("output", number.format(character.stats.primary_eighths[index] / 8));
    const add = node("button", "+1");
    add.type = "button";
    add.disabled = character.free_attribute_points === 0;
    add.setAttribute("aria-label", `增加${attributeNames[index]}`);
    add.addEventListener("click", () => allocateAttribute(attributeKeys[index], add));
    row.append(label, value, add);
    controls.append(row);
  }
}

async function allocateAttribute(attribute, button) {
  if (busy || !currentCharacter || currentCharacter.free_attribute_points < 1) return;
  const message = $("attribute-status");
  busy = true;
  button.disabled = true;
  message.hidden = false;
  message.textContent = "正在保存…";
  message.dataset.error = "false";
  try {
    await accountRequest("characters/allocate", {
      attribute, amount: 1, expected_revision: currentCharacter.revision,
    });
    await refresh(false);
    message.textContent = "属性已保存。";
  } catch (error) {
    message.textContent = error.message;
    message.dataset.error = "true";
  } finally {
    busy = false;
  }
}

async function absorbSoulRing(rewardEventId, button) {
  if (busy || !currentCharacter) return;
  const message = $("attribute-status");
  busy = true;
  button.disabled = true;
  message.hidden = false;
  message.textContent = "正在吸收魂环…";
  message.dataset.error = "false";
  try {
    await accountRequest("characters/rings/absorb", {
      reward_event_id: rewardEventId, expected_revision: currentCharacter.revision,
    });
    await refresh(false);
    message.textContent = "魂环已吸收，新的修炼阶段已开启。";
  } catch (error) {
    message.textContent = error.message;
    message.dataset.error = "true";
  } finally {
    busy = false;
  }
}

async function showAwakening(character) {
  if (!awakeningScreen) return;
  if (creatorScreen && !creatorScreen.hidden) leaveCreator();
  startupAccount.hidden = true;
  awakeningScreen.hidden = false;
  currentCharacter = character;
  const result = $("awakening-result");
  const action = $("awakening-action");
  const odds = awakeningScreen.querySelector(".awakening-odds");
  const description = $("awakening-description");
  const status = $("awakening-status");
  if (character.awakened) {
    displayAwakening(character);
    description.textContent = "武魂已觉醒，先天魂力、品质与成长路线已经记录。";
    action.textContent = "进入斗罗大陆";
    action.disabled = false;
    odds.hidden = true;
    action.onclick = () => {
      awakeningScreen.hidden = true;
      if (startupLoading) startupLoading.hidden = false;
      admit();
    };
    return;
  }
  result.hidden = true;
  odds.hidden = false;
  action.textContent = "开始觉醒";
  action.disabled = false;
  action.onclick = async () => {
    action.disabled = true;
    action.textContent = "武魂正在回应…";
    status.hidden = true;
    try {
      const awakened = await accountRequest("characters/awaken", {});
      currentCharacter = awakened;
      displayAwakening(awakened);
      description.textContent = "觉醒结果已与角色绑定。品质影响修炼效率，各类武魂都能成长到相同上限。";
      action.textContent = "进入斗罗大陆";
      odds.hidden = true;
      await refresh(false);
      currentCharacter = awakened;
      action.disabled = false;
      action.onclick = () => {
        awakeningScreen.hidden = true;
        if (startupLoading) startupLoading.hidden = false;
        admit();
      };
    } catch (error) {
      action.textContent = "重试觉醒";
      action.disabled = false;
      status.textContent = error.message;
      status.hidden = false;
    }
  };
  $("awakening-title").focus({ preventScroll: true });
}

function displayAwakening(character) {
  const [soul, second] = character.martial_souls;
  const result = $("awakening-result");
  $("awakening-quality").textContent = qualityNames[soul.quality] ?? soul.quality;
  $("awakening-name").textContent = soul.name;
  $("awakening-detail").textContent = `${formNames[soul.form]} · ${soul.role} · ${mutationNames[soul.mutation]}`;
  $("awakening-talent").textContent = `先天满魂力 ${soul.innate_level} 级${soul.innate_level > 10 ? " · 神级武魂突破" : ""}`;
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
    await accountRequest("characters", { name, appearance: creator.getAppearance() });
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

addEventListener("keydown", (event) => {
  if (busy || startupAccount?.hidden || content.hidden || panel.hidden || profile.hidden || event.defaultPrevented ||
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
