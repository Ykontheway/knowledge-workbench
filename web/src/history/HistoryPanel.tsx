import { diffHash } from "../comparison/route";
import { useEffect, useState } from "react";
import { History, ArrowUpRight } from "lucide-react";
import { documentHash, type DocumentReference } from "../documents/route";
import { evidenceHash } from "../evidence/route";
import { loadHistory, historyError, type HistoryData, type HistoryResource, type UnitItem } from "./client";
const button = "inline-flex items-center justify-center gap-2 rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm text-primary hover:bg-stone-50 disabled:opacity-50";
const relations = { current: "当前版本", historical: "历史版本", unpublished: "未发布版本" };
const statuses = { active: "生效", stale: "已过期", superseded: "已替代", deleted: "已删除" };
const time = (v: string) => new Date(v).toLocaleString("zh-CN", { hour12: false });
export function HistoryPanel({ reference, resource, lineageId, unitId, preview }: { reference: DocumentReference; resource: HistoryResource; lineageId?: string; unitId?: string; preview: boolean }) {
  const identity = `${reference.mode}:${reference.libraryId}:${reference.documentId}:${reference.checksum}:${resource}:${lineageId ?? ""}`;
  return <Reader key={identity} reference={reference} resource={resource} lineageId={lineageId} unitId={unitId} preview={preview} />;
}
function Reader({ reference, resource, lineageId, unitId, preview }: Parameters<typeof HistoryPanel>[0]) {
  const [offset, setOffset] = useState(0), [reload, setReload] = useState(0);
  const [state, setState] = useState<{ data?: HistoryData; error?: string; key?: string }>({});
  const key = `${offset}:${reload}`, data = state.key === key ? state.data : undefined, error = state.key === key ? state.error : undefined;
  const loading = !data && !error;
  useEffect(() => {
    const controller = new AbortController(); let disposed = false;
    const timer = setTimeout(() => controller.abort(),15000);
    void loadHistory({ ...reference, resource, lineageId, limit: 10, offset }, preview, controller.signal)
      .then(data => { if (!disposed && !controller.signal.aborted) setState({ data, key }); })
      .catch(e => { if (!disposed) setState({ error: historyError(e), key }); }).finally(() => clearTimeout(timer));
    return () => { disposed = true; controller.abort(); clearTimeout(timer); };
  }, [reference, resource, lineageId, preview, offset, reload, key]);
  const title = resource === "versions" ? "历史版本" : resource === "units" ? "此版本的段落" : "跨版本追溯";
  return <section aria-label={title} className="space-y-5 rounded-2xl border border-stone-200 bg-white p-6 sm:p-8">
    <div className="flex flex-wrap items-center justify-between gap-3"><h3 className="flex items-center gap-2 text-xl font-semibold text-primary"><History size={20} className="text-accent" />{title}</h3><button className={button} disabled={loading} onClick={() => setReload(v => v + 1)}>核对历史</button></div>
    <p className="text-sm leading-7 text-stone-500">{resource === "versions" ? "选择一个版本查看原文。当前版本按发布记录确定，回退也会改变当前版本。" : resource === "units" ? "打开段落证据，再沿同一线索查看它在不同版本中的记录。" : "同一 lineage 的各版本保留独立证据；历史状态按本次读取时的当前发布版本标识。"}</p>
    {loading && <p role="status" className="text-sm text-stone-500">正在读取历史…</p>}
    {error && <div role="alert" className="rounded-xl bg-amber-50 p-4 text-sm leading-7"><p>{error}</p><button className={`${button} mt-3`} onClick={() => setReload(v => v + 1)}>重试历史读取</button></div>}
    {data && <>
      <div className={`rounded-xl p-4 text-sm leading-7 ${data.relation === "current" ? "bg-emerald-50 text-emerald-900" : "bg-amber-50 text-amber-900"}`}>
        <strong>正在查看：{relations[data.relation]}</strong>{data.headReverted && <span className="ml-3">当前发布来自回退</span>}
        {data.headDocumentId && <p className="break-all text-xs">当前文档 · {data.headDocumentId} · 发布于 {time(data.headPublishedAt!)}</p>}
        {data.relation !== "current" && <p className="text-xs">此处保留旧证据，浏览历史不会将它重新用于当前检索。</p>}
      </div>
      {resource === "versions" && <label className="block text-sm text-stone-600">选择文档版本（本页）<select className="mt-2 block w-full rounded-xl border border-stone-200 bg-white p-3 text-sm" aria-label="选择文档版本" value={data.items.some(i => i.documentId === reference.documentId) ? reference.documentId : ""} onChange={e => { const item = data.items.find(i => i.documentId === e.target.value); if (item) window.location.hash = documentHash({ id: item.documentId, checksum: item.checksum },data.library); }}><option value="" disabled>选择本页的版本</option>{data.items.map(item => <option key={item.documentId} value={item.documentId}>{relations[item.relation]} · {time(item.ingestedAt)} · {item.documentId.slice(0,8)}</option>)}</select></label>}
      {data.items.length === 0 && <p className="text-sm text-stone-500">此页没有保存的记录。</p>}
      <ol className="space-y-3">{data.items.map(item => {
        const unit = resource === "versions" ? undefined : item as UnitItem;
        const selected = unit ? unit.unitId === unitId : item.documentId === reference.documentId;
        return <li key={unit?.unitId ?? item.documentId} className={`space-y-3 rounded-xl border p-4 ${selected ? "border-accent bg-bg-paper" : "border-stone-200"}`}>
          <div className="flex flex-wrap justify-between gap-2"><strong className="text-sm text-primary">{unit ? `段落 ${unit.ordinal + 1} · ${unit.heading}` : `导入于 ${time(item.ingestedAt)}`}</strong><span className="text-xs text-stone-600">{relations[item.relation]}{unit && ` · ${unit.status ? statuses[unit.status] : "尚未发布"}`}{selected && " · 正在查看"}</span></div>
          <p className="break-all font-mono text-xs leading-6 text-stone-500">文档 {item.documentId}<br />checksum {item.checksum}</p>
          <div className="flex flex-wrap gap-3"><a className={button} href={documentHash({ id: item.documentId, checksum: item.checksum },data.library)}>查看此文档 <ArrowUpRight size={14} /></a>{resource === "versions" && item.documentId !== reference.documentId && <a className={button} href={diffHash({ id:item.documentId,checksum:item.checksum }, { id:reference.documentId,checksum:reference.checksum }, data.library)}>与所看版本比较</a>}{unit && <a className={button} href={evidenceHash({ unitId: unit.unitId, documentId: item.documentId, checksum: item.checksum },data.library)}>查看段落证据</a>}</div>
        </li>;
      })}</ol>
      <div className="flex flex-wrap items-center gap-3 text-sm"><button className={button} disabled={offset === 0 || loading} onClick={() => setOffset(v => Math.max(0,v-10))}>上一页</button><span className="text-stone-500">{data.total ? Math.min(offset+1,data.total) : 0}—{Math.min(offset+10,data.total)} / {data.total} 条</span><button className={button} disabled={offset+10 >= data.total || offset+10 > 100000 || loading} onClick={() => setOffset(v => v+10)}>下一页</button></div>
    </>}
  </section>;
}
