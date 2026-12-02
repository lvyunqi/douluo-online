import { accountRequest } from "./account-api.js";
import { showGrowth, attributeNames as primaryNames } from "./growth.js";
import { bindRotatedScroll } from "./rotated-scroll.js";
import avatarUrl from "./assets/ui/player-avatar.webp";
import "./player-panel.css";

const derivedStats = [
  ["生命上限", "max_hp_centi"], ["魂力上限", "max_sp_centi"],
  ["物理攻击", "physical_attack_centi"], ["魂力攻击", "soul_attack_centi"],
  ["物理防御", "physical_defense_centi"], ["魂力防御", "soul_defense_centi"],
  ["战斗回血 / 秒", "hp_regen_combat_centi_per_second"], ["静息回血 / 秒", "hp_regen_rest_centi_per_second"],
  ["回魂 / 秒", "sp_regen_centi_per_second"], ["攻速", "attack_speed_bps"],
  ["移速倍率", "move_speed_bps"], ["控制抗性", "control_resistance_bps"],
  ["暴击率", "crit_bps"], ["暴击伤害", "crit_multiplier_bps"],
];
const elements = [
  ["metal", "金"], ["wood", "木"], ["water", "水"], ["fire", "火"],
  ["earth", "土"], ["light", "光明"], ["dark", "黑暗"], ["ice", "冰"], ["wind", "风"],
];
const number = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 3 });
const percent = new Intl.NumberFormat("zh-CN", { style: "percent", maximumFractionDigits: 2 });
const svgNS = "http://www.w3.org/2000/svg";

function radarPoint(index, radius) {
  const angle = index * Math.PI * 2 / 5 - Math.PI / 2;
  return [180 + Math.cos(angle) * radius, 164 + Math.sin(angle) * radius];
}

function radarPolygon(values) {
  return values.map((radius, index) => radarPoint(index, radius).join(",")).join(" ");
}

