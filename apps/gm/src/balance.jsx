import {useEffect, useState} from "react";
import {Button, Chip, Input} from "@heroui/react";
import {ArrowUpRight, Check, CircleHelp, Plus, RotateCcw, SlidersHorizontal, Sparkles, Trash2} from "lucide-react";
import {changeSummary, forms, groups, parsePercent, percent, validateDraft} from "./data";
import {button, DataTable, EditPanel, Empty, field, Filter, PageHeading, Reason, SearchBox, State} from "./ui";

export function Distribution({labels, weights, original, onChange}) {
  const scale = 10000;
  return <div className="distribution">
    {labels.map((label, i) => {
      const value = weights[i];
      const delta = value == null ? 0 : value - (original?.[i] ?? value);
      return <div className="distribution-row" key={label}>
        <span>{label}</span>
        <div className="bar-track" aria-hidden="true">
          <span style={{width: (Math.min(value || 0, scale) / scale * 100) + "%"}} />
          {original && !!delta && <i style={{left: (original[i] / scale * 100) + "%"}} />}
        </div>
        {onChange ? <div className="prob-value">{onChange(i, label)}{delta !== 0 && <small className={delta > 0 ? "positive" : "negative"}>
          {delta > 0 ? "+" : ""}{delta / 100} 个百分点
        </small>}</div> : <strong className="numeric">{percent(value)}</strong>}
      </div>;
    })}
  </div>;
}

function PercentField({value, update, label}) {
  const [text, setText] = useState(value == null ? "" : String(value / 100));
  useEffect(() => {
    setText((current) => parsePercent(current) === value ? current : value == null ? "" : String(value / 100));
  }, [value]);
  const parsed = parsePercent(text);
  const bad = parsed == null || parsed > 10000;
  return <Input {...field} size="sm" aria-label={label} inputMode="decimal" maxLength={6}
    className="percent-input" value={text} isInvalid={bad} endContent={<span className="muted">%</span>}
    onValueChange={(value) => {setText(value); update(parsePercent(value));}} />;
}

export function ProbabilityPage({draft, published, setDraft, navigate}) {
  const [group, setGroup] = useState("forms");
  const target = groups[group];
  const weights = draft.probabilities[group];
  const total = weights.reduce((sum, value) => sum + (value || 0), 0);
  const validTotal = total === 10000 && weights.every((value) => value != null);
  function update(key, value) {
    setDraft((draft) => ({...draft, probabilities: {...draft.probabilities, [key]: value}}));
  }
  return <>
    <PageHeading title="觉醒概率">查看正式分布，调整权重并在同一张图上对照当前版本。</PageHeading>
    <div className="balance-grid">
      <section className="panel">
        <div className="section-heading"><div><h2>抽取分布</h2><p>每张分布表的概率须合计 100%。</p></div>
          <Chip size="sm" color={validTotal ? "success" : "danger"} variant="flat">合计 {percent(total)}</Chip>
        </div>
        <nav className="subnav" aria-label="概率分组">
          {Object.entries(groups).map(([key, item]) => <button key={key} type="button"
            aria-pressed={key === group} onClick={() => setGroup(key)}>{item.name}</button>)}
        </nav>
        <div className="prob-area" key={group}>
          <Distribution labels={target.items} weights={weights} original={published.probabilities[group]}
            onChange={(i, label) => <PercentField value={weights[i]} label={label + "概率"}
              update={(value) => update(group, weights.map((weight, j) => i === j ? value : weight))} />} />
          <div className="legend"><span><i /> 草稿</span><span><b /> 当前版本位置</span></div>
        </div>
      </section>
      <div className="vertical">
        <section className="panel">
          <div className="section-heading"><div><h2>独立事件</h2><p>分别判定，独立于上方分布的合计值。</p></div><Sparkles size={19} /></div>
          <div className="event-fields">
            <div><div><strong>双生武魂</strong><small>每次角色觉醒判定一次</small></div>
              <PercentField value={draft.probabilities.twin} label="双生武魂概率" update={(v) => update("twin", v)} /></div>
            <div><div><strong>神级先天突破</strong><small>仅神级武魂可判定，成功后初始 11–20 级</small></div>
              <PercentField value={draft.probabilities.divine_breakthrough} label="神级先天突破概率" update={(v) => update("divine_breakthrough", v)} /></div>
          </div>
        </section>
        <section className="panel">
          <div className="section-heading"><div><h2>频次预估</h2><p>按每 10,000 次相应判定计算期望。</p></div></div>
          <div className="estimate">
            <div><span>双生武魂 / 角色觉醒</span><strong>{draft.probabilities.twin ?? "—"} 次</strong></div>
            <div><span>先天突破 / 神级武魂</span><strong>{draft.probabilities.divine_breakthrough ?? "—"} 次</strong></div>
          </div>
        </section>
        <Button {...button} variant="bordered" onPress={() => navigate("souls")}
          endContent={<ArrowUpRight size={15} />}>查看各形态的武魂池</Button>
      </div>
    </div>
  </>;
}

