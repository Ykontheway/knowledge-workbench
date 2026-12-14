import { useState } from "react";
import { Plus, Check, RotateCcw, Trash2 } from "lucide-react";
import { emptyHandoff } from "./handoff";
import type { TaskContent } from "./contracts";
export function TaskNotes({ value, disabled, onChange }: { value: TaskContent; disabled: boolean; onChange: (v: TaskContent) => void }) {
  const [candidate, setCandidate] = useState("");
  const decisions = value.decisions ?? [], handoff = value.handoff ?? emptyHandoff();
  const field = "w-full rounded-xl border border-stone-300 bg-white p-3 text-sm text-primary disabled:opacity-50";
  const button = "inline-flex items-center gap-2 rounded-lg border border-stone-200 px-3 py-2 text-xs text-primary hover:bg-stone-50 disabled:opacity-50";
  return <div className="space-y-5 border-t border-stone-200 pt-5" aria-label="决策与交接编辑">
    <div className="space-y-3"><h4 className="font-semibold text-primary">决策记录</h4><p className="text-xs leading-6 text-stone-500">新记录先作为候选。点击确认后再保存任务，确认状态才持久保留；候选会在交接中单独列出。</p>
      {decisions.map(decision => <article key={decision.id} className={`space-y-3 rounded-xl border p-4 ${decision.status === "confirmed" ? "border-emerald-200 bg-emerald-50" : "border-stone-200 bg-stone-50"}`}><div className="flex items-center justify-between gap-3"><span className="text-xs font-semibold text-stone-600">{decision.status === "confirmed" ? "已确认" : "候选 · 尚未确认"}</span><button type="button" className={button} disabled={disabled} onClick={() => onChange({ ...value, decisions: decisions.filter(d => d.id !== decision.id) })}><Trash2 size={13} />移除</button></div><p className="whitespace-pre-wrap break-words text-sm leading-7 text-primary">{decision.text}</p><button type="button" className={button} disabled={disabled} onClick={() => onChange({ ...value, decisions: decisions.map(d => d.id === decision.id ? { ...d, status: d.status === "candidate" ? "confirmed" : "candidate" } : d) })}>{decision.status === "confirmed" ? <RotateCcw size={13} /> : <Check size={13} />}{decision.status === "confirmed" ? "改为候选" : "确认此决策"}</button></article>)}
      <label className="block space-y-2 text-sm text-primary">候选决策<textarea aria-label="候选决策" className={field} rows={2} maxLength={1000} disabled={disabled || decisions.length >= 20} value={candidate} onChange={e => setCandidate(e.target.value)} /></label>
      <button type="button" className={button} disabled={disabled || !candidate.trim() || decisions.length >= 20} onClick={() => { onChange({ ...value, decisions: [...decisions, { id: crypto.randomUUID(), text: candidate, status: "candidate" }] }); setCandidate(""); }}><Plus size={13} />添加候选决策</button>
    </div>
    <label className="block space-y-2 text-sm font-medium text-primary">交接摘要<textarea aria-label="交接摘要" className={field} rows={3} maxLength={2000} disabled={disabled} value={handoff.summary} onChange={e => onChange({ ...value, handoff: { ...handoff, summary: e.target.value } })} /></label>
    <label className="block space-y-2 text-sm font-medium text-primary">交接待办<textarea aria-label="交接待办" className={field} rows={3} disabled={disabled} value={handoff.todos.join("\n")} onChange={e => onChange({ ...value, handoff: { ...handoff, todos: e.target.value === "" ? [] : e.target.value.split("\n") } })} /><span className="block text-xs font-normal leading-6 text-stone-500">每行一项，最多 20 项，每项 300 字。交接导出包含任务版本与已确认的文档锚点。</span></label>
  </div>;
}
