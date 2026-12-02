import {useState} from "react";
import {Button, Chip, Input, Textarea} from "@heroui/react";
import {ArrowRight, Fingerprint, NotebookPen, Plus, Zap} from "lucide-react";
import {actions, forms, kinds, number, percent, time, useList, useResource} from "./data";
import {button, DataTable, EditPanel, Empty, field, Filter, PageHeading, Pager, Reason, SearchBox, SidePanel, State, Status} from "./ui";

const playerFilters = {"": "全部玩家", awake: "已觉醒", pending: "待觉醒", guest: "游客"};

function PlayerName({player}) {
  return <div className="table-name">
    <span className="row-mark"><Fingerprint size={16} /></span>
    <span><strong>{player.name || "游客 " + player.id}</strong><small>#{player.id}</small></span>
  </div>;
}

export function PlayerTable({rows, open}) {
  return <DataTable label="玩家列表" columns={["角色 / ID", "状态", "等级", "主武魂", ""]}>
    {rows.map((player) => <tr key={player.id}>
      <td><PlayerName player={player} /></td>
      <td><Status player={player} /></td>
      <td className="numeric">{player.level ? "Lv. " + player.level : "—"}</td>
      <td>{player.soul || "—"}</td>
      <td><Button {...button} isIconOnly variant="light" aria-label={"查看玩家 " + player.id}
        onPress={() => open(player.id)}><ArrowRight size={16} /></Button></td>
    </tr>)}
  </DataTable>;
}

export function Players({api, version, open}) {
  const list = useList(api, "/players", version);
  return <>
    <PageHeading title="玩家管理">通过角色名或 ID 定位角色，查看成长记录、管理备注或补发经验。</PageHeading>
    <section className="panel">
      <div className="toolbar">
        <SearchBox label="搜索角色名或 ID" value={list.query} onChange={list.changeQuery} />
        <Filter label="角色状态" value={list.filter} options={playerFilters} onChange={list.changeFilter} />
      </div>
      <State resource={list}>{({rows, total}) => <>
        {rows.length ? <PlayerTable rows={rows} open={open} /> : <Empty>换一个关键词或筛选条件试试。</Empty>}
        <Pager list={list} total={total} />
      </>}</State>
    </section>
  </>;
}

const pointLabels = ["力量", "敏捷", "体魄", "精神", "意志"];
const blocked = {
  level_cap: "已达等级上限",
  soul_ring_required: "需吸收魂环后继续成长",
  spiritual_seal_required: "需完成神祇试炼后继续成长",
};

function PlayerActions({api, player, mode, choose, changed}) {
  const [note, setNote] = useState(player.note);
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [requestId] = useState(() => crypto.randomUUID().replaceAll("-", ""));
  const isNote = mode === "note";
  const valid = isNote ? note.trim() !== player.note : /^\d+$/.test(amount) && +amount >= 1 && +amount <= 1000000;
  async function submit() {
    if (isNote) {
      await api("/players/" + player.id + "/note", {
        method: "PUT", data: {revision: player.note_revision, note, reason},
      });
      changed("已保存玩家备注");
    } else {
      const result = await api("/players/" + player.id + "/experience", {
        method: "POST", data: {amount: Number(amount), request_id: requestId, reason},
      });
      changed("已结算经验 · Lv. " + result.level_after +
        (result.block_reason ? " · " + (blocked[result.block_reason] || result.block_reason) : ""));
    }
  }
  return <EditPanel title={isNote ? "编辑玩家备注" : "发放经验"} onClose={() => choose(null)}
    onSubmit={submit} submitLabel={isNote ? "保存备注" : "确认发放"} disabled={!valid || !reason.trim()}>
    <div className="callout"><PlayerName player={player} /></div>
    {isNote ? <Textarea {...field} label="内部备注" description="清空并保存可移除备注。"
      value={note} onValueChange={setNote} maxLength={2000} minRows={5} />
      : <Input {...field} label="基础经验" type="number" isRequired min="1" max="1000000" step="1"
        description="按正式成长规则结算，魂环门槛和等级上限仍然有效。"
        value={amount} onValueChange={setAmount} />}
    <Reason value={reason} onChange={setReason} />
  </EditPanel>;
}