function SoulEditor({soul, all, close, save}) {
  const [id, setId] = useState(soul?.id ?? "");
  const [name, setName] = useState(soul?.name ?? "");
  const [form, setForm] = useState(soul?.form ?? "beast");
  const [role, setRole] = useState(soul?.role ?? "");
  const [weight, setWeight] = useState(String(soul?.weight ?? 1));
  const [affinity, setAffinity] = useState(String((soul?.affinity_bps ?? 10000) / 100));
  const [multiplier, setMultiplier] = useState(soul?.experience_multiplier_bps == null ? "" : String(soul.experience_multiplier_bps / 100));
  const newAffinity = parsePercent(affinity);
  const newMultiplier = parsePercent(multiplier);
  const duplicate = !soul && all.some((value) => value.id === id);
  const valid = /^[a-z0-9_-]{1,64}$/.test(id) && !duplicate && name.trim() && role.trim() &&
    /^\d+$/.test(weight) && +weight <= 10000 && newAffinity >= 9500 && newAffinity <= 10500 &&
    (!multiplier || (newMultiplier >= 9200 && newMultiplier <= 10800));
  const otherWeight = all.filter((value) => value.id !== soul?.id && value.form === form)
    .reduce((total, value) => total + value.weight, 0);
  const share = +weight > 0 ? +weight / (otherWeight + +weight) : 0;
  return <EditPanel title={soul ? "编辑武魂" : "新建武魂"} onClose={close} disabled={!valid}
    submitLabel="加入草稿" onSubmit={() => save({
      id, name: name.trim(), form, role: role.trim(), weight: Number(weight),
      affinity_bps: newAffinity, experience_multiplier_bps: multiplier ? newMultiplier : null,
    })}>
    <Input {...field} label="唯一编号" isRequired isReadOnly={!!soul} isInvalid={duplicate}
      errorMessage={duplicate && "该编号已存在"} value={id} maxLength={64} onValueChange={setId}
      description="使用小写英文字母、数字、下划线或连字符。" />
    <Input {...field} label="武魂名称" isRequired value={name} maxLength={32} onValueChange={setName} />
    <div className="form-grid">
      <label className="select-field">形态<Filter label="形态" options={forms} value={form} onChange={setForm} /></label>
      <Input {...field} label="定位" placeholder="例如 控制系" isRequired value={role} maxLength={20} onValueChange={setRole} />
    </div>
    <Input {...field} label="抽取权重" type="number" min="0" max="10000" step="1"
      isRequired value={weight} onValueChange={setWeight}
      description={"当前形态内占比 " + percent(Math.round(share * 10000)) + "，填 0 可暂停抽取。"} />
    <div className="form-grid">
      <Input {...field} label="亲和系数 (%)" inputMode="decimal" isRequired value={affinity}
        onValueChange={setAffinity} description="95%–105%" />
      <Input {...field} label="经验需求倍率 (%)" inputMode="decimal" value={multiplier}
        onValueChange={setMultiplier} description="92%–108%，留空沿用武魂品质规则。" />
    </div>
    {soul && <dl className="facts"><div><dt>修改前亲和</dt><dd>{percent(soul.affinity_bps)}</dd></div>
      <div><dt>修改前经验需求</dt><dd>{soul.experience_multiplier_bps == null ? "按品质" : percent(soul.experience_multiplier_bps)}</dd></div></dl>}
  </EditPanel>;
}

