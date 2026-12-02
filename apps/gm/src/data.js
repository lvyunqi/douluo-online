import {useEffect, useState} from "react";

export const forms = {beast: "兽武魂", tool: "器武魂", body: "本体武魂"};
export const qualities = ["废武魂", "普通武魂", "优秀武魂", "顶级武魂", "神级武魂"];
export const kinds = {
  skill: {name: "魂技", category: "技能类型", example: "控制"},
  beast: {name: "魂兽", category: "魂兽种类", example: "风属性"},
  item: {name: "道具", category: "道具类型", example: "消耗品"},
  quest: {name: "任务", category: "任务类型", example: "主线"},
  ring: {name: "魂环", category: "来源类别", example: "猎场"},
  bone: {name: "魂骨", category: "魂骨部位", example: "左臂骨"},
};
export const actions = {
  "player.note": "编辑玩家备注",
  "player.experience": "发放经验",
  "awakening.publish": "发布觉醒配置",
  "catalog.create": "新建内容",
  "catalog.update": "编辑内容",
  "catalog.delete": "删除内容",
};
export const groups = {
  forms: {name: "武魂形态", items: Object.values(forms)},
  qualities: {name: "武魂品质", items: qualities},
  innate: {name: "先天魂力", items: Array.from({length: 10}, (_, i) => (i + 1) + " 级")},
  mutations: {name: "武魂变异", items: ["无变异", "良性变异", "不稳定变异"]},
};
export const number = new Intl.NumberFormat("zh-CN");
export const time = new Intl.DateTimeFormat("zh-CN", {
  month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
});
export const percent = (value) => new Intl.NumberFormat("zh-CN", {
  maximumFractionDigits: 2,
}).format(value / 100) + "%";

export function createApi(token, onExpiry) {
  return async (path, {method = "GET", data, signal} = {}) => {
    const headers = {Authorization: "Bearer " + token};
    if (data !== undefined) headers["Content-Type"] = "application/json";
    let response;
    try {
      response = await fetch("/api/gm" + path, {
        method, headers, credentials: "omit", cache: "no-store", signal,
        body: data === undefined ? undefined : JSON.stringify(data),
      });
    } catch (error) {
      if (error.name === "AbortError") throw error;
      throw new Error("无法连接 GM 服务，请检查连接后重试。");
    }
    if (response.status === 401) onExpiry?.();
    const result = await response.json().catch(() => null);
    if (!response.ok || result === null) {
      throw new Error(result?.error || "GM 服务暂不可用，请检查访问地址或稍后重试。");
    }
    return result;
  };
}

export function useResource(api, path, version = 0) {
  const [state, set] = useState({path: null, loading: true});
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    set({path, loading: true});
    api(path, {signal: controller.signal}).then(
      (data) => !controller.signal.aborted && set({path, data}),
      (error) => !controller.signal.aborted && set({path, error: error.message}),
    );
    return () => controller.abort();
  }, [api, path, retry, version]);
  return {...(state.path === path ? state : {loading: true}), retry: () => setRetry((n) => n + 1)};
}

export function useList(api, path, version) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [page, setPage] = useState(0);
  const resource = useResource(api, path + "?" + new URLSearchParams({
    q: query.trim(), filter, offset: String(page * 20),
  }), version);
  useEffect(() => {
    if (resource.data && page > 0 && !resource.data.rows.length) setPage(page - 1);
  }, [resource.data, page]);
  return {
    ...resource, query, filter, page, setPage,
    changeQuery(value) {setQuery(value); setPage(0);},
    changeFilter(value) {setFilter(value); setPage(0);},
  };
}

export function changeSummary(old, draft) {
  if (!old || !draft) return {created: 0, updated: 0, deleted: 0, probabilities: 0, total: 0};
  const before = new Map(old.souls.map((soul) => [soul.id, soul]));
  let created = 0;
  let updated = 0;
  for (const soul of draft.souls) {
    if (!before.has(soul.id)) created++;
    else if (Object.keys(soul).some((key) => before.get(soul.id)[key] !== soul[key])) updated++;
    before.delete(soul.id);
  }
  const probabilities = Object.keys(groups).filter((key) =>
    draft.probabilities[key].some((value, i) => value !== old.probabilities[key][i]),
  ).length + ["twin", "divine_breakthrough"].filter((key) => draft.probabilities[key] !== old.probabilities[key]).length;
  const deleted = before.size;
  return {created, updated, deleted, probabilities, total: created + updated + deleted + probabilities};
}

export function validateDraft(draft) {
  if (!draft) return "";
  const p = draft.probabilities;
  const inRange = (value) => Number.isInteger(value) && value >= 0 && value <= 10000;
  for (const key of Object.keys(groups)) {
    if (!p[key].every(inRange) || p[key].reduce((a, b) => a + b, 0) !== 10000) {
      return groups[key].name + "的权重必须合计 100%。";
    }
  }
  if (![p.twin, p.divine_breakthrough].every(inRange)) return "独立事件概率必须在 0–100% 之间。";
  for (const [index, [key, name]] of Object.entries(Object.entries(forms))) {
    if (p.forms[index] > 0 && !draft.souls.some((soul) => soul.form === key && soul.weight > 0)) {
      return name + "池至少需要一个权重大于零的武魂。";
    }
  }
  return "";
}

export function parsePercent(value) {
  return /^\d{1,3}(?:\.\d{0,2})?$/.test(value) ? Math.round(Number(value) * 100) : null;
}
