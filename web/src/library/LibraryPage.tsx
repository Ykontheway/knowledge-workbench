import { useEffect, useState } from "react";
import { ArrowUpRight, Database, FileText, FolderOpen, RefreshCw } from "lucide-react";
import { lifecycleDocumentHash } from "../management/route";
import { libraryErrorMessage, loadLibraryPage } from "./client";
import { libraryHash, type LibraryBrowseRoute, type LibraryRoute } from "./route";
import { sampleDocumentContent } from "./sample";
import { isSource, type LibraryDocument, type LibraryPageData, type LibrarySource } from "./types";

const buttonStyle = "inline-flex items-center justify-center gap-2 rounded-xl border border-stone-200 bg-white px-4 py-2.5 text-sm text-primary transition hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-50";
const time = (value: string) => new Date(value).toLocaleString("zh-CN", { hour12: false });

export function LibraryPage({ route, preview }: { route: LibraryRoute; preview: boolean }) {
  if (route.kind === "invalid") return <div role="alert" className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">资料库地址参数无效。<a className="ml-3 underline" href={libraryHash({ mode: preview ? "sample" : "live" })}>返回资料库</a></div>;
  return <LibraryBrowser route={route} preview={preview} />;
}

function LibraryBrowser({ route, preview }: { route: LibraryBrowseRoute; preview: boolean }) {
  const [reload, setReload] = useState(0);
  const key = `${libraryHash(route)}:${preview}:${reload}`;
  const [state, setState] = useState<{ key: string; data?: LibraryPageData; error?: string }>({ key: "" });
  const current = state.key === key ? state : null;
  const loading = !current || (!current.data && !current.error);
  const data = current?.data;

  useEffect(() => {
    const controller = new AbortController();
    let disposed = false;
    const timer = setTimeout(() => controller.abort(), 10_000);
    setState({ key });
    void loadLibraryPage(route, preview, controller.signal).then(data => {
      if (!controller.signal.aborted) setState({ key, data });
    }).catch(error => {
      // 离开页面的 abort 不写回；超时仍显示可重试的读取错误。
      if (!disposed) setState({ key, error: libraryErrorMessage(error) });
    }).finally(() => clearTimeout(timer));
    return () => { disposed = true; clearTimeout(timer); controller.abort(); };
  }, [key, route, preview]);

  return <div className="mx-auto max-w-6xl space-y-6">
    <section className="flex flex-col gap-5 rounded-3xl border border-stone-200 bg-white p-6 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div><div className="mb-2 text-xs font-semibold tracking-widest text-stone-500">KNOWLEDGE LIBRARY</div><h2 className="text-3xl font-semibold tracking-tight text-primary">资料库</h2></div>
        <span className={`rounded-full px-3 py-1.5 text-xs font-medium ${route.mode === "sample" ? "bg-blue-50 text-blue-800" : "bg-emerald-50 text-emerald-800"}`}>{route.mode === "sample" ? "公开样例 · 固定快照" : "本机资料 · 只读"}</span>
      </div>
      <p className="max-w-3xl text-sm leading-7 text-stone-600">浏览来源与已保存的文档版本，了解资料从哪里来、导入了多少次。列表包含历史版本；是否可检索由生命周期与查询时点决定。</p>
      <div className="flex flex-wrap gap-3" aria-label="资料库模式">
        <a href={`#import?mode=${route.mode}`} className={buttonStyle}>导入{route.mode === "sample" ? "样例演示" : "文件"}</a>
        <a aria-current={route.mode === "sample" ? "page" : undefined} href={libraryHash({ mode: "sample" })} className={buttonStyle}><FolderOpen size={16} />公开样例</a>
        {!preview && <a aria-current={route.mode === "live" ? "page" : undefined} href={libraryHash({ mode: "live" })} className={buttonStyle}><Database size={16} />本机资料库</a>}
        {!preview && <a href="#connection" className="self-center text-sm text-stone-500 underline underline-offset-4">连接诊断</a>}
      </div>
      {data && <div aria-label="当前资料库" className="rounded-2xl bg-bg-paper p-5 text-sm">
        <div className="flex flex-wrap justify-between gap-3"><span className="font-semibold text-primary">{data.library.label}</span><span className="text-stone-600">{data.library.sourceCount} 个来源 · {data.library.documentCount} 个文档版本</span></div>
        <p className="mt-3 break-all font-mono text-xs leading-6 text-stone-500">{data.library.databasePath ?? "包内公开合成语料；不会读取访问者的本机资料。"}</p>
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-xs text-stone-500"><span>资料库标识：{data.library.id.slice(0, 24)}</span><span>{route.mode === "sample" ? "快照时点" : "最近读取"}：{time(data.library.capturedAt)}</span></div>
      </div>}
    </section>

    <section aria-label="资料列表" className="overflow-hidden rounded-2xl border border-stone-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-stone-100 p-5">
        <div role="tablist" aria-label="资料类型" className="flex gap-2">
          {(["sources", "documents"] as const).map(resource => <a key={resource} role="tab" aria-selected={route.resource === resource} href={libraryHash({ mode: route.mode, resource, limit: route.limit })} className={`rounded-xl px-4 py-2 text-sm ${route.resource === resource ? "bg-primary font-medium text-white" : "bg-stone-50 text-stone-600 hover:bg-stone-100"}`}>{resource === "sources" ? "来源" : "文档版本"}</a>)}
        </div>
        <button type="button" disabled={loading} className={buttonStyle} onClick={() => setReload(value => value + 1)}><RefreshCw size={15} className={loading ? "animate-spin" : ""} />{loading ? "读取中" : route.mode === "sample" ? "重新查看" : "重新读取"}</button>
      </div>
      {route.sourceId && <div className="flex flex-wrap justify-between gap-2 border-b border-stone-100 bg-stone-50 px-5 py-3 text-xs text-stone-600"><span className="break-all">仅显示来源：{route.sourceId}</span><a className="underline" href={libraryHash({ mode: route.mode, resource: "documents", limit: route.limit })}>查看全部文档版本</a></div>}
      {loading && <p role="status" className="p-10 text-center text-sm text-stone-500">正在读取{route.mode === "sample" ? "样例" : "本机"}资料库…</p>}
      {current?.error && <div role="alert" className="space-y-3 p-8 text-sm"><p className="font-medium text-primary">资料库读取失败</p><p className="text-stone-600">{current.error}</p><button type="button" className={buttonStyle} onClick={() => setReload(value => value + 1)}>重试</button></div>}
      {data && data.items.length === 0 && <div role="status" className="space-y-3 p-10 text-center text-sm text-stone-500"><FolderOpen size={28} className="mx-auto text-stone-300" /><p className="font-medium text-primary">{data.total > 0 ? "这一页没有资料" : route.sourceId ? "此来源尚无文档版本" : "资料库中暂无资料"}</p><p>{data.total > 0 ? "资料列表可能已变化，可以返回第一页查看。" : "当前读取成功，列表为空。导入资料后可重新读取。"}</p>{data.total > 0 && <a href={libraryHash({ ...route, offset: 0 })} className="inline-block underline">返回第一页</a>}</div>}
      {data && data.items.length > 0 && <div className="overflow-x-auto"><table className="w-full text-left text-sm"><caption className="sr-only">{route.resource === "sources" ? "来源列表" : "文档版本列表"}</caption><thead className="bg-stone-50 text-xs text-stone-500"><tr><th className="px-5 py-3">{route.resource === "sources" ? "来源" : "文档版本"}</th><th className="px-5 py-3">类型</th><th className="px-5 py-3">{route.resource === "sources" ? "版本数" : "知识单元"}</th><th className="px-5 py-3">{route.resource === "sources" ? "创建时间" : "导入时间"}</th><th className="px-5 py-3">浏览</th></tr></thead><tbody className="divide-y divide-stone-100">
        {data.items.map(item => isSource(item) ? <SourceRow key={item.id} item={item} route={route} /> : <DocumentRow key={item.id} item={item} route={route} />)}
      </tbody></table></div>}
      {data && <div className="flex flex-wrap items-center justify-between gap-4 border-t border-stone-100 p-5 text-xs text-stone-500">
        <label className="flex items-center gap-2">每页<select aria-label="每页条数" value={route.limit} onChange={event => { window.location.hash = libraryHash({ ...route, offset: 0, limit: Number(event.target.value) }); }} className="rounded-lg border border-stone-200 bg-white p-2 text-primary">{[...new Set([2, 10, 20, 50, 100, route.limit])].sort((a, b) => a - b).map(limit => <option key={limit} value={limit}>{limit} 条</option>)}</select></label>
        <span>共 {data.total} 项 · 当前 {data.items.length ? route.offset + 1 : 0}—{route.offset + data.items.length} 项</span>
        <div className="flex gap-2"><PageLink disabled={route.offset === 0} href={libraryHash({ ...route, offset: Math.max(0, route.offset - route.limit) })}>上一页</PageLink><PageLink disabled={route.offset + route.limit >= data.total || route.offset + route.limit > 100_000} href={libraryHash({ ...route, offset: Math.min(100_000, route.offset + route.limit) })}>下一页</PageLink></div>
      </div>}
    </section>
  </div>;
}