export function createPlayerPanel(game, resetInput, applyAppearance, getCurrentAppearance) {
  const panel = document.createElement("section");
  panel.id = "player-panel";
  panel.hidden = true;
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-modal", "true");
  panel.setAttribute("aria-labelledby", "player-panel-title");
  panel.innerHTML = `
    <div class="player-window">
      <span class="player-flourish player-flourish-top" aria-hidden="true"></span>
      <span class="player-flourish player-flourish-bottom" aria-hidden="true"></span>
      <header class="player-header">
        <h1 id="player-panel-title">角色</h1>
        <div class="player-tabs" role="tablist" aria-label="角色与背包">
          <button id="player-tab-attributes" type="button" role="tab" aria-selected="true" aria-controls="player-attributes" data-page="attributes">属性</button>
          <button id="player-tab-inventory" type="button" role="tab" aria-selected="false" aria-controls="player-inventory" data-page="inventory" tabindex="-1">背包</button>
        </div>
        <div class="player-window-actions">
          <button id="player-refresh" class="player-icon-button" type="button" aria-label="刷新角色档案" title="刷新角色档案">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19.5 9A8 8 0 1 0 20 14M19.5 4v5h-5"/></svg>
          </button>
          <button id="player-close" class="player-icon-button" type="button" aria-label="关闭角色窗口" title="关闭">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>
          </button>
        </div>
      </header>
      <div class="player-layout">
        <aside class="player-identity" aria-label="角色身份">
          <button id="player-edit-appearance" class="player-portrait" type="button" aria-label="编辑角色外观，捏脸" aria-controls="player-appearance" disabled>
            <img src="${avatarUrl}" alt="默认魂师头像" width="192" height="192" draggable="false" />
            <span class="player-portrait-edit"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m4 12 8-8 3 3-8 8-4 1 1-4Zm6-6 3 3"/></svg>捏脸</span>
          </button>
          <h2 id="player-name">读取角色中</h2>
          <span class="player-level" id="player-level">—</span>
          <button id="player-copy-id" type="button" class="player-id" aria-label="复制角色 ID" disabled>
            <span>ID <span id="player-id">—</span></span>
            <svg viewBox="0 0 20 20" aria-hidden="true"><rect x="7" y="7" width="9" height="10" rx="1.5"/><path d="M12 4H5a1 1 0 0 0-1 1v7"/></svg>
          </button>
          <dl class="player-identity-details">
            <div><dt>当前经验</dt><dd id="player-xp">—</dd></div>
          </dl>
          <a class="player-account-link" href="/account.html?manage=1">账号管理 <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10h11m-4-4 4 4-4 4"/></svg></a>
        </aside>
        <div class="player-pages">
          <section id="player-attributes" class="player-scroll" role="tabpanel" aria-labelledby="player-tab-attributes" tabindex="0">
            <div class="player-overview">
              <section class="player-primary" aria-labelledby="player-primary-title">
                <div class="player-chart-heading">
                  <h2 id="player-primary-title">五维属性</h2>
                  <span class="player-chart-note" id="player-chart-note"></span>
                </div>
                <div class="player-radar-wrap">
                  <svg id="player-radar" viewBox="0 0 360 326" role="img" aria-labelledby="player-radar-title player-radar-description">
                    <title id="player-radar-title">五维属性图</title>
                    <desc id="player-radar-description">正在读取角色属性</desc>
                    <defs><linearGradient id="player-radar-fill" x2="1" y2="1"><stop stop-color="#7cb6cc" stop-opacity=".55"/><stop offset="1" stop-color="#a1ccbd" stop-opacity=".22"/></linearGradient></defs>
                    <g class="player-radar-grid"></g>
                    <g class="player-radar-shape" hidden>
                      <polygon class="player-radar-area" fill="url(#player-radar-fill)"/>
                      ${primaryNames.map(() => '<circle r="3.2"/>').join("")}
                    </g>
                    <g class="player-radar-labels"></g>
                    <text id="player-radar-empty" x="180" y="171" text-anchor="middle" hidden>待觉醒</text>
                  </svg>
                </div>
              </section>
              <section class="player-derived" aria-labelledby="player-derived-title">
                <h2 id="player-derived-title">战斗属性</h2>
                <dl class="player-stat-list">
                  ${derivedStats.map(([label, key]) => `<div><dt>${label}</dt><dd data-stat="${key}">—</dd></div>`).join("")}
                </dl>
              </section>
            </div>
            <section class="character-growth" aria-label="角色成长" hidden></section>
            <section class="player-elements" aria-labelledby="player-elements-title">
              <h2 id="player-elements-title">元素亲和</h2>
              <div class="player-element-table-wrap">
                <table class="player-element-table">
                  <thead><tr><td></td>${elements.map(([key, label]) => `<th scope="col"><span class="player-element-emblem" data-element="${key}" aria-hidden="true"></span>${label}</th>`).join("")}</tr></thead>
                  <tbody>
                    <tr><th scope="row">增伤</th>${elements.map(([key]) => `<td data-element-damage="${key}">—</td>`).join("")}</tr>
                    <tr><th scope="row">抗性</th>${elements.map(([key]) => `<td data-element-resistance="${key}">—</td>`).join("")}</tr>
                  </tbody>
                </table>
              </div>
            </section>
          </section>
          <section id="player-inventory" class="player-scroll" role="tabpanel" aria-labelledby="player-tab-inventory" tabindex="0" hidden>
            <div class="player-bag-empty">
              <div class="player-bag-art" aria-hidden="true">
                <svg viewBox="0 0 120 120"><path d="M35 40h50l8 50a9 9 0 0 1-9 10H36a9 9 0 0 1-9-10l8-50ZM45 40V29a15 15 0 0 1 30 0v11M32 56c16 12 40 12 56 0M60 57v18m-5-9 5 6 5-6"/><circle cx="60" cy="88" r="2"/></svg>
              </div>
              <h2>背包尚未开放</h2>
              <button type="button" id="player-back-to-attributes">查看角色属性 <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10h11m-4-4 4 4-4 4"/></svg></button>
            </div>
          </section>
        </div>
      </div>
      <div id="player-appearance" hidden></div>
      <footer class="player-footer">
        <span id="player-profile-status" role="status" aria-live="polite"></span>
        <span class="player-close-hint" aria-hidden="true">Esc 关闭</span>
      </footer>
    </div>`;
  game.append(panel);
  const find = (selector) => panel.querySelector(selector);
  const refreshButton = find("#player-refresh");
  const editButton = find("#player-edit-appearance");
  const editHost = find("#player-appearance");
  const closeButton = find("#player-close");
  const profileStatus = find("#player-profile-status");
  const tabs = [...panel.querySelectorAll("[role=tab]")];
  const radar = find("#player-radar");
  const radarGrid = find(".player-radar-grid");
  const radarLabels = find(".player-radar-labels");
  const radarValues = [];
  const radarVertices = [...panel.querySelectorAll(".player-radar-shape circle")];
  let character;
  let editor;
  let editSession;
  let request;
  let statusRevision = 0;
  let suspended = [];
  let previousFocus;

  function updateRadarShape(points) {
    const peak = Math.max(10, ...points);
    const step = 10 ** Math.floor(Math.log10(peak));
    const limit = Math.ceil(peak / step) * step;
    const radii = points.map((value) => value / limit * 104);
    find(".player-radar-area").setAttribute("points", radarPolygon(radii));
    radarVertices.forEach((dot, index) => {
      const [x, y] = radarPoint(index, radii[index]);
      dot.setAttribute("cx", x);
      dot.setAttribute("cy", y);
    });
    find("#player-chart-note").textContent = `外圈 ${number.format(limit)}`;
  }

  for (const radius of [26, 52, 78, 104]) {
    const ring = document.createElementNS(svgNS, "polygon");
    ring.setAttribute("points", radarPolygon(Array(5).fill(radius)));
    radarGrid.append(ring);
  }
  for (const [index, name] of primaryNames.entries()) {
    const axis = document.createElementNS(svgNS, "line");
    const [x, y] = radarPoint(index, 104);
    axis.setAttribute("x1", "180");
    axis.setAttribute("y1", "164");
    axis.setAttribute("x2", String(x));
    axis.setAttribute("y2", String(y));
    radarGrid.append(axis);
    const [labelX, labelY] = radarPoint(index, 142);
    const label = document.createElementNS(svgNS, "text");
    label.setAttribute("x", String(labelX));
    label.setAttribute("y", String(labelY));
    label.setAttribute("text-anchor", "middle");
    label.textContent = name;
    const value = document.createElementNS(svgNS, "text");
    value.setAttribute("x", String(labelX));
    value.setAttribute("y", String(labelY + 20));
    value.setAttribute("text-anchor", "middle");
    value.classList.add("player-radar-value");
    value.textContent = "—";
    radarValues.push(value);
    radarLabels.append(label, value);
  }

  for (const scroll of panel.querySelectorAll(".player-identity, .player-scroll")) bindRotatedScroll(game, scroll);

  function selectPage(page, focus = false) {
    const activePage = page === "inventory" ? "inventory" : "attributes";
    for (const tab of tabs) {
      const selected = tab.dataset.page === activePage;
      tab.setAttribute("aria-selected", String(selected));
      tab.tabIndex = selected ? 0 : -1;
      find(`#${tab.getAttribute("aria-controls")}`).hidden = !selected;
      if (selected && focus) tab.focus({ preventScroll: true });
    }
  }

  function renderProfile(profile, placeholderName = "角色档案") {
    character = profile;
    showGrowth(find(".character-growth"), profile, renderProfile);
    find("#player-name").textContent = profile?.name ?? placeholderName;
    find("#player-id").textContent = profile ? String(profile.id) : "—";
    find("#player-copy-id").disabled = !profile;
    const awaitingAwakening = profile?.level === null;
    find("#player-level").textContent = profile?.level != null ? `${profile.title ?? "魂力"} ${profile.level} 级` : awaitingAwakening ? "待觉醒" : "";
    find("#player-xp").textContent = Number.isFinite(profile?.xp_into_level) ? number.format(profile.xp_into_level) : "—";
    const stats = profile?.stats;
    for (const [, key] of derivedStats) {
      const value = stats?.[key];
      find(`[data-stat="${key}"]`).textContent = Number.isFinite(value)
        ? key.endsWith("_bps") ? percent.format(value / 10000) : number.format(value / 100) : "—";
    }
    const values = stats?.primary_eighths;
    const hasPrimary = Array.isArray(values) && values.length === 5 && values.every(Number.isFinite);
    find(".player-radar-shape").toggleAttribute("hidden", !hasPrimary);
    find("#player-radar-empty").toggleAttribute("hidden", !awaitingAwakening);
    if (hasPrimary) {
      const points = values.map((value) => Math.max(0, value / 8));
      updateRadarShape(points);
      radarValues.forEach((label, index) => { label.textContent = number.format(points[index]); });
      find("#player-radar-description").textContent = primaryNames.map((name, index) => `${name} ${number.format(points[index])}`).join("，");
    } else {
      for (const label of radarValues) label.textContent = "—";
      find("#player-radar-description").textContent = awaitingAwakening ? "尚未觉醒，五维属性将在觉醒后显现" : "暂无角色属性数据";
      find("#player-chart-note").textContent = awaitingAwakening ? "觉醒后显现五维属性" : "";
    }
    radar.classList.toggle("is-awakened", hasPrimary);
    for (const [key] of elements) {
      const element = profile?.elements?.find((entry) => entry.element === key);
      for (const [type, field] of [["damage", "damage_bps"], ["resistance", "resistance_bps"]]) {
        const value = element?.[field];
        find(`[data-element-${type}="${key}"]`).textContent = Number.isFinite(value) ? percent.format(value / 10000) : "—";
      }
    }
  }

  async function refreshProfile() {
    request?.abort();
    const current = request = new AbortController();
    statusRevision++;
    if (!character) renderProfile(null, "读取角色中");
    panel.setAttribute("aria-busy", "true");
    refreshButton.disabled = true;
    editButton.disabled = true;
    find("#player-copy-id").disabled = true;
    profileStatus.dataset.state = "loading";
    profileStatus.textContent = "正在读取角色档案…";
    try {
      const result = await accountRequest("auth/me", undefined, current.signal);
      if (request !== current) return;
      if (!result.character) {
        renderProfile(null, "尚未创建角色");
        profileStatus.dataset.state = "empty";
        profileStatus.textContent = "创建角色后即可查看属性。";
        return;
      }
      renderProfile(result.character);
      profileStatus.dataset.state = "ready";
      profileStatus.textContent = "角色档案已更新";
    } catch (error) {
      if (request !== current || current.signal.aborted) return;
      profileStatus.dataset.state = "error";
      if (error.status === 401) {
        renderProfile(null);
        profileStatus.textContent = "登录已过期，请在账号管理中重新登录。";
      } else if (character) {
        profileStatus.textContent = "档案更新失败，当前显示上次数据。点击刷新重试。";
      } else {
        renderProfile(null);
        profileStatus.textContent = "档案读取失败，点击刷新重试。";
      }
    } finally {
      if (request === current) {
        request = undefined;
        panel.removeAttribute("aria-busy");
        refreshButton.disabled = false;
        editButton.disabled = !character;
        find("#player-copy-id").disabled = !character;
      }
    }
  }

  function showAppearance(open) {
    editHost.hidden = !open;
    find(".player-layout").hidden = open;
    find(".player-tabs").hidden = open;
    find(".player-footer").hidden = open;
    refreshButton.hidden = open;
    find("#player-panel-title").textContent = open ? "捏脸" : "角色";
  }

  function leaveAppearance(restoreFocus = true) {
    if (!editSession) return;
    editSession = undefined;
    editor?.close();
    showAppearance(false);
    closeButton.disabled = false;
    editButton.disabled = !character;
    refreshButton.disabled = false;
    if (restoreFocus) (character ? editButton : refreshButton).focus({ preventScroll: true });
  }

  async function openAppearance() {
    if (!character || request || editSession) return;
    const currentLook = getCurrentAppearance(character.id);
    if (!currentLook) {
      profileStatus.textContent = "当前登录角色已变更，请重新进入游戏。";
      return;
    }
    const session = editSession = { characterId: character.id, saving: false };
    statusRevision++;
    editButton.disabled = true;
    refreshButton.disabled = true;
    try {
      const { createAppearanceEditor } = await import("./character-creator.js");
      if (editSession !== session) return;
      editor ??= createAppearanceEditor(editHost, { onSave: saveAppearance, onCancel: () => leaveAppearance() });
      showAppearance(true);
      editor.open({ ...currentLook, ...character.appearance });
    } catch {
      if (editSession !== session) return;
      leaveAppearance();
      profileStatus.dataset.state = "error";
      profileStatus.textContent = "捏脸界面加载失败，请重试。";
    }
  }

  async function saveAppearance(draft) {
    const session = editSession;
    if (!session || session.saving) return;
    session.saving = true;
    editor.setError("");
    editor.setSaving(true);
    closeButton.disabled = true;
    try {
      await accountRequest("characters/appearance", { character_id: session.characterId, appearance: draft },
        AbortSignal.timeout(15000));
    } catch (error) {
      if (editSession !== session) return;
      session.saving = false;
      editor.setSaving(false);
      closeButton.disabled = false;
      if (error.status === 401 || error.status === 404) {
        renderProfile(null);
        leaveAppearance();
        profileStatus.dataset.state = "error";
        profileStatus.textContent = error.status === 401 ? "登录已过期，请重新登录。" : "角色档案已变更，请刷新。";
      } else {
        editor.setError("外观未能确认保存，请重试。");
      }
      return;
    }
    if (editSession !== session) return;
    character.appearance = draft;
    applyAppearance(draft, session.characterId);
    leaveAppearance();
    profileStatus.dataset.state = "ready";
    profileStatus.textContent = "角色外观已保存";
  }

  function close() {
    if (panel.hidden) return;
    leaveAppearance(false);
    request?.abort();
    request = undefined;
    character = undefined;
    statusRevision++;
    panel.hidden = true;
    panel.removeAttribute("aria-busy");
    refreshButton.disabled = false;
    for (const child of suspended) child.inert = false;
    suspended = [];
    resetInput();
    const target = previousFocus?.isConnected && !previousFocus.closest("[inert]")
      ? previousFocus : game.querySelector("#game-menu-toggle");
    target?.focus({ preventScroll: true });
  }

  tabs.forEach((tab) => tab.addEventListener("click", () => selectPage(tab.dataset.page)));
  find(".player-tabs").addEventListener("keydown", (event) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const index = tabs.findIndex((tab) => tab.getAttribute("aria-selected") === "true");
    const next = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1
      : (index + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
    selectPage(tabs[next].dataset.page, true);
  });
  find("#player-back-to-attributes").addEventListener("click", () => selectPage("attributes", true));
  editButton.addEventListener("click", openAppearance);
  closeButton.addEventListener("click", close);
  refreshButton.addEventListener("click", refreshProfile);
  panel.addEventListener("pointerdown", (event) => { if (event.target === panel && !editSession?.saving) close(); });
  find("#player-copy-id").addEventListener("click", async () => {
    if (!character || request) return;
    const revision = ++statusRevision;
    let message;
    try {
      await navigator.clipboard.writeText(String(character.id));
      message = "角色 ID 已复制";
    } catch {
      message = "复制失败，可在账号管理中查看角色 ID。";
    }
    if (revision === statusRevision) profileStatus.textContent = message;
  });
  document.addEventListener("keydown", (event) => {
    if (panel.hidden) return;
    if (event.key === "Escape") {
      event.preventDefault();
      if (editSession) {
        if (!editSession.saving) leaveAppearance();
      } else close();
    } else if (event.key === "Tab") {
      const focusable = [...panel.querySelectorAll("button, a[href], input:checked, input[type=range], [tabindex='0']")]
        .filter((node) => !node.matches(":disabled") && !node.closest("[hidden], [inert]") && node.tabIndex >= 0);
      const first = focusable[0], last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first || !event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      }
    }
  });

  return {
    show(page = "attributes") {
      if (game.inert || game.querySelector("#game-settings:not([hidden]), #game-atlas:not([hidden])")) return;
      if (!panel.hidden) { if (!editSession) selectPage(page, true); return; }
      previousFocus = document.activeElement;
      panel.hidden = false;
      suspended = [...game.children].filter((child) => child !== panel && !child.inert);
      for (const child of suspended) child.inert = true;
      resetInput();
      selectPage(page, true);
      void refreshProfile();
    },
    close,
    get open() { return !panel.hidden; },
  };
}
