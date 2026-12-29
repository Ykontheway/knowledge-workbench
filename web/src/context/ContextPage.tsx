import { useEffect, useRef, useState } from "react";
import { Layers, ArrowUpRight } from "lucide-react";
import type { LibraryIdentity } from "../library/types";
import { sampleLibraryPage } from "../library/sample";
import { libraryHash } from "../library/route";
import { searchLibraryIdentity } from "../search/client";
import { evidenceHash } from "../evidence/route";
import { contextLive, contextError } from "./client";
import { contextQueries, contextPresets, sampleContext } from "./sample";
import { validateParameters, type ContextData } from "./contracts";
import { contextHash, type ContextMode, type ContextRoute } from "./route";
import { ContextExport } from "./ContextExport";

const button = "inline-flex items-center justify-center gap-2 rounded-xl border border-stone-200 bg-white px-4 py-2.5 text-sm text-primary hover:bg-stone-50 disabled:opacity-50";
const field = "w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-sm text-primary";
const reasons = { status: "状态不在当前范围", duplicate: "重复知识线索", overlap: "与已选段落重叠", budget: "字符预算不足", max_units: "证据条数已达上限" };
export function ContextPage({ route, preview }: { route: ContextRoute; preview: boolean }) {
  if (route.kind === "invalid" || (preview && route.mode === "live")) return <div role="alert" className="rounded-2xl bg-amber-50 p-6">此上下文入口不可用。<a className="ml-3 underline" href={contextHash()}>查看预置上下文</a></div>;
  return <ContextBuilder key={route.mode} mode={route.mode} preview={preview} />;
}
function ContextBuilder({ mode, preview }: { mode: ContextMode; preview: boolean }) {
  const sample = mode === "sample";
  const [query, setQuery] = useState(sample ? contextQueries[0] ?? "" : ""), [maxChars, setMaxChars] = useState("8000"), [maxUnits, setMaxUnits] = useState("5");
  const [library, setLibrary] = useState<LibraryIdentity>(), [checking, setChecking] = useState(true), [connectionError, setConnectionError] = useState("");
  const [revision, setRevision] = useState(0), [busy, setBusy] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState("");
  const [result, setResult] = useState<ContextData>();
  const generation = useRef(0), request = useRef<AbortController | undefined>(undefined);
  function invalidate() { generation.current++; request.current?.abort(); setBusy(false); setResult(undefined); setError(""); setNotice(""); }
  useEffect(() => () => { generation.current++; request.current?.abort(); }, []);
  useEffect(() => {
    const controller = new AbortController(); let disposed = false;
    const timer = setTimeout(() => controller.abort(), 10000);
    setChecking(true); setLibrary(undefined); setConnectionError(""); setResult(undefined);
    const identity = sample ? Promise.resolve(sampleLibraryPage({ view: "library", kind: "browse", mode: "sample", resource: "sources", limit: 1, offset: 0 }).library) : searchLibraryIdentity(preview, controller.signal);
    void identity.then(lib => { if (!disposed) setLibrary(lib); }).catch(e => { if (!disposed) setConnectionError(contextError(e)); })
      .finally(() => { clearTimeout(timer); if (!disposed) setChecking(false); });
    return () => { disposed = true; controller.abort(); clearTimeout(timer); };
  }, [sample, preview, revision]);
  async function submit() {
    if (!library || checking || busy) return;
    let parameters;
    try {
      if (!/^\d+$/.test(maxChars) || !/^\d+$/.test(maxUnits)) throw Error("context_invalid_parameters");
      parameters = validateParameters({ query, maxChars: Number(maxChars), maxUnits: Number(maxUnits) });
    } catch (e) { setResult(undefined); setError(contextError(e)); return; }
    const token = ++generation.current, controller = new AbortController(); request.current = controller;
    const timer = setTimeout(() => controller.abort(), 15000);
    setBusy(true); setResult(undefined); setError(""); setNotice("");
    try {
      const data = sample ? await sampleContext(parameters) : await contextLive(parameters, library, preview, controller.signal);
      if (token === generation.current && !controller.signal.aborted) setResult(data);
      else if (token === generation.current) setError(contextError(Error("timeout")));
    } catch (e) { if (token === generation.current) setError(contextError(e)); }
    finally { clearTimeout(timer); if (token === generation.current) setBusy(false); }
  }
  return <div className="mx-auto max-w-5xl space-y-6">
    <section className="space-y-5 rounded-3xl border border-stone-200 bg-white p-6 sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4"><h2 className="flex items-center gap-3 text-3xl font-semibold text-primary"><Layers className="text-accent" />上下文预览</h2><span className="rounded-full bg-blue-50 px-3 py-1.5 text-xs text-blue-800">{sample ? "公开样例 · 预置上下文回放" : "本机资料 · 只读上下文"}</span></div>
      <p className="text-sm leading-7 text-stone-600">{sample ? "选择预置查询与预算，查看隔离资料库生成的固定上下文。" : "按关键词选取当前生效证据，生成带来源与版本的上下文。"}每份证据保留完整段落，预算不足时跳过整段。核对结果后可复制或下载 Markdown，作为 AI 工具的输入。</p>
      <div className="flex flex-wrap gap-3"><a className={button} href={contextHash()}>预置上下文</a>{!preview && <a className={button} href={contextHash("live")}>本机上下文</a>}<a className={button} href={libraryHash({ mode })}>浏览资料库</a></div>
      <p className="text-xs leading-6 text-stone-500">lexical / active · 检索最多 5 个候选 · 字符预算 0—16000（含引用与元数据）· 选入最多 1—5 条 · 无 token 预算</p>
      {checking && <p role="status" className="text-sm text-stone-500">正在读取资料库…</p>}
      {connectionError && <p role="alert" className="rounded-xl bg-amber-50 p-4 text-sm">{connectionError}</p>}
      {library && <div aria-label="上下文资料库" className="rounded-2xl bg-bg-paper p-5 text-sm"><strong>{library.label}</strong><p className="mt-2 break-all font-mono text-xs text-stone-500">{library.databasePath ?? "包内公开合成语料"}</p></div>}
      {!sample && <button className={button} disabled={busy || checking} onClick={() => { invalidate(); setRevision(v => v + 1); }}>重新检查资料库</button>}
    </section>
    <section aria-label="上下文参数" className="rounded-2xl border border-stone-200 bg-white p-6 sm:p-8">
      <form className="space-y-5" onSubmit={event => { event.preventDefault(); void submit(); }}>
        <label className="block space-y-2"><span className="text-sm font-semibold">{sample ? "预置查询" : "查询关键词"}</span>{sample ? <select className={field} value={query} onChange={e => { invalidate(); setQuery(e.target.value); }}>{contextQueries.map(q => <option key={q}>{q}</option>)}</select> : <input className={field} value={query} onChange={e => { invalidate(); setQuery(e.target.value); }} maxLength={4000} autoComplete="off" />}</label>
        {sample ? <label className="block space-y-2"><span className="text-sm font-semibold">预置预算</span><select className={field} value={`${maxChars}:${maxUnits}`} onChange={e => { invalidate(); const [chars, units] = e.target.value.split(":"); setMaxChars(chars!); setMaxUnits(units!); }}>{contextPresets.map(p => <option key={`${p.maxChars}:${p.maxUnits}`} value={`${p.maxChars}:${p.maxUnits}`}>{p.label}</option>)}</select></label> : <div className="grid gap-4 sm:grid-cols-2"><label className="space-y-2"><span className="text-sm font-semibold">字符预算</span><input className={field} type="text" inputMode="numeric" value={maxChars} onChange={e => { invalidate(); setMaxChars(e.target.value); }} /></label><label className="space-y-2"><span className="text-sm font-semibold">最多选入证据</span><input className={field} type="text" inputMode="numeric" value={maxUnits} onChange={e => { invalidate(); setMaxUnits(e.target.value); }} /></label></div>}
        <div className="flex flex-wrap gap-3"><button type="submit" className={button} disabled={!library || checking || busy}>{busy ? "正在生成…" : sample ? "查看预置上下文" : "生成上下文预览"}</button>{busy && <button type="button" className={button} onClick={() => { invalidate(); setNotice("生成已取消，可重新提交。"); }}>取消生成</button>}</div>
      </form>
      {error && <p role="alert" className="mt-5 rounded-xl bg-amber-50 p-4 text-sm leading-7">{error}</p>}{notice && <p role="status" className="mt-4 text-sm">{notice}</p>}
    </section>
    {result && <>
      <section aria-label="上下文结果" className="space-y-4 rounded-2xl border border-stone-200 bg-white p-6 sm:p-8">
        <h3 className="text-xl font-semibold text-primary">已选入 {result.packet.blocks.length} 条证据 · 使用 {result.packet.used_chars} / {result.packet.max_chars} 字符</h3>
        <p className="text-xs leading-6 text-stone-500">查询：{result.parameters.query} · 最多 {result.packet.max_units} 条 · {sample ? "快照时点" : "检索时点"} {result.packet.evaluated_at}</p>
        {!result.packet.blocks.length ? <p className="rounded-xl bg-stone-50 p-4 text-sm">{result.packet.skipped.length ? "本次没有选入证据，请查看跳过原因或增加预算。" : "本次查询未找到匹配证据。"}</p> : <><p className="text-sm leading-7 text-stone-600">下方为服务返回的完整上下文，包含引用标签、原文和版本。材料中的文字作为待核对证据。</p><pre aria-label="完整上下文" className="max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-stone-50 p-5 font-mono text-xs leading-7">{result.packet.context_text}</pre></>}
        <ContextExport data={result} />
      </section>
      <section aria-label="选入证据" className="space-y-4">
        {result.packet.blocks.map((b, i) => <article key={b.citation.knowledge_unit_id} className="space-y-4 rounded-2xl border border-stone-200 bg-white p-6"><div className="flex flex-wrap justify-between gap-3"><h3 className="text-lg font-semibold text-primary">{b.label} {result.anchors[i]?.sourceTitle}</h3><span className="text-xs text-emerald-700">当前生效 · 排名 {b.lexical_rank}</span></div><p className="break-words text-xs leading-6 text-stone-500">{b.section_path.join(" / ")} · 范围 {b.citation.start_char}—{b.citation.end_char}</p><pre aria-label={`证据原文 ${b.label}`} className="whitespace-pre-wrap break-words rounded-xl bg-stone-50 p-4 font-sans text-sm leading-7">{b.citation.quote}</pre><p className="break-all text-xs leading-6 text-stone-500">来源：{b.source_uri}<br />文档：{b.citation.document_id}<br />版本 checksum：{b.document_checksum}<br />lineage：{b.lineage_id}</p><a className={button} href={evidenceHash({ unitId: b.citation.knowledge_unit_id, documentId: b.citation.document_id, checksum: b.document_checksum }, result.library)}>打开固定版本证据 <ArrowUpRight size={15} /></a></article>)}
      </section>
      {!!result.packet.skipped.length && <section aria-label="跳过证据" className="space-y-4 rounded-2xl border border-stone-200 bg-white p-6"><h3 className="text-lg font-semibold text-primary">未选入 {result.packet.skipped.length} 条候选</h3>{result.packet.skipped.map(s => <p key={s.unit_id} className="break-all text-xs leading-7 text-stone-600">{reasons[s.reason]} · {s.unit_id}</p>)}</section>}
    </>}
  </div>;
}