export function SoulsPage({draft, setDraft}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [editor, setEditor] = useState(null);
  const rows = draft.souls.filter((soul) => (!filter || soul.form === filter) &&
    (soul.name + soul.id + soul.role).toLowerCase().includes(query.trim().toLowerCase()));
  const sums = Object.fromEntries(Object.keys(forms).map((form) => [form,
    draft.souls.filter((soul) => soul.form === form).reduce((total, soul) => total + soul.weight, 0)]));
  const create = () => setEditor({action: "create"});
  function save(soul) {
    setDraft((draft) => ({...draft, souls: editor.action === "create" ? [...draft.souls, soul] :
      draft.souls.map((value) => value.id === soul.id ? soul : value)}));
  }
  return <>
    <PageHeading title="武魂目录" action={<Button {...button} color="primary" startContent={<Plus size={17} />}
      onPress={create} isDisabled={draft.souls.length >= 500}>新建武魂</Button>}>
      管理觉醒池、候选权重和新觉醒角色的武魂数值。
    </PageHeading>
    <section className="panel">
      <div className="toolbar">
        <SearchBox label="搜索名称、编号或定位" value={query} onChange={setQuery} />
        <Filter label="武魂形态" value={filter} onChange={setFilter} options={{"": "全部形态", ...forms}} />
      </div>
      {rows.length ? <DataTable label="武魂目录" columns={["武魂 / 编号", "形态 · 定位", "池内占比", "亲和系数", "经验需求倍率", ""]}>
        {rows.map((soul) => <tr key={soul.id}>
          <td><strong>{soul.name}</strong><small>{soul.id}</small></td>
          <td>{forms[soul.form]} · {soul.role}</td>
          <td className="numeric">{soul.weight ? percent(Math.round(soul.weight * 10000 / sums[soul.form])) : "已停抽"}<small>权重 {soul.weight}</small></td>
          <td className="numeric">{percent(soul.affinity_bps)}</td>
          <td className="numeric">{soul.experience_multiplier_bps == null ? "按品质" : percent(soul.experience_multiplier_bps)}</td>
          <td><div className="row-actions">
            <Button {...button} variant="light" onPress={() => setEditor({action: "edit", soul})}>编辑</Button>
            <Button {...button} variant="light" color="danger" isIconOnly aria-label={"移除" + soul.name}
              onPress={() => setEditor({action: "delete", soul})}><Trash2 size={15} /></Button>
          </div></td>
        </tr>)}
      </DataTable> : <Empty>换一个名称或形态试试。</Empty>}
      <div className="pagination">显示 {rows.length} 条，共 {draft.souls.length} 条</div>
    </section>
    {editor && (editor.action === "delete" ? <EditPanel title="移除武魂定义" danger
      submitLabel="从草稿移除" onClose={() => setEditor(null)} onSubmit={() => setDraft((draft) =>
        ({...draft, souls: draft.souls.filter((soul) => soul.id !== editor.soul.id)}))}>
      <div className="callout"><strong>{editor.soul.name}</strong><p>发布后，新觉醒角色将无法抽到该武魂。</p></div>
    </EditPanel> : <SoulEditor soul={editor.soul} all={draft.souls} close={() => setEditor(null)} save={save} />)}
  </>;
}

export function BalanceBar({published, draft, reset, open}) {
  const changes = changeSummary(published.config, draft);
  const error = validateDraft(draft);
  return <div className="balance-bar">
    <div><SlidersHorizontal size={17} /><span>当前版本 <strong>v{published.revision}</strong></span>
      <span className="hairline" /><span>{changes.total ? changes.total + " 项待发布" : "无待发布变更"}</span></div>
    {changes.total > 0 && <div>
      <Button {...button} variant="light" startContent={<RotateCcw size={14} />} onPress={reset}>撤销草稿</Button>
      <Button {...button} color="primary" startContent={<Check size={15} />} onPress={open}>审阅并发布</Button>
    </div>}
    {error && <p className="balance-error"><CircleHelp size={15} />{error}</p>}
  </div>;
}

