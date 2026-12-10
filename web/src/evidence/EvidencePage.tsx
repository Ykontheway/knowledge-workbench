import { HistoryPanel } from "../history/HistoryPanel";
import { useEffect, useState } from "react";
import { ArrowLeft, ArrowUpRight, FileText, RefreshCw, TextQuote } from "lucide-react";
import { documentHash } from "../documents/route";
import { libraryHash } from "../library/route";
import { searchHash } from "../search/route";
import { loadEvidence, evidenceError } from "./client";
import type { EvidenceData } from "./contracts";
import type { EvidenceRoute, EvidenceReference } from "./route";

const button = "inline-flex items-center justify-center gap-2 rounded-xl border border-stone-200 bg-white px-4 py-2.5 text-sm text-primary transition hover:bg-stone-50 disabled:opacity-50";
export function EvidencePage({ route, preview }: { route: EvidenceRoute; preview: boolean }) {
  if (route.kind === "invalid" || (preview && route.mode === "live")) return <div role="alert" className="rounded-2xl bg-amber-50 p-6 text-sm">证据入口不可用，请从检索结果重新打开。<a href={searchHash()} className="ml-3 underline">查看样例检索</a></div>;
  return <EvidenceReader key={`${route.mode}:${route.libraryId}:${route.documentId}:${route.unitId}:${route.checksum}`} reference={route} preview={preview} />;
}
function EvidenceReader({ reference, preview }: { reference: EvidenceReference; preview: boolean }) {
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<{ data?: EvidenceData; error?: string }>({});
  const loading = !state.data && !state.error;
  useEffect(() => {
    const controller = new AbortController(); let disposed = false;
    const timer = setTimeout(() => controller.abort(), 15000);
    setState({});
    void loadEvidence(reference, preview, controller.signal).then(data => { if (!disposed && !controller.signal.aborted) setState({ data }); })
      .catch(error => { if (!disposed) setState({ error: evidenceError(error) }); }).finally(() => clearTimeout(timer));
    return () => { disposed = true; controller.abort(); clearTimeout(timer); };
  }, [reference, preview, revision]);
  const data = state.data, evidence = data?.evidence;
  return <div className="mx-auto max-w-5xl space-y-6">
    <section className="space-y-5 rounded-3xl border border-stone-200 bg-white p-6 sm:p-8">
      <a className="inline-flex items-center gap-2 text-sm text-stone-500 underline underline-offset-4" href={searchHash(reference.mode)}><ArrowLeft size={15} />返回检索</a>
      <div className="flex flex-wrap items-start justify-between gap-4"><div><div className="mb-2 text-xs font-semibold tracking-widest text-stone-500">KNOWLEDGE EVIDENCE</div><h2 className="flex items-center gap-3 text-3xl font-semibold tracking-tight text-primary"><TextQuote size={26} className="text-accent" />证据详情</h2></div><span className="rounded-full bg-blue-50 px-3 py-1.5 text-xs text-blue-800">{reference.mode === "sample" ? "公开样例 · 固定版本" : "本机资料 · 只读核对"}</span></div>
      <p className="text-sm leading-7 text-stone-600">查看所选段落的完整原文与版本标识。此引用固定到具体文档和知识单元，资料更新后仍核对同一版本。</p>
      <div className="flex flex-wrap gap-3"><a className={button} href={searchHash(reference.mode)}>重新检索</a><a className={button} href={libraryHash({ mode: reference.mode })}>浏览资料库</a><button type="button" className={button} disabled={loading} onClick={() => setRevision(v => v + 1)}><RefreshCw size={15} className={loading ? "animate-spin" : ""} />{loading ? "正在读取" : "重新核对"}</button></div>
      {data && <div className="rounded-2xl bg-bg-paper p-5 text-sm"><strong>{data.library.label}</strong><p className="mt-2 break-all font-mono text-xs text-stone-500">{data.library.databasePath ?? "包内公开合成语料"}</p><p className="mt-2 text-xs text-stone-500">{reference.mode === "sample" ? "快照时点" : "读取时间"} · {new Date(data.library.capturedAt).toLocaleString("zh-CN", { hour12: false })}</p></div>}
    </section>
    {loading && <p role="status" className="rounded-2xl border border-stone-200 bg-white p-8 text-sm text-stone-500">正在读取完整证据…</p>}
    {state.error && <div role="alert" className="space-y-4 rounded-2xl bg-amber-50 p-6 text-sm leading-7 text-amber-900"><strong className="block">证据读取失败</strong><p>{state.error}</p><button type="button" className={button} onClick={() => setRevision(v => v + 1)}>重试读取</button></div>}
    {data && evidence && <>
      <HistoryPanel reference={reference} resource="lineage" lineageId={evidence.lineage_id} unitId={evidence.unit_id} preview={preview} />
      <section aria-label="完整证据原文" className="space-y-4 rounded-2xl border border-stone-200 bg-white p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-xl font-semibold text-primary">{data.sectionPath.join(" / ") || data.document.sourceTitle}</h3><p className="mt-2 break-all text-xs text-stone-500">{data.document.sourceTitle} · {data.document.locator}</p></div><span className="rounded-full bg-stone-100 px-3 py-1.5 text-xs text-stone-600">固定段落原文</span></div>
        <p className="text-xs leading-6 text-stone-500">完整段落 · {Array.from(evidence.text).length} 字符 · 原文范围 {evidence.start_char}—{evidence.end_char}（结束位置不含）</p>
        <pre className="whitespace-pre-wrap break-words rounded-xl bg-stone-50 p-5 font-sans text-sm leading-8 text-stone-700">{evidence.text}</pre>
        <p className="text-xs leading-6 text-stone-500">这是该知识单元保存的完整原文选段，正文按文本展示。当前与历史关系见上方追溯记录；查看历史证据不会使其重新参与当前检索。</p>
      </section>
      <section aria-label="证据版本核对" className="space-y-5 rounded-2xl border border-stone-200 bg-white p-6 sm:p-8">
        <h3 className="flex items-center gap-2 text-xl font-semibold text-primary"><FileText size={20} className="text-accent" />来源与版本</h3>
        <dl className="grid gap-5 text-sm sm:grid-cols-2"><Field label="文档 ID" value={evidence.document_id} /><Field label="知识单元 ID" value={evidence.unit_id} /><Field label="来源 ID" value={evidence.source_id} /><Field label="跨版本线索 ID" value={evidence.lineage_id} /><Field label="段落内容 SHA-256" value={evidence.content_hash} /><Field label="文档 checksum" value={evidence.document_checksum} /><Field label="文档格式" value={data.document.contentType} /><Field label="版本导入时间" value={new Date(data.document.ingestedAt).toLocaleString("zh-CN", { hour12: false })} /></dl>
        <a className={button} href={documentHash(data.document, data.library)}>查看完整文档</a>
        <a className={button} href={libraryHash({ mode: reference.mode, resource: "documents", sourceId: evidence.source_id })}>查看来源文档版本 <ArrowUpRight size={15} /></a>
        <details className="text-xs text-stone-500"><summary className="cursor-pointer">证据校验锚点</summary><p className="mt-3 leading-6">核对使用内容 hash、文档 checksum 和保存的版本记录。下列 ID 来自已验证的证据响应。</p><ul className="mt-3 space-y-2 break-all font-mono">{evidence.revision_ids.map(id => <li key={id}>{id}</li>)}</ul></details>
      </section>
    </>}
  </div>;
}
function Field({ label, value }: { label: string; value: string }) { return <div><dt className="text-xs text-stone-500">{label}</dt><dd className="mt-2 break-all font-mono text-xs leading-6 text-primary">{value}</dd></div>; }
