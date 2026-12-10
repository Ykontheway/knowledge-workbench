import { HistoryPanel } from "../history/HistoryPanel";
import { useEffect, useState } from "react";
import { ArrowLeft, FileText, RefreshCw } from "lucide-react";
import { libraryHash } from "../library/route";
import { searchHash } from "../search/route";
import { loadDocument, documentError, type DocumentData } from "./client";
import type { DocumentRoute, DocumentReference } from "./route";
const button = "inline-flex items-center justify-center gap-2 rounded-xl border border-stone-200 bg-white px-4 py-2.5 text-sm text-primary transition hover:bg-stone-50 disabled:opacity-50";
const time = (v: string) => new Date(v).toLocaleString("zh-CN", { hour12: false });
export function DocumentPage({ route, preview }: { route: DocumentRoute; preview: boolean }) {
  if (route.kind === "invalid" || (preview && route.mode === "live")) return <div role="alert" className="rounded-2xl bg-amber-50 p-6 text-sm">文档入口不可用。<a className="ml-3 underline" href={libraryHash()}>返回公开资料库</a></div>;
  return <DocumentReader key={`${route.mode}:${route.libraryId}:${route.documentId}:${route.checksum}`} reference={route} preview={preview} />;
}
function DocumentReader({ reference, preview }: { reference: DocumentReference; preview: boolean }) {
  const [reload, setReload] = useState(0), [state, setState] = useState<{ data?: DocumentData; error?: string }>({});
  const loading = !state.data && !state.error, data = state.data;
  useEffect(() => {
    const controller = new AbortController(); let disposed = false;
    const timer = setTimeout(() => controller.abort(), 15000); setState({});
    void loadDocument(reference, preview, controller.signal).then(data => { if (!disposed && !controller.signal.aborted) setState({ data }); })
      .catch(error => { if (!disposed) setState({ error: documentError(error) }); }).finally(() => clearTimeout(timer));
    return () => { disposed = true; controller.abort(); clearTimeout(timer); };
  }, [reference, preview, reload]);
  return <div className="mx-auto max-w-5xl space-y-6">
    <section className="space-y-5 rounded-3xl border border-stone-200 bg-white p-6 sm:p-8">
      <a className="inline-flex items-center gap-2 text-sm text-stone-500 underline" href={libraryHash({ mode: reference.mode, resource: "documents" })}><ArrowLeft size={15} />返回文档列表</a>
      <div className="flex flex-wrap justify-between gap-4"><h2 className="flex items-center gap-3 text-3xl font-semibold text-primary"><FileText size={26} className="text-accent" />文档详情</h2><span className="rounded-full bg-blue-50 px-3 py-1.5 text-xs text-blue-800">{reference.mode === "sample" ? "公开样例 · 固定版本" : "本机文档 · 只读"}</span></div>
      <p className="text-sm leading-7 text-stone-600">查看这一文档版本的来源与完整内容。引用固定文档和 checksum，资料更新后仍读取同一版本。</p>
      <div className="flex flex-wrap gap-3"><a className={button} href={searchHash(reference.mode)}>检索知识</a><button className={button} disabled={loading} onClick={() => setReload(v => v + 1)}><RefreshCw size={15} />{loading ? "正在读取" : "重新核对"}</button></div>
      {data && <div className="rounded-2xl bg-bg-paper p-5 text-sm"><strong>{data.library.label}</strong><p className="mt-2 break-all font-mono text-xs text-stone-500">{data.library.databasePath ?? "包内公开合成语料"}</p></div>}
    </section>
    {loading && <p role="status" className="rounded-2xl border border-stone-200 bg-white p-8 text-sm">正在读取文档…</p>}
    {state.error && <div role="alert" className="space-y-4 rounded-2xl bg-amber-50 p-6 text-sm"><strong>文档读取失败</strong><p>{state.error}</p><button className={button} onClick={() => setReload(v => v + 1)}>重试读取</button></div>}
    {data && <>
      <HistoryPanel reference={reference} resource="versions" preview={preview} />
      <HistoryPanel reference={reference} resource="units" preview={preview} />
      <section aria-label="文档元数据" className="space-y-5 rounded-2xl border border-stone-200 bg-white p-6 sm:p-8"><h3 className="break-words text-xl font-semibold text-primary">{data.document.sourceTitle}</h3><dl className="grid gap-5 sm:grid-cols-2"><Field label="文档 ID" value={data.document.id} /><Field label="文档 checksum · SHA-256" value={data.document.checksum} /><Field label="文档格式" value={data.document.contentType} /><Field label="导入时间" value={time(data.document.ingestedAt)} /><Field label="知识单元数量" value={String(data.document.unitCount)} /><Field label="文档位置" value={data.document.locator} /></dl></section>
      <section aria-label="文档完整内容" className="space-y-4 rounded-2xl border border-stone-200 bg-white p-6 sm:p-8"><h3 className="text-xl font-semibold text-primary">完整内容</h3>{data.content.status === "ready" ? <><p className="text-xs text-stone-500">{data.content.charCount} 字符 · 全文 checksum 已核对 · 按原文文本展示</p><pre className="whitespace-pre-wrap break-words rounded-xl bg-stone-50 p-5 font-sans text-sm leading-8 text-stone-700">{data.content.text}</pre></> : <div role="status" className="rounded-xl bg-amber-50 p-5 text-sm leading-7 text-amber-900">已保存段落无法还原与 checksum 一致的完整文档，全文暂不可用。元数据仍可核对，可从检索打开已有段落证据。</div>}</section>
      <section aria-label="文档来源" className="space-y-5 rounded-2xl border border-stone-200 bg-white p-6 sm:p-8"><h3 className="text-xl font-semibold text-primary">来源</h3><dl className="grid gap-5 sm:grid-cols-2"><Field label="来源名称" value={data.source.title} /><Field label="来源 ID" value={data.source.id} /><Field label="来源类型" value={data.source.kind} /><Field label="来源位置" value={data.source.uri} /><Field label="保存的文档版本" value={String(data.source.versionCount)} /></dl><a className={button} href={libraryHash({ mode: reference.mode, resource: "documents", sourceId: data.source.id })}>查看此来源的文档列表</a></section>
    </>}
  </div>;
}
function Field({ label, value }: { label: string; value: string }) { return <div><dt className="text-xs text-stone-500">{label}</dt><dd className="mt-2 break-all font-mono text-xs leading-6 text-primary">{value}</dd></div>; }