export function PlayerDetail({api, id, version, onClose, changed}) {
  const resource = useResource(api, "/players/" + id, version);
  const [mode, choose] = useState(null);
  if (mode && resource.data) return <PlayerActions key={mode} api={api} player={resource.data}
    choose={choose} mode={mode} changed={changed} />;
  return <SidePanel title="玩家档案" onClose={onClose}>
    <State resource={resource}>{(player) => <>
      <div className="detail-heading"><PlayerName player={player} /><Status player={player} /></div>
      <dl className="facts">
        <div><dt>等级</dt><dd>{player.level ?? "—"}</dd></div>
        <div><dt>当前级经验</dt><dd>{player.xp == null ? "—" : number.format(player.xp)}</dd></div>
        <div><dt>出生城市</dt><dd>{player.city ?? "—"}</dd></div>
        <div><dt>觉醒版本</dt><dd>{player.rules_version == null ? "—" : "v" + player.rules_version}</dd></div>
      </dl>
      {player.points && <div className="detail-section"><h3>已分配属性点</h3><dl className="facts points">
        {player.points.map((value, i) => <div key={i}><dt>{pointLabels[i]}</dt><dd>{value}</dd></div>)}
      </dl></div>}
      <div className="detail-section"><h3>武魂与魂环</h3>
        {!player.souls.length && <p className="muted">暂无觉醒记录。</p>}
        {player.souls.map((soul) => <div key={soul.slot_no} className="inset">
          <div className="split"><strong>{soul.name}</strong>{soul.slot_no === player.active_slot &&
            <Chip size="sm" color="primary" variant="flat">当前武魂</Chip>}</div>
          <p>{forms[soul.form]} · {soul.role} · 先天魂力 {soul.innate_level} 级</p>
          <p>亲和系数 {percent(soul.affinity_bps)} · 经验倍率 {percent(soul.experience_multiplier_bps)}</p>
          <div className="ring-chips">
            {player.rings.filter((ring) => ring.weapon === soul.slot_no).map((ring) =>
              <Chip key={ring.slot} size="sm" variant="bordered" title={ring.beast}>第 {ring.slot} 环 · {number.format(ring.years)} 年</Chip>)}
          </div>
        </div>)}
      </div>
      <div className="detail-section"><div className="split"><h3>内部备注</h3>
        <Button {...button} variant="light" startContent={<NotebookPen size={15} />} onPress={() => choose("note")}>编辑备注</Button>
      </div><p className="note">{player.note || "暂未填写备注。"}</p></div>
      {player.awakened && <Button {...button} className="detail-action" color="primary" variant="flat"
        startContent={<Zap size={16} />} onPress={() => choose("experience")}>发放经验</Button>}
    </>}</State>
  </SidePanel>;
}

function CatalogEditor({api, entry, kind, mode, close, changed}) {
  const info = kinds[kind];
  const [id, setId] = useState(entry?.id || "");
  const [name, setName] = useState(entry?.content.name || "");
  const [category, setCategory] = useState(entry?.content.category || "");
  const [level, setLevel] = useState(String(entry?.content.level ?? 0));
  const [description, setDescription] = useState(entry?.content.description || "");
  const [reason, setReason] = useState("");
  const deletion = mode === "delete";
  const valid = /^[a-z0-9_-]{1,64}$/.test(id) && name.trim() && category.trim() &&
    /^\d+$/.test(level) && +level >= 0 && +level <= 150;
  async function submit() {
    const data = {revision: entry?.revision || 0, reason};
    if (!deletion) data.content = {name: name.trim(), category: category.trim(), level: Number(level), description: description.trim()};
    await api("/catalog/" + kind + "/" + id, {method: deletion ? "DELETE" : "PUT", data});
    changed(deletion ? "已删除内容" : "已保存内容");
  }
  return <EditPanel title={(deletion ? "删除" : entry ? "编辑" : "新建") + info.name}
    onClose={close} danger={deletion} submitLabel={deletion ? "确认删除" : "保存内容"}
    disabled={!reason.trim() || !valid} onSubmit={submit}>
    {deletion ? <div className="callout"><strong>{name}</strong><p className="muted">{id}</p></div> : <>
      <Input {...field} label="唯一编号" placeholder="例如 wind_scar" maxLength={64} value={id}
        onValueChange={setId} isReadOnly={!!entry} isRequired
        description="使用小写英文字母、数字、下划线或连字符。" />
      <Input {...field} label="名称" maxLength={64} value={name} onValueChange={setName} isRequired />
      <div className="form-grid">
        <Input {...field} label={info.category} placeholder={info.example} maxLength={32}
          value={category} onValueChange={setCategory} isRequired />
        <Input {...field} label="推荐等级" type="number" min="0" max="150" step="1"
          value={level} onValueChange={setLevel} isRequired />
      </div>
      <Textarea {...field} label="描述" value={description} onValueChange={setDescription} maxLength={2000} minRows={4} />
    </>}
    <Reason value={reason} onChange={setReason} />
  </EditPanel>;
}