function SoulReview({before, after}) {
  const current = new Map(before.map((entry) => [entry.id, entry]));
  const proposed = new Map(after.map((entry) => [entry.id, entry]));
  const labels = {
    name: ["名称"], form: ["形态", (value) => forms[value]], role: ["定位"], weight: ["抽取权重"],
    affinity_bps: ["亲和", percent],
    experience_multiplier_bps: ["经验需求倍率", (value) => value == null ? "按品质" : percent(value)],
  };
  return [...new Set([...current.keys(), ...proposed.keys()])].map((id) => {
    const original = current.get(id);
    const next = proposed.get(id);
    const changes = original && next ? Object.entries(labels)
      .filter(([key]) => original[key] !== next[key]) : [];
    if (original && next && !changes.length) return null;
    return <div key={id} className="inset">
      <div className="split"><strong>{next?.name || original.name}</strong>
        <small>{original && next ? "编辑" : original ? "移除" : "新增"}</small>
      </div>
      {changes.map(([key, [label, format = String]]) => <p key={key}>
        {label}　{format(original[key])} → {format(next[key])}
      </p>)}
      {!changes.length && <p>{id}</p>}
    </div>;
  });
}

export function BalancePublish({api, published, draft, close, saved}) {
  const [reason, setReason] = useState("");
  const changes = changeSummary(published.config, draft);
  const error = validateDraft(draft);
  return <EditPanel onClose={close} title="审阅觉醒配置" submitLabel="确认发布"
    disabled={!!error || !reason.trim()} onSubmit={async () => {
      const next = await api("/awakening", {method: "PUT", data: {config: draft, revision: published.revision, reason}});
      saved(next);
    }}>
    <div className="callout">
      <strong>v{published.revision} → v{published.revision + 1}</strong>
      <p>新版本用于之后的觉醒。已觉醒角色继续使用保存的结果。</p>
    </div>
    <dl className="facts">
      {[["新增武魂", changes.created], ["编辑武魂", changes.updated], ["移除武魂", changes.deleted],
        ["变动的概率分组", changes.probabilities]].map(([label, n]) =>
          <div key={label}><dt>{label}</dt><dd>{n}</dd></div>)}
    </dl>
    {changes.created + changes.updated + changes.deleted > 0 && <div className="detail-section">
      <h3>武魂调整</h3><SoulReview before={published.config.souls} after={draft.souls} />
    </div>}
    {Object.keys(groups).map((key) => {
      const old = published.config.probabilities[key];
      const next = draft.probabilities[key];
      const changes = groups[key].items.map((label, i) => [label, old[i], next[i]])
        .filter(([, before, after]) => before !== after);
      return !!changes.length && <div className="detail-section" key={key}><h3>{groups[key].name}</h3>
        <div className="estimate">{changes.map(([label, before, after]) => <div key={label}>
          <span>{label}</span><strong>{percent(before)} → {after == null ? "未填写" : percent(after)}</strong>
        </div>)}</div>
      </div>;
    })}
    {["twin", "divine_breakthrough"].map((key, index) => {
      const before = published.config.probabilities[key];
      const after = draft.probabilities[key];
      return before !== after && <div className="split" key={key}>
        <span>{index === 0 ? "双生武魂" : "神级先天突破"}</span>
        <strong>{percent(before)} → {after == null ? "未填写" : percent(after)}</strong>
      </div>;
    })}
    {error && <p className="error-line" role="alert">{error}</p>}
    <Reason value={reason} onChange={setReason} />
  </EditPanel>;
}

export function Balance({resource, ...props}) {
  return <State resource={resource}>{() => props.draft ? <BalanceContent {...props} /> : null}</State>;
}

function BalanceContent({api, view, draft, published, setDraft, navigate, reset, saved}) {
  const [modal, setModal] = useState(null);
  return <>
    <BalanceBar published={published} draft={draft} reset={() => setModal("reset")} open={() => setModal("publish")} />
    {view === "souls" ? <SoulsPage draft={draft} setDraft={setDraft} /> :
      <ProbabilityPage draft={draft} published={published.config} setDraft={setDraft} navigate={navigate} />}
    {modal === "publish" && <BalancePublish api={api} published={published} draft={draft} saved={saved} close={() => setModal(null)} />}
    {modal === "reset" && <EditPanel title="撤销觉醒草稿" danger submitLabel="确认撤销"
      onClose={() => setModal(null)} onSubmit={reset}><p>恢复至当前已发布版本，清除草稿中的武魂和概率调整。</p></EditPanel>}
  </>;
}
