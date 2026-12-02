import React, {useEffect, useMemo, useState} from "react";
import {createRoot} from "react-dom/client";
import {Button, Chip, HeroUIProvider, Input} from "@heroui/react";
import {
  ArrowDownRight, ArrowRight, ArrowUpRight, AudioLines, BookOpen, ChevronDown, CircleDot,
  ClipboardList, Compass, Database, Gem, KeyRound, Layers3, LayoutGrid, LogOut, Package,
  PawPrint, RefreshCw, ShieldCheck, Sparkles, Swords, Users,
} from "lucide-react";
import {createApi, changeSummary, groups, kinds, number, useResource} from "./data";
import {Balance, Distribution} from "./balance";
import {Audit, AuditDetail, AuditTable, Catalog, PlayerDetail, Players, PlayerTable} from "./records";
import {button, Empty, ErrorLine, field, PageHeading, State} from "./ui";
import "./style.css";

const nav = [
  {title: "工作台", items: [
    ["overview", "运营总览", LayoutGrid], ["players", "玩家管理", Users],
  ]},
  {title: "玩法配置", items: [
    ["souls", "武魂目录", Sparkles], ["probability", "觉醒概率", AudioLines],
  ]},
  {title: "内容目录", items: [
    ["skill", "魂技", Swords], ["beast", "魂兽", PawPrint], ["item", "道具", Package],
    ["quest", "任务", BookOpen], ["ring", "魂环", CircleDot], ["bone", "魂骨", Gem],
  ]},
  {title: "系统", items: [
    ["audit", "操作日志", ClipboardList],
  ]},
];
const pages = Object.fromEntries(nav.flatMap((group) => group.items.map(([key, title]) => [key, title])));
const getPage = () => {
  const key = location.hash.slice(1);
  return Object.hasOwn(pages, key) ? key : "overview";
};

function Brand() {
  return <div className="brand">
    <span className="brand-icon"><Compass size={25} strokeWidth={1.6} /></span>
    <span><strong>斗罗大陆 Online</strong><small>GM 工作台</small></span>
  </div>;
}

function Login({enter, message}) {
  const [token, setToken] = useState("");
  const [error, setError] = useState(message);
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    if (busy || !token.trim()) return;
    setError("");
    setBusy(true);
    try {
      const value = token.trim();
      const overview = await createApi(value)("/overview");
      enter(value, overview);
    } catch (error) {
      setError(error.message);
      setBusy(false);
    }
  }
  return <main className="login">
    <div className="login-inner">
      <section className="login-form">
        <Brand />
        <form onSubmit={submit} className="editor-form">
          <div><h1>登录 GM 工作台</h1><p>输入服务端为你分配的 GM 凭据。</p></div>
          <Input {...field} type="password" label="GM 凭据" autoComplete="off" spellCheck={false} isRequired
            value={token} onValueChange={setToken} startContent={<KeyRound size={17} />} />
          {error && <ErrorLine>{error}</ErrorLine>}
          <Button color="primary" type="submit" radius="sm" endContent={<ArrowRight size={17} />}
            isDisabled={!token.trim()} isLoading={busy}>登录</Button>
        </form>
      </section>
      <aside className="login-art" aria-hidden="true">
        <svg viewBox="0 0 360 360" fill="none">
          <g stroke="currentColor">
            <circle cx="180" cy="180" r="151" strokeWidth=".7" opacity=".35" />
            <circle cx="180" cy="180" r="129" strokeWidth="1" opacity=".8" />
            <circle cx="180" cy="180" r="116" strokeWidth="1" strokeDasharray="1 7" opacity=".6" />
            <circle cx="180" cy="180" r="75" strokeWidth=".7" opacity=".6" />
            <circle cx="180" cy="180" r="49" strokeWidth=".7" opacity=".6" />
            <path d="M180 14v332M14 180h332M64 64l232 232M296 64 64 296" opacity=".25" />
            <path d="m180 78 77 102-77 102-77-102Z" strokeWidth="1.2" />
            <path d="m180 124 41 56-41 56-41-56Z" strokeWidth="1.4" />
          </g>
          <path d="m180 158 22 22-22 22-22-22Z" fill="currentColor" />
          <circle cx="180" cy="51" r="4" fill="currentColor" /><circle cx="309" cy="180" r="4" fill="currentColor" />
          <circle cx="180" cy="309" r="4" fill="currentColor" /><circle cx="51" cy="180" r="4" fill="currentColor" />
        </svg>
      </aside>
    </div>
  </main>;
}