function SourceRow({ item, route }: { item: LibrarySource; route: LibraryBrowseRoute }) {
  return <tr className="align-top hover:bg-stone-50"><td className="max-w-md px-5 py-4"><div className="font-medium text-primary">{item.title}</div><div className="mt-1 break-all font-mono text-xs leading-5 text-stone-500">{item.uri}</div></td><td className="px-5 py-4 text-xs text-stone-600">{item.kind}</td><td className="px-5 py-4 font-mono text-stone-600">{item.versionCount}</td><td className="whitespace-nowrap px-5 py-4 text-xs text-stone-500">{time(item.createdAt)}</td><td className="whitespace-nowrap px-5 py-4"><a href={libraryHash({ mode: route.mode, resource: "documents", sourceId: item.id, limit: route.limit })} className="inline-flex items-center gap-1 text-xs font-medium text-primary underline underline-offset-4">查看文档 <ArrowUpRight size={13} /></a></td></tr>;
}

function DocumentRow({ item, route }: { item: LibraryDocument; route: LibraryBrowseRoute }) {
  return <tr className="align-top hover:bg-stone-50"><td className="max-w-md px-5 py-4"><div className="flex items-start gap-2 font-medium text-primary"><FileText size={16} className="mt-0.5 shrink-0 text-accent" />{item.sourceTitle}</div><div className="mt-1 break-all font-mono text-xs leading-5 text-stone-500">{item.locator}</div><details className="mt-3 text-xs text-stone-600"><summary className="cursor-pointer font-medium">查看版本信息</summary><dl className="mt-3 space-y-2 break-all font-mono"><div><dt>文档 ID</dt><dd>{item.id}</dd></div><div><dt>SHA-256</dt><dd>{item.checksum}</dd></div></dl>{route.mode === "sample" && <pre className="mt-4 max-h-80 overflow-auto whitespace-pre-wrap rounded-lg bg-bg-paper p-4 font-sans leading-6">{sampleDocumentContent(item.id) ?? "此快照未包含原文。"}</pre>}</details></td><td className="px-5 py-4 text-xs text-stone-600">{item.contentType}</td><td className="px-5 py-4 font-mono text-stone-600">{item.unitCount}</td><td className="whitespace-nowrap px-5 py-4 text-xs text-stone-500">{time(item.ingestedAt)}</td><td className="whitespace-nowrap px-5 py-4">{route.mode === "live" ? <a href={lifecycleDocumentHash(item.id)} className="text-xs font-medium text-primary underline underline-offset-4">打开版本详情</a> : <span className="text-xs text-stone-400">固定样例版本</span>}</td></tr>;
}

function PageLink({ disabled, href, children }: { disabled: boolean; href: string; children: string }) {
  return disabled ? <span aria-disabled="true" className="rounded-lg border border-stone-100 px-3 py-2 text-stone-300">{children}</span> : <a href={href} className="rounded-lg border border-stone-200 px-3 py-2 text-primary hover:bg-stone-50">{children}</a>;
}
