import { useEffect, useRef, useState } from "react";
import { ClipboardList, FileText, Plus, Save, RefreshCw, RotateCcw } from "lucide-react";
import { taskCapability, taskRequest, taskError } from "./client";
import { readBrowserTasks, resetBrowserTasks, saveBrowserTask } from "./sample";
import { validContent, type TaskItem, type TaskSummary, type TaskContent, type TaskCapability, type TaskPage } from "./contracts";
import type { TaskRoute } from "./route";
import { TaskNotes } from "./TaskNotes";
import { contentOf, handoffMarkdown } from "./handoff";
import { TextExport } from "../shared/TextExport";
import { documentHash } from "../documents/route";
const button = "inline-flex items-center justify-center gap-2 rounded-xl border border-stone-200 bg-white px-4 py-2.5 text-sm text-primary transition hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-50";
const field = "w-full rounded-xl border border-stone-300 bg-white p-3 text-sm text-primary disabled:bg-stone-50 disabled:opacity-60";
const empty: TaskContent = contentOf();
const states = { todo: "待开始", doing: "进行中", done: "已完成" };
const statuses = { browser: "已保存至当前浏览器", indexed: "已保存文件并加入索引", pending: "任务已记录，文件与索引结果待确认", failed: "任务已记录，文件或索引未完成", unconfirmed: "任务已记录，索引结果尚未确认" };
export function TaskPage({ route, preview }: { route: TaskRoute; preview: boolean }) {
  if (route.kind === "invalid" || (preview && route.mode === "live")) return <div role="alert" className="rounded-2xl bg-amber-50 p-6">此任务入口不可用。<a href="#tasks?mode=sample" className="ml-3 underline">打开浏览器样例</a></div>;
  return <Workbench key={route.mode} sample={route.mode === "sample"} preview={preview} />;
}
function Workbench({ sample, preview }: { sample: boolean; preview: boolean }) {
  const [items, setItems] = useState<TaskSummary[]>([]), [total, setTotal] = useState(0), [offset, setOffset] = useState(0);
  const [current, setCurrent] = useState<TaskItem>(), [draft, setDraft] = useState<TaskContent>({ ...empty });
  const [capability, setCapability] = useState<TaskCapability>(), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [notice, setNotice] = useState(""), [confirmReset, setConfirmReset] = useState(false), [filter, setFilter] = useState("");
  const alive = useRef(true), pending = useRef(false), controller = useRef<AbortController | undefined>(undefined), newId = useRef("");
  const dirty = JSON.stringify(draft) !== JSON.stringify(contentOf(current));
  const writable = sample ? !error.startsWith("浏览器任务记录") : !!capability?.enabled;
  function accept(item?: TaskItem) { setCurrent(item); setDraft(contentOf(item)); setNotice(""); newId.current = ""; }
  function browserPage(values: TaskItem[]) { setItems(values); setTotal(values.length); setOffset(0); }
  async function operation(run: (signal: AbortSignal) => Promise<void>) {
    if (pending.current || !alive.current) return;
    pending.current = true; setBusy(true); setError(""); setNotice("");
    const request = new AbortController(); controller.current = request;
    const timer = setTimeout(() => request.abort(), 50_000);
    try { await run(request.signal); } catch (e) { if (alive.current) setError(taskError(e)); }
    finally { clearTimeout(timer); pending.current = false; if (alive.current) setBusy(false); }
  }
  async function refresh(signal: AbortSignal, targetOffset = offset, detail = false) {
    if (sample) {
      const values = readBrowserTasks(); if (!alive.current) return; browserPage(values);
      if (detail) accept(values.find(v => v.id === current?.id));
    } else {
      setCapability(undefined);
      const cap = await taskCapability(preview, signal), page = await taskRequest("list", cap, preview, signal, "", 0, undefined, targetOffset) as TaskPage;
      const selected = detail && current ? await taskRequest("get", cap, preview, signal, current.id) as TaskItem : undefined;
      if (!alive.current) return;
      setCapability(cap); setItems(page.items); setTotal(page.total); setOffset(page.offset);
      if (detail) accept(selected);
    }
  }
  useEffect(() => {
    alive.current = true; void operation(signal => refresh(signal, 0));
    return () => { alive.current = false; controller.current?.abort(); };
  }, []);
  async function select(item: TaskSummary) {
    await operation(async signal => {
      const full = sample ? readBrowserTasks().find(v => v.id === item.id) : await taskRequest("get", capability!, preview, signal, item.id) as TaskItem;
      if (!full) throw Error("task_http_404"); if (alive.current) accept(full);
    });
  }
  async function save(reindex = false) {
    const id = current?.id ?? (newId.current ||= crypto.randomUUID());
    await operation(async signal => {
      const item = sample ? saveBrowserTask(id, current?.revision ?? 0, draft) : await taskRequest(reindex ? "index" : "save", capability!, preview, signal, id, current?.revision ?? 0, draft) as TaskItem;
      if (!alive.current) return; accept(item); setNotice(statuses[item.indexStatus]);
      try {
        if (sample) browserPage(readBrowserTasks());
        else {
          const page = await taskRequest("list", capability!, preview, signal, "", 0, undefined, 0) as TaskPage;
          if (alive.current) { setItems(page.items); setTotal(page.total); setOffset(0); }
        }
      } catch { if (alive.current) setError("任务保存结果已返回，列表刷新失败。请重新读取列表。"); }
    });
  }
  function reset() { void operation(async () => { const values = resetBrowserTasks(); if (alive.current) { browserPage(values); accept(); setConfirmReset(false); setNotice("已恢复两项公开样例。"); } }); }
  const visible = items.filter(t => `${t.title} ${states[t.state]}`.toLowerCase().includes(filter.toLowerCase()));
  return <div className="mx-auto max-w-6xl space-y-6">
    <section className="space-y-4 rounded-3xl border border-stone-200 bg-white p-6 sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4"><div><div className="mb-2 text-xs font-semibold tracking-widest text-stone-500">KNOWLEDGE TASKS / D14</div><h2 className="flex items-center gap-3 text-3xl font-semibold tracking-tight text-primary"><ClipboardList className="text-accent" />任务工作台</h2></div><span className={`rounded-full px-3 py-1.5 text-xs ${sample ? "bg-blue-50 text-blue-800" : "bg-amber-50 text-amber-900"}`}>{sample ? "当前浏览器 · 可编辑样例" : "本机任务 · 持久文件与索引"}</span></div>
      <p className="max-w-3xl text-sm leading-7 text-stone-600">{sample ? "编辑任务和工作内容，保存后刷新页面仍可继续。数据仅保存在当前浏览器的此站点存储，可恢复公开样例；浏览器记录不加入 Knowledge 索引。请使用合成内容体验。" : "把工作任务保存为本机 Markdown 文件，并导入 Knowledge 资料库。任务记录、文件保存与索引结果分别确认；切换 AI 会话后，可通过知识检索找回任务内容。"}</p>
      <div className="flex flex-wrap gap-3"><a href="#tasks?mode=sample" className={button}>浏览器样例</a>{!preview && <a href="#tasks?mode=live" className={button}>本机任务</a>}<a href={`#search?mode=${sample ? "sample" : "live"}`} className={button}>知识检索</a><button className={button} disabled={busy || dirty} onClick={() => void operation(signal => refresh(signal, offset, true))}><RefreshCw size={16} />重新读取</button>{sample && <button className={button} disabled={busy} onClick={() => setConfirmReset(v => !v)}><RotateCcw size={16} />重置样例</button>}</div>
      {confirmReset && <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl bg-amber-50 p-4 text-sm text-amber-900"><span>重置会清除当前站点的浏览器任务和未保存编辑。</span><button className={button} disabled={busy} onClick={reset}>确认重置</button><button className={button} onClick={() => setConfirmReset(false)}>取消</button></div>}
      {!sample && capability && <p className="break-all rounded-xl bg-stone-50 p-4 text-xs text-stone-600">资料库：{capability.libraryId} · {capability.enabled ? "已获服务写入授权" : "只读；使用 --enable-import 启动才能保存任务"}</p>}
      {error && <p role="alert" className="rounded-xl bg-amber-50 p-4 text-sm leading-6 text-amber-900">{error}</p>}
      {(busy || notice) && <p role="status" className="text-sm text-stone-600">{busy ? "正在处理任务…" : notice}</p>}
    </section>
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(240px,1fr)_minmax(0,2fr)]">
      <section aria-label="任务列表" className="space-y-4 rounded-2xl border border-stone-200 bg-white p-5">
        <div className="flex items-center justify-between"><h3 className="font-semibold text-primary">任务列表 <span className="text-stone-500">{total}</span></h3><button className={button} disabled={busy || dirty || !writable} onClick={() => { accept(); setError(""); }}><Plus size={16} />新建</button></div>
        <input aria-label="筛选当前页任务" placeholder="筛选当前页标题或状态" className={field} value={filter} onChange={e => setFilter(e.target.value)} />
        <div className="space-y-2">{visible.map(item => <button key={item.id} disabled={busy || dirty} onClick={() => void select(item)} aria-pressed={current?.id === item.id} className={`block w-full rounded-xl border p-4 text-left transition disabled:opacity-60 ${current?.id === item.id ? "border-accent bg-amber-50" : "border-stone-200 hover:bg-stone-50"}`}><div className="break-words text-sm font-semibold text-primary">{item.title}</div><div className="mt-2 flex flex-wrap gap-2 text-xs text-stone-500"><span>{states[item.state]}</span><span>v{item.revision}</span></div><p className="mt-2 text-xs leading-5 text-stone-500">{statuses[item.indexStatus]}</p></button>)}</div>
        {!busy && !visible.length && <p className="py-6 text-center text-sm text-stone-500">{total ? "当前页没有匹配任务。" : "尚无任务，填写右侧内容即可新建。"}</p>}
        {!sample && <div className="flex justify-between"><button className={button} disabled={busy || dirty || offset === 0} onClick={() => void operation(signal => refresh(signal, Math.max(0, offset - 20)))}>上一页</button><button className={button} disabled={busy || dirty || offset + 20 >= total} onClick={() => void operation(signal => refresh(signal, offset + 20))}>下一页</button></div>}
      </section>
      <section aria-label="任务编辑" className="space-y-5 rounded-2xl border border-stone-200 bg-white p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3"><h3 className="flex items-center gap-2 text-xl font-semibold text-primary"><FileText size={20} />{current ? "编辑任务" : "新建任务"}</h3><span className="text-xs text-stone-500">{dirty ? "有未保存编辑" : current ? `已读取 v${current.revision}` : "填写任务内容"}</span></div>
        <form className="space-y-5" onKeyDown={e => { if (e.key === "Enter" && (e.nativeEvent.isComposing || e.keyCode === 229)) e.preventDefault(); }} onSubmit={e => { e.preventDefault(); if (!busy && writable && validContent(draft) && dirty) void save(); }}>
          <label className="block space-y-2 text-sm font-medium text-primary">任务标题<input aria-label="任务标题" className={field} maxLength={160} disabled={busy || !writable} value={draft.title} onChange={e => setDraft(v => ({ ...v, title: e.target.value }))} /></label>
          <label className="block space-y-2 text-sm font-medium text-primary">任务状态<select aria-label="任务状态" className={field} disabled={busy || !writable} value={draft.state} onChange={e => setDraft(v => ({ ...v, state: e.target.value as TaskContent["state"] }))}>{Object.entries(states).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
          <label className="block space-y-2 text-sm font-medium text-primary">工作内容<textarea aria-label="工作内容" className={`${field} min-h-64 font-mono leading-7`} rows={10} maxLength={16000} disabled={busy || !writable} value={draft.body} onChange={e => setDraft(v => ({ ...v, body: e.target.value }))} /></label>
          <TaskNotes key={current?.id ?? "new"} value={draft} disabled={busy || !writable} onChange={setDraft} />
          <div className="flex flex-wrap gap-3"><button data-shortcut="save" type="submit" disabled={busy || !writable || !validContent(draft) || !dirty} className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-medium text-white transition hover:bg-slate-700 disabled:opacity-50"><Save size={16} />{sample ? "保存至浏览器" : "保存文件并加入索引"}</button><button type="button" className={button} disabled={busy || !dirty} onClick={() => accept(current)}>放弃编辑</button></div>
        </form>
        {dirty && <p className="text-xs leading-6 text-stone-500">保存或放弃编辑后可切换任务、重新读取。任务正文保留在此编辑区，不进入地址栏。</p>}
        {current && <div aria-label="任务保存结果" className="space-y-3 rounded-xl bg-stone-50 p-4 text-sm"><p className="font-medium text-primary">{statuses[current.indexStatus]}</p><p className="break-all font-mono text-xs text-stone-500">任务 ID：{current.id} · v{current.revision}</p><p className="text-xs text-stone-500">更新时间：{current.updatedAt}</p>{current.indexStatus === "failed" || current.indexStatus === "unconfirmed" || current.indexStatus === "pending" ? <><p className="text-xs leading-6 text-amber-900">{current.error === "task_file_unavailable" ? "文件保存失败，正文仍在本机任务记录。" : "Markdown 文件或索引结果需要核对。"}请先重新读取并核对资料库，再重新索引此版本。</p><button className={button} disabled={busy || dirty || !writable} onClick={() => void save(true)}>重新索引此版本</button></> : null}{current.document && <><p className="break-all font-mono text-xs text-stone-500">文档：{current.document.id}<br />SHA-256：{current.document.checksum}</p><a className={button} href={documentHash(current.document, { mode: "live", id: current.libraryId })}>查看已索引文档</a></>}</div>}
        {current && <div aria-label="任务交接导出" className="space-y-4 border-t border-stone-200 pt-5"><h4 className="font-semibold text-primary">已保存的任务交接</h4><p className="text-xs leading-6 text-stone-500">保留候选／确认状态、待办和任务版本。{dirty ? "请先保存或放弃编辑后导出。" : sample ? "浏览器样例没有真实索引锚点。" : "文档版本以本次已确认索引为准。"}</p><a className={button} aria-disabled={dirty || busy} href={dirty || busy ? undefined : `#tools?mode=${sample ? "sample" : "live"}&task=${current.id}&revision=${current.revision}`}>到 AI 工具接续此版本</a><TextExport content={handoffMarkdown(current)} filename={`knowledge-handoff-${current.id}-v${current.revision}.md`} label="交接 Markdown" disabled={dirty || busy} /><pre className="max-h-80 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-stone-50 p-4 text-xs leading-6 text-stone-600">{handoffMarkdown(current)}</pre></div>}
      </section>
    </div>
  </div>;
}