function SideNav({view, navigate, draftCount}) {
  const [expanded, setExpanded] = useState(false);
  function go(key) {
    navigate(key);
    setExpanded(false);
  }
  return <aside className="sidebar">
    <Brand />
    <button type="button" className="mobile-nav" aria-controls="navigation" aria-expanded={expanded}
      onClick={() => setExpanded(!expanded)}>{pages[view]} <ChevronDown size={18} /></button>
    <nav id="navigation" aria-label="主导航" className={expanded ? "navigation expanded" : "navigation"}>
      {nav.map((group) => <div className="nav-group" key={group.title}>
        <div className="nav-label">{group.title}</div>
        {group.items.map(([key, label, Icon]) => <a href={"#" + key} key={key}
          onClick={(event) => {event.preventDefault(); go(key);}} aria-current={key === view ? "page" : undefined}>
          <Icon size={18} strokeWidth={1.8} />{label}
          {key === "probability" && draftCount > 0 && <span className="nav-count">{draftCount}</span>}
        </a>)}
      </div>)}
    </nav>
    <div className="sidebar-footer"><ShieldCheck size={17} /> GM 服务</div>
  </aside>;
}

function Overview({api, stats, rules, version, navigate, selectPlayer, selectAudit, refresh}) {
  const players = useResource(api, "/players", version);
  const audit = useResource(api, "/audit", version);
  const metrics = [
    {label: "全部玩家", value: stats.players, clue: "含游客与注册角色", icon: Users, page: "players"},
    {label: "已觉醒角色", value: stats.awakened, clue: "已生成武魂记录", icon: Sparkles, page: "players"},
    {label: "武魂定义", value: stats.souls, clue: "当前版本 v" + stats.revision, icon: Layers3, page: "souls"},
    {label: "内容定义", value: stats.catalog, clue: "横跨六类内容", icon: Database, page: "skill"},
  ];
  return <>
    <PageHeading title="运营总览" action={<Button {...button} variant="bordered" startContent={<RefreshCw size={15} />}
      onPress={refresh}>刷新数据</Button>}>查看玩家、觉醒配置及最近的 GM 操作。</PageHeading>
    <section className="metrics" aria-label="运营统计">
      {metrics.map(({icon: Icon, label, value, clue, page}) => <button key={label} type="button" className="metric" onClick={() => navigate(page)}>
        <span className="metric-head"><Icon size={17} />{label}<ArrowUpRight size={15} className="metric-arrow" /></span>
        <strong>{number.format(value)}</strong><small>{clue}</small>
      </button>)}
    </section>
    <div className="overview-grid">
      <section className="panel player-preview">
        <div className="section-heading"><div><h2>玩家速查</h2><p>按玩家 ID 显示前 5 条记录。</p></div>
          <Button {...button} variant="light" onPress={() => navigate("players")} endContent={<ArrowRight size={15} />}>查看全部</Button>
        </div>
        <State resource={players}>{({rows}) => rows.length ? <PlayerTable rows={rows.slice(0, 5)} open={selectPlayer} /> :
          <Empty title="暂无玩家记录" />}</State>
      </section>
      <section className="panel probability-preview">
        <div className="section-heading"><div><h2>武魂品质分布</h2><p>当前正式觉醒配置</p></div>
          <Chip size="sm" color="primary" variant="flat">v{stats.revision}</Chip>
        </div>
        <State resource={rules}>{({config}) => <div className="overview-distribution">
          <Distribution labels={groups.qualities.items} weights={config.probabilities.qualities} />
          <Button {...button} color="primary" variant="flat" onPress={() => navigate("probability")}
            endContent={<ArrowDownRight size={15} />}>打开概率面板</Button>
        </div>}</State>
      </section>
    </div>
    <section className="panel">
      <div className="section-heading"><div><h2>最近操作</h2><p>{number.format(stats.changes)} 条审计记录</p></div>
        <Button {...button} variant="light" onPress={() => navigate("audit")} endContent={<ArrowRight size={15} />}>打开日志</Button>
      </div>
      <State resource={audit}>{({rows}) => rows.length ? <AuditTable rows={rows.slice(0, 4)} open={selectAudit} compact /> :
        <Empty title="暂无操作记录" />}</State>
    </section>
  </>;
}