export function Catalog({api, kind, version, changed}) {
  const list = useList(api, "/catalog/" + kind, version);
  const [editor, setEditor] = useState(null);
  const info = kinds[kind];
  const create = () => setEditor({mode: "create"});
  return <>
    <PageHeading title={info.name + "目录"} action={<Button {...button} color="primary"
      onPress={create} startContent={<Plus size={17} />}>新建{info.name}</Button>}>
      编辑待接入玩法的内容定义。
    </PageHeading>
    <section className="panel">
      <div className="toolbar"><SearchBox label="搜索名称或编号" value={list.query} onChange={list.changeQuery} /></div>
      <State resource={list}>{({rows, total}) => <>
        {rows.length ? <DataTable label={info.name + "目录"} columns={["名称 / 编号", info.category, "推荐等级", ""]}>
          {rows.map((entry) => <tr key={entry.id}>
            <td><strong>{entry.content.name}</strong><small>{entry.id}</small></td>
            <td>{entry.content.category}</td><td className="numeric">{entry.content.level || "—"}</td>
            <td><div className="row-actions">
              <Button {...button} variant="light" onPress={() => setEditor({mode: "edit", entry})}>编辑</Button>
              <Button {...button} variant="light" color="danger" onPress={() => setEditor({mode: "delete", entry})}>删除</Button>
            </div></td>
          </tr>)}
        </DataTable> : <Empty title={list.query ? "没有匹配的内容" : "暂无" + info.name + "定义"}>
          {list.query ? "试试其他关键词。" : <Button {...button} color="primary" variant="flat" onPress={create}>添加第一条定义</Button>}
        </Empty>}
        <Pager list={list} total={total} />
      </>}</State>
    </section>
    {editor && <CatalogEditor api={api} kind={kind} {...editor} changed={changed} close={() => setEditor(null)} />}
  </>;
}

export function AuditTable({rows, open, compact = false}) {
  return <DataTable label="操作日志" columns={compact ? ["操作", "时间", ""] : ["操作 / 对象", "操作员", "原因", "时间", ""]}>
    {rows.map((entry) => <tr key={entry.id}>
      <td><strong>{actions[entry.action] || entry.action}</strong><small>{entry.target}</small></td>
      {!compact && <><td>{entry.operator}</td><td className="reason-cell">{entry.reason}</td></>}
      <td className="numeric">{time.format(new Date(entry.created_at))}</td>
      <td><Button {...button} isIconOnly variant="light" aria-label={"查看日志 " + entry.id}
        onPress={() => open(entry.id)}><ArrowRight size={16} /></Button></td>
    </tr>)}
  </DataTable>;
}

export function Audit({api, version, open}) {
  const list = useList(api, "/audit", version);
  return <>
    <PageHeading title="操作日志">查看操作员、修改原因及前后记录。</PageHeading>
    <section className="panel">
      <div className="toolbar"><SearchBox label="搜索操作员、对象或原因" value={list.query} onChange={list.changeQuery} /></div>
      <State resource={list}>{({rows, total}) => <>
        {rows.length ? <AuditTable rows={rows} open={open} /> : <Empty title="暂无操作记录" />}
        <Pager list={list} total={total} />
      </>}</State>
    </section>
  </>;
}

export function AuditDetail({id, api, onClose}) {
  const resource = useResource(api, "/audit/" + id);
  return <SidePanel title="操作详情" onClose={onClose}>
    <State resource={resource}>{(entry) => <>
      <div className="detail-heading"><strong>{actions[entry.action] || entry.action}</strong><small>{time.format(new Date(entry.created_at))}</small></div>
      <dl className="facts"><div><dt>对象</dt><dd>{entry.target}</dd></div><div><dt>操作员</dt><dd>{entry.operator}</dd></div></dl>
      <div className="detail-section"><h3>操作原因</h3><p className="note">{entry.reason}</p></div>
      {[[entry.previous, "修改前"], [entry.resulting, "修改后"]].map(([value, label]) => value != null &&
        <div className="detail-section" key={label}><h3>{label}</h3><pre>{JSON.stringify(value, null, 2)}</pre></div>)}
    </>}</State>
  </SidePanel>;
}
