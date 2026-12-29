import { useEffect, useRef, useState } from "react";
import { Search, ArrowUpRight, RefreshCw, FileText } from "lucide-react";
import type { LibraryIdentity } from "../library/types";
import { libraryHash } from "../library/route";
import { sampleLibraryPage } from "../library/sample";
import { searchLibraryIdentity, searchLive, searchError } from "./client";
import { validateQuery, type SearchData } from "./contracts";
import { sampleQueries, sampleSearch } from "./sample";
import { searchHash, type SearchRoute, type SearchMode } from "./route";
import { evidenceHash } from "../evidence/route";

const button = "inline-flex items-center justify-center gap-2 rounded-xl border border-stone-200 bg-white px-4 py-2.5 text-sm text-primary transition hover:bg-stone-50 disabled:opacity-50";
export function SearchPage({ route, preview }: { route: SearchRoute; preview: boolean }) {
  if (route.kind === "invalid" || (preview && route.mode === "live")) return <div role="alert" className="rounded-2xl bg-amber-50 p-6">此检索入口不可用。<a className="ml-3 underline" href={searchHash()}>查看样例检索</a></div>;
  return <Searcher key={route.mode} mode={route.mode} preview={preview} />;
}
function Searcher({ mode, preview }: { mode: SearchMode; preview: boolean }) {
  const sample = mode === "sample";
  const [query, setQuery] = useState(sample ? sampleQueries[0] ?? "" : "");
  const [library, setLibrary] = useState<LibraryIdentity>();
  const [checking, setChecking] = useState(true);
  const [connectionError, setConnectionError] = useState("");
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [result, setResult] = useState<SearchData>();
  const generation = useRef(0), request = useRef<AbortController | undefined>(undefined);
  const inputComposing = useRef(false);
  useEffect(() => () => { generation.current++; request.current?.abort(); }, []);
  useEffect(() => {
    const controller = new AbortController(); let disposed = false;
    const timer = setTimeout(() => controller.abort(), 10000);
    setChecking(true); setLibrary(undefined); setConnectionError(""); setResult(undefined);
    const promise = sample ? Promise.resolve(sampleLibraryPage({ view: "library", kind: "browse", mode: "sample", resource: "sources", limit: 1, offset: 0 }).library)
      : searchLibraryIdentity(preview, controller.signal);
    void promise.then(value => { if (!disposed) setLibrary(value); }).catch(error => { if (!disposed) setConnectionError(searchError(error)); })
      .finally(() => { clearTimeout(timer); if (!disposed) setChecking(false); });
    return () => { disposed = true; controller.abort(); clearTimeout(timer); };
  }, [sample, preview, revision]);
  async function submit() {
    if (!library || busy || checking) return;
    let selected: string;
    try { selected = validateQuery(query); } catch (error) { setResult(undefined); setError(searchError(error)); return; }
    const token = ++generation.current;
    const controller = new AbortController(); request.current = controller;
    const timer = setTimeout(() => controller.abort(), 15000);
    setBusy(true); setError(""); setNotice(""); setResult(undefined);
    try {
      const value = sample ? await Promise.resolve(sampleSearch(selected)) : await searchLive(selected, library, preview, controller.signal);
      if (token === generation.current) { setResult(value); setLibrary(value.library); }
    } catch (error) { if (token === generation.current) setError(searchError(error)); }
    finally { clearTimeout(timer); if (token === generation.current) setBusy(false); }
  }
  function cancel() { generation.current++; request.current?.abort(); setBusy(false); setResult(undefined); setError(""); setNotice("查询已取消，可重新提交。"); }
  return <div className="mx-auto max-w-5xl space-y-6">
    <section className="space-y-5 rounded-3xl border border-stone-200 bg-white p-6 sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4"><div><div className="mb-2 text-xs font-semibold tracking-widest text-stone-500">KNOWLEDGE SEARCH</div><h2 className="text-3xl font-semibold tracking-tight text-primary">检索你的知识</h2></div><span className={`rounded-full px-3 py-1.5 text-xs ${sample ? "bg-blue-50 text-blue-800" : "bg-amber-50 text-amber-900"}`}>{sample ? "公开样例 · 预置查询回放" : "本机资料 · 真实检索"}</span></div>
      <p className="max-w-3xl text-sm leading-7 text-stone-600">{sample ? "选择一条预置查询，查看包内样例资料的真实检索结果。结果已在隔离资料库生成，在线读取固定快照。" : "输入关键词，从本机资料库查找当前生效的段落。检索只读，不修改原文或版本。"}</p>
      <div className="flex flex-wrap gap-3"><a className={button} href={searchHash()}>样例检索</a>{!preview && <a className={button} href={searchHash("live")}>本机检索</a>}<a className={button} href={libraryHash({ mode })}>浏览资料库</a><a className={button} href={`#context?mode=${mode}`}>预览带引用上下文</a></div>
      {checking && <p role="status" className="text-sm text-stone-500">正在读取检索资料库…</p>}
      {connectionError && <div role="alert" className="rounded-xl bg-amber-50 p-4 text-sm leading-6 text-amber-900">{connectionError}</div>}
      {library && <div aria-label="检索资料库" className="rounded-2xl bg-bg-paper p-5 text-sm"><div className="flex flex-wrap justify-between gap-3"><strong>{library.label}</strong><span className="text-stone-500">{library.sourceCount} 个来源 · {library.documentCount} 个文档版本</span></div><p className="mt-3 break-all font-mono text-xs text-stone-500">{library.databasePath ?? "包内公开合成语料"}</p><p className="mt-2 text-xs text-stone-500">仅当前生效知识 · lexical / active · 最多 5 条</p></div>}
      {!sample && <button className={button} disabled={busy || checking} onClick={() => { setError(""); setNotice(""); setRevision(v => v + 1); }}>重新检查资料库</button>}
    </section>
    <section className="rounded-2xl border border-stone-200 bg-white p-6 sm:p-8" aria-label="知识查询">
      <form onCompositionStart={() => { inputComposing.current = true; }} onCompositionEnd={() => { inputComposing.current = false; }} onKeyDown={event => { if (event.key === "Enter" && (inputComposing.current || event.nativeEvent.isComposing || event.keyCode === 229)) event.preventDefault(); }} onSubmit={event => { event.preventDefault(); if (!inputComposing.current) void submit(); }} className="space-y-4">
        <label className="block space-y-3"><span className="text-sm font-semibold text-primary">{sample ? "选择预置查询" : "查询关键词"}</span>
          {sample ? <select aria-label="选择预置查询" disabled={busy} value={query} onChange={event => { setQuery(event.target.value); setResult(undefined); setError(""); setNotice(""); }} className="w-full rounded-xl border border-stone-200 bg-white p-3 text-sm">{sampleQueries.map(query => <option key={query} value={query}>{query}</option>)}</select>
            : <input aria-label="查询关键词" value={query} disabled={busy} maxLength={4000} autoComplete="off" onChange={event => { setQuery(event.target.value); setResult(undefined); setError(""); setNotice(""); }} placeholder="例如：健康检查、回滚、服务端口" className="w-full rounded-xl border border-stone-200 p-3 text-sm outline-accent" />}
        </label>
        <div className="flex flex-wrap gap-3"><button type="submit" disabled={!library || checking || busy} className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-medium text-white disabled:opacity-50">{busy ? <RefreshCw size={16} className="animate-spin" /> : <Search size={16} />}{busy ? "正在读取结果…" : sample ? "查看预置检索结果" : "开始检索"}</button>{busy && <button type="button" className={button} onClick={cancel}>取消查询</button>}</div>
        <p className="text-xs leading-6 text-stone-500">{sample ? "支持 4 条固定查询，包含一条真实无匹配的样例；不接收个人查询。" : "支持 1—2000 字符的单行查询。查询只发送到当前本机服务，不写入网址或浏览器存储。"}</p>
      </form>
      {busy && <p role="status" className="mt-4 text-sm text-stone-500">{sample ? "正在读取预置查询快照…" : "正在查询本机资料库…"}</p>}
      {notice && <p role="status" className="mt-4 text-sm text-stone-500">{notice}</p>}
      {error && <div role="alert" className="mt-4 rounded-xl bg-amber-50 p-5 text-sm leading-6 text-amber-900">{error}</div>}
    </section>
    {result && <section aria-label="检索结果" className="space-y-5 rounded-2xl border border-stone-200 bg-white p-6 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3"><h3 className="text-xl font-semibold text-primary">{sample ? "样例检索结果" : "检索结果"}</h3><span className="text-xs text-stone-500">{sample ? "固定快照时间" : "检索时间"} · {new Date(result.evaluatedAt).toLocaleString("zh-CN", { hour12: false })}</span></div>
      <p role="status" className="text-sm text-stone-600">查询“{result.query}” · 返回 {result.hits.length} 条{result.hits.length === 5 ? "（最多显示 5 条）" : ""}</p>
      {result.hits.length === 0 ? <div className="rounded-xl bg-stone-50 p-6 text-sm leading-7 text-stone-600"><strong className="block text-primary">未找到匹配的当前生效知识</strong>{sample ? "此预置查询的实际检索结果为空，可以选择其他样例。" : "查询已成功完成。请更换关键词，或确认资料已导入且仍处于生效状态。"}</div>
        : <ol className="space-y-4">{result.hits.map((hit, index) => <li key={hit.unitId} className="space-y-4 rounded-2xl border border-stone-200 p-5"><div className="flex flex-wrap justify-between gap-3"><div className="flex min-w-0 items-start gap-3"><FileText size={18} className="mt-1 shrink-0 text-accent" /><div className="min-w-0"><strong className="break-all text-sm text-primary">{index + 1}. {hit.sectionPath.join(" / ") || hit.sourceTitle}</strong><p className="mt-2 break-all text-xs text-stone-500">{hit.sourceTitle} · {hit.locator}</p></div></div><span className="self-start rounded-full bg-emerald-50 px-3 py-1 text-xs text-emerald-800">当前生效</span></div>
          <pre className="whitespace-pre-wrap break-words rounded-xl bg-stone-50 p-4 font-sans text-sm leading-7 text-stone-700">{hit.excerpt}</pre>
          {hit.truncated && <p className="text-xs text-stone-500">当前显示段落前 1200 字符，可打开完整证据查看全部段落。</p>}
          <details className="text-xs text-stone-500"><summary className="cursor-pointer">版本与段落标识</summary><dl className="mt-3 space-y-2 break-all font-mono"><div><dt>文档 ID</dt><dd>{hit.documentId}</dd></div><div><dt>知识单元 ID</dt><dd>{hit.unitId}</dd></div><div><dt>SHA-256</dt><dd>{hit.checksum}</dd></div><div><dt>原段落字符范围</dt><dd>{hit.startChar}—{hit.endChar}（结束位置不含）</dd></div></dl></details>
          <div className="flex flex-wrap gap-3"><a href={evidenceHash(hit, result.library)} className={button}>查看完整证据 <ArrowUpRight size={15} /></a><a href={libraryHash({ mode, resource: "documents", sourceId: hit.sourceId })} className={button}>查看来源文档版本 <ArrowUpRight size={15} /></a></div>
        </li>)}</ol>}
    </section>}
  </div>;
}
