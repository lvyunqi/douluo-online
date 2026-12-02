import { accountRequest } from "./account-api.js";

const number = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 3 });
export const attributeNames = ["力量", "敏捷", "体魄", "精神", "意志"];
const attributeKeys = ["strength", "agility", "vitality", "spirit", "will"];
export const qualityNames = { waste: "废武魂", common: "普通武魂", excellent: "优秀武魂", top: "顶级武魂", divine: "神级武魂" };
export const formNames = { beast: "兽武魂", tool: "器武魂", body: "本体武魂" };
export const mutationNames = { none: "稳定觉醒", beneficial: "良性变异", unstable: "异变武魂" };

function node(tag, text) {
  const element = document.createElement(tag);
  element.textContent = text;
  return element;
}

export function talent(soul) {
  const full = soul.innate_level === soul.unringed_level_cap;
  return `${full ? "先天满魂力" : "先天魂力"} ${soul.innate_level} 级`;
}

export function showGrowth(root, character, onUpdate) {
  if (!root.hasChildNodes()) root.innerHTML = `<h3 data-growth="title"></h3>
    <div class="growth-experience"><progress aria-label="魂力经验" data-growth="xp" max="1" value="0"></progress><span data-growth="label"></span></div>
    <p data-growth="gate"></p><div data-growth="souls" class="character-souls"></div>
    <div class="attribute-allocation"><h3>自由属性 <span data-growth="points"></span></h3>
      <div data-growth="controls"></div><p data-growth="status" role="status" hidden></p></div>`;
  const $ = (key) => root.querySelector(`[data-growth="${key}"]`);
  const title = $("title");
  const souls = $("souls");
  const progress = $("xp");
  const experience = $("label");
  const gate = $("gate");
  const controls = $("controls");
  const points = $("points");
  root.hidden = !character?.awakened;
  controls.replaceChildren();
  souls.replaceChildren();
  if (root.hidden) return;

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
      ? `第 ${next.ring_slot} 魂环 · ${next.level} 级突破 · 还需 ${remaining} 级${next.minimum_years ? ` · 最低 ${number.format(next.minimum_years)} 年` : ""}`
      : `已到 ${next.level} 级瓶颈，吸收第 ${next.ring_slot} 魂环后继续修炼${next.minimum_years ? ` · 最低 ${number.format(next.minimum_years)} 年` : ""}`;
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
    const detail = node("small", `${formNames[soul.form] ?? soul.form} · ${soul.role} · ${talent(soul)} · ${mutationNames[soul.mutation] ?? soul.mutation}`);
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
    absorb.addEventListener("click", () => mutate("characters/rings/absorb", { reward_event_id: reward.event_id }, "魂环已吸收。"));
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
    add.addEventListener("click", () => mutate("characters/allocate", { attribute: attributeKeys[index], amount: 1 }, "属性已保存。"));
    row.append(label, value, add);
    controls.append(row);
  }

  async function mutate(path, body, success) {
    if (root.getAttribute("aria-busy") === "true") return;
    root.setAttribute("aria-busy", "true");
    const status = $("status");
    status.hidden = false;
    status.textContent = "正在保存…";
    try {
      const updated = await accountRequest(path, { ...body, expected_revision: character.revision });
      onUpdate(updated);
      status.textContent = success;
      status.dataset.error = "false";
    } catch (error) {
      if (error.status === 409) {
        try { onUpdate((await accountRequest("auth/me")).character); } catch { /* Keep the current snapshot. */ }
      }
      status.dataset.error = "true";
      status.textContent = error.status === 409 ? "档案已变动，请核对后重试。" : error.message;
    } finally {
      root.removeAttribute("aria-busy");
    }
  }
}