function Workspace({token, initial, exit}) {
  const api = useMemo(() => createApi(token, () => exit("登录凭据已失效。")), [token, exit]);
  const [view, setView] = useState(getPage);
  const [version, setVersion] = useState(0);
  const [stats, setStats] = useState(initial);
  const [notice, setNotice] = useState("");
  const [details, setDetails] = useState(null);
  const overview = useResource(api, "/overview", version);
  const rules = useResource(api, "/awakening", version);
  const [published, setPublished] = useState(null);
  const [draft, setDraft] = useState(null);
  const changeCount = changeSummary(published?.config, draft).total;
  useEffect(() => {
    if (overview.data) setStats(overview.data);
  }, [overview.data]);
  useEffect(() => {
    if (rules.data && (!published || (rules.data.revision > published.revision && !changeCount))) {
      setPublished(rules.data);
      setDraft(rules.data.config);
    }
  }, [rules.data, published, changeCount]);
  useEffect(() => {
    const sync = () => {setView(getPage()); setDetails(null);};
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  useEffect(() => {
    document.title = pages[view] + " · 斗罗大陆 GM";
  }, [view]);
  useEffect(() => {
    if (notice) {
      const timeout = setTimeout(() => setNotice(""), 6500);
      return () => clearTimeout(timeout);
    }
  }, [notice]);
  function navigate(page) {
    if (view === page) return;
    history.pushState(null, "", "#" + page);
    setView(page);
    setDetails(null);
    window.scrollTo(0, 0);
    requestAnimationFrame(() => document.getElementById("workspace-main")?.focus({preventScroll: true}));
  }
  function changed(message) {
    setNotice(message);
    setVersion((n) => n + 1);
  }
  function publishedChange(next) {
    setPublished(next);
    setDraft(next.config);
    changed("已发布觉醒配置 v" + next.revision);
  }
  const selectPlayer = (id) => setDetails({type: "player", id});
  const selectAudit = (id) => setDetails({type: "audit", id});
  const refresh = () => {setVersion((n) => n + 1); setNotice("");};
  return <div className="app-shell">
    <a className="skip-link" href="#workspace-main" onClick={(event) => {
      event.preventDefault();
      document.getElementById("workspace-main")?.focus();
    }}>跳到主内容</a>
    <SideNav {...{view, navigate}} draftCount={changeCount} />
    <div className="app-content">
      <header className="topbar">
        <div className="breadcrumb"><Compass size={17} /> <span>GM 工作台</span><span className="slash">/</span><strong>{pages[view]}</strong></div>
        <div className="identity"><span className="operator-mark">{stats.operator.slice(0, 1).toUpperCase()}</span>
          <span className="operator">{stats.operator}</span>
          <Button {...button} isIconOnly variant="light" aria-label="退出登录" title="退出登录" onPress={() => exit("")}><LogOut size={17} /></Button>
        </div>
      </header>
      <main id="workspace-main" className="main" tabIndex={-1}>
        {overview.error && <ErrorLine>{overview.error}</ErrorLine>}
        {view === "overview" && <Overview {...{api, stats, rules, version, navigate, selectPlayer, selectAudit, refresh}} />}
        {view === "players" && <Players {...{api, version}} open={selectPlayer} />}
        {(view === "souls" || view === "probability") && <Balance resource={published ? {} : rules}
          {...{api, view, draft, published, setDraft, navigate}} reset={() => {
            const latest = rules.data?.revision > published.revision ? rules.data : published;
            setPublished(latest);
            setDraft(latest.config);
            refresh();
          }} saved={publishedChange} />}
        {Object.hasOwn(kinds, view) && <Catalog key={view} {...{api, version, changed}} kind={view} />}
        {view === "audit" && <Audit {...{api, version}} open={selectAudit} />}
      </main>
    </div>
    <div className="notice" role="status">{notice && <span><ShieldCheck size={18} />{notice}</span>}</div>
    {details?.type === "player" && <PlayerDetail key={details.id} id={details.id} {...{api, version, changed}}
      onClose={() => setDetails(null)} />}
    {details?.type === "audit" && <AuditDetail key={details.id} id={details.id} api={api}
      onClose={() => setDetails(null)} />}
  </div>;
}

function App() {
  const [session, setSession] = useState(null);
  const [message, setMessage] = useState("");
  const exit = React.useCallback((value) => {
    setMessage(value);
    setSession(null);
    document.title = "斗罗大陆 Online · GM 工作台";
  }, []);
  return session
    ? <Workspace token={session.token} initial={session.initial} exit={exit} />
    : <Login enter={(token, initial) => setSession({token, initial})} message={message} />;
}

createRoot(document.getElementById("root")).render(<HeroUIProvider><App /></HeroUIProvider>);
