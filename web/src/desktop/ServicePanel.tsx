import { useEffect, useState } from "react";
import { Monitor, Play, Square, RefreshCw } from "lucide-react";
import { desktopApi, type DesktopStatus } from "./api";
const button = "inline-flex items-center gap-2 rounded-xl border border-stone-200 px-4 py-2 text-sm disabled:opacity-50";
const labels = { stopped: "已停止", starting: "启动中", ready: "运行中", stopping: "停止中", failed: "发生故障" };
export function ServicePanel() {
  const api = desktopApi(); const [status, setStatus] = useState<DesktopStatus>(), [busy, setBusy] = useState(false), [write, setWrite] = useState(false), [error, setError] = useState("");
  useEffect(() => { if (!api) return; let disposed = false, pending = false; const refresh = async () => { if (pending) return; pending = true; try { const value = await api.status(); if (!disposed) { setStatus(value); if (value.state !== "stopped") setWrite(value.importEnabled); } } catch { if (!disposed) setError("服务状态读取失败，请重启桌面工作台。"); } finally { pending = false; } }; void refresh(); const timer = setInterval(() => void refresh(), 1500); return () => { disposed = true; clearInterval(timer); }; }, [api]);
  if (!api) return null;
  async function action(value: "start" | "stop" | "retry") {
    if (busy || !api) return; setBusy(true); setError("");
    try { setStatus(await api.service(value, write)); } catch { setError("服务操作未完成，请查看状态后重试。"); } finally { setBusy(false); }
  }
  return <section aria-label="桌面后台服务" className="space-y-4 rounded-2xl border border-stone-200 bg-white p-6">
    <div className="flex flex-wrap items-center justify-between gap-4"><h3 className="flex items-center gap-2 font-semibold text-primary"><Monitor size={20} />桌面后台服务</h3><span role="status" className="rounded-full bg-stone-100 px-3 py-1 text-sm">{status ? labels[status.state] : "正在读取"}</span></div>
    <p className="text-sm leading-7 text-stone-600">工作台使用本机生产资源，退出时关闭所属服务。外部 AI 客户端独立启动 MCP。</p>
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" aria-label="允许本次服务导入与任务保存" checked={write} disabled={busy || status?.state !== "stopped"} onChange={e => setWrite(e.target.checked)} />允许本次服务写入：导入、任务、会话与模型（先停止服务再修改）</label>
    <div className="flex flex-wrap gap-3"><button className={button} disabled={busy || !status || status.state !== "stopped"} onClick={() => void action("start")}><Play size={15} />启动服务</button><button className={button} disabled={busy || !status || !["ready", "failed"].includes(status.state)} onClick={() => void action("stop")}><Square size={15} />停止服务</button><button className={button} disabled={busy || status?.state !== "failed"} onClick={() => void action("retry")}><RefreshCw size={15} />故障重试</button><a className={button} href="#tools?mode=live">读取工具配置</a></div>
    <p className="text-xs leading-6 text-stone-500">{status?.independentMcp ? "稳定 MCP 入口已准备，可在退出 UI 后由外部客户端继续使用。" : "稳定 MCP 尚未准备：请使用含冻结运行时的桌面资源。开发 Python 配置仍依赖工程路径。"}</p>
    {(error || status?.error || status?.maintenanceError) && <p role="alert" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-950">{error || (status?.maintenanceError ? "数据升级或恢复检查未通过，请在连接页导出诊断，保留恢复点。" : "服务已停止响应；请故障重试。资料库会保留。")}</p>}
  </section>;
}
