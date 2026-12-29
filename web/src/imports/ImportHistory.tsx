import { RefreshCw, ArrowUpRight } from "lucide-react";
import { libraryHash } from "../library/route";
import { jobLabel, jobReason, type ImportJob } from "./jobs-client";

export function ImportHistory({ items, total, sample, busy, enabled, onRetry, onRead }: {
  items: ImportJob[]; total: number; sample: boolean; busy: boolean; enabled: boolean;
  onRetry: (job: ImportJob) => void; onRead: () => void;
}) {
  return <section aria-label="导入记录" className="space-y-5 rounded-2xl border border-stone-200 bg-white p-6 sm:p-8">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="text-xl font-semibold text-primary">导入记录</h3><p className="mt-2 text-xs text-stone-500">{sample ? "固定样例 · 浏览器内演示状态，可重置。" : `状态来自本机服务，重启后保留。共 ${total} 项，显示最近 10 项。`}</p></div><button onClick={onRead} disabled={busy} className="inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-sm disabled:opacity-50"><RefreshCw size={14} />{sample ? "重置演示记录" : "刷新导入记录"}</button></div>
    {items.length === 0 && <p className="text-sm text-stone-500">暂无导入记录，选择一份文件开始。</p>}
    <ul className="space-y-3">{items.map(job => <li key={job.id} className="space-y-3 rounded-xl border border-stone-100 bg-stone-50 p-4 text-sm"><div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><strong className="break-all text-primary">{job.filename}</strong><p className="mt-1 text-xs text-stone-500">{job.policy === "skip" ? "同名跳过" : "保留版本"} · 尝试 {job.attempts} 次 · {job.bytes.toLocaleString()} 字节</p></div><span className={`rounded-full px-3 py-1 text-xs ${job.status === "completed" ? "bg-emerald-50 text-emerald-800" : job.status === "processing" ? "bg-blue-50 text-blue-800" : "bg-amber-50 text-amber-900"}`}>{sample && "演示 · "}{jobLabel[job.status]}</span></div>
      {jobReason(job) && <p className="text-sm leading-6 text-stone-600">{jobReason(job)}</p>}
      <p className="break-all font-mono text-xs text-stone-400">{job.id}</p>
      <div className="flex flex-wrap gap-4">{job.retryable && <button disabled={busy || !enabled} onClick={() => onRetry(job)} className="inline-flex items-center gap-2 text-sm font-medium text-primary underline disabled:opacity-50"><RefreshCw size={14} />{sample ? "演示单项重试" : "重试此项"}</button>}{job.result && <a className="inline-flex items-center gap-1 text-sm text-primary underline" href={libraryHash({ mode: sample ? "sample" : "live", resource: "documents", sourceId: job.result.document.sourceId })}>查看文档版本 <ArrowUpRight size={14} /></a>}</div>
    </li>)}</ul>
  </section>;
}
