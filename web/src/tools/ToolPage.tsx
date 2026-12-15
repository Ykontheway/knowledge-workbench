import { useEffect, useRef, useState } from "react";
import { Cable, RefreshCw, Play, CheckCircle2 } from "lucide-react";
import type { ToolRoute } from "./route";
import { toolConfig, clientStatus, diagnose, toolError } from "./client";
import { examplePaths, template, type Paths } from "./templates";
import { toolNames, type ConfigData, type Diagnosis, type ClientStatus } from "./contracts";
import { TextExport } from "../shared/TextExport";
import { taskCapability, taskRequest } from "../tasks/client";
import { readBrowserTasks } from "../tasks/sample";
import type { TaskItem } from "../tasks/contracts";
import { handoffMarkdown } from "../tasks/handoff";
import { DesktopGuide } from "./DesktopGuide";
const button = "inline-flex items-center gap-2 rounded-xl border border-stone-200 bg-white px-4 py-3 text-sm text-primary hover:bg-stone-50 disabled:opacity-50";
const field = "w-full rounded-xl border border-stone-300 bg-white p-3 text-sm text-primary disabled:opacity-50";
const names = { cursor: "Cursor", "claude-code": "Claude Code" };
export function ToolPage({ route, preview }: { route: ToolRoute; preview: boolean }) {
  if (route.kind === "invalid" || (preview && route.mode === "live")) return <div role="alert" className="rounded-2xl bg-amber-50 p-6">此工具入口不可用。<a href="#tools?mode=sample" className="ml-3 underline">打开配置样例</a></div>;
  return <Tools key={`${route.mode}:${route.taskId}:${route.revision}`} route={route} preview={preview} />;
}
function Tools({ route, preview }: { route: Extract<ToolRoute, { kind: "browse" }>; preview: boolean }) {
  const sample = route.mode === "sample";
  const [platform, setPlatform] = useState<"mac" | "windows">("mac"), [paths, setPaths] = useState<Paths>(examplePaths("mac"));
  const [config, setConfig] = useState<ConfigData>(), [clients, setClients] = useState<ClientStatus>(), [report, setReport] = useState<Diagnosis>(), [task, setTask] = useState<TaskItem>();
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [query, setQuery] = useState("knowledge");
  const controller = useRef<AbortController | undefined>(undefined), alive = useRef(true), pending = useRef(false);
  let example: ConfigData | undefined;
  try { example = template(paths, platform); } catch { /* Invalid templates cannot be copied. */ }
  const shown = sample ? example : config;
  async function operation(run: (signal: AbortSignal) => Promise<void>) {
    if (pending.current) return;
    pending.current = true; setBusy(true); setError(""); const request = new AbortController(); controller.current = request;
    const timer = setTimeout(() => request.abort(), 45_000);
    try { await run(request.signal); } catch (e) { if (alive.current) { setConfig(undefined); setClients(undefined); setReport(undefined); setTask(undefined); setError(toolError(e)); } }
    finally { clearTimeout(timer); pending.current = false; if (alive.current) setBusy(false); }
  }
  async function load(signal: AbortSignal) {
    setReport(undefined); setConfig(undefined); setTask(undefined); setClients(undefined);
    if (sample) {
      if (route.taskId) { const item = readBrowserTasks().find(t => t.id === route.taskId); if (!item || item.revision !== route.revision) throw Error("tool_http_409"); if (alive.current) setTask(item); }
      return;
    }
    const generated = await toolConfig(preview, signal), detected = await clientStatus(preview, generated.libraryId, signal);
    let item: TaskItem | undefined;
    if (route.taskId) {
      const cap = await taskCapability(preview, signal);
      if (cap.libraryId !== generated.libraryId) throw Error("tool_http_409");
      item = await taskRequest("get", cap, preview, signal, route.taskId) as TaskItem;
      if (item.revision !== route.revision || item.indexStatus !== "indexed") throw Error("tool_http_409");
    }
    if (alive.current) { setConfig(generated); setClients(detected); setTask(item); }
  }
  useEffect(() => { alive.current = true; void operation(load); return () => { alive.current = false; controller.current?.abort(); }; }, []);
  const prompt = task ? `使用 knowledge MCP 接续任务 ${task.id}，版本 ${task.revision}。先调用 get_task_handoff(task_id="${task.id}", revision=${task.revision})，核对资料库 ID ${task.libraryId}${task.document ? `、文档 ID ${task.document.id} 和文档 SHA-256 ${task.document.checksum}` : "（浏览器样例没有真实索引）"}。再以任务标题执行 search，source_id 使用交接返回的来源 ID，并调用 get_evidence 核对引用。保留已确认决策，候选决策仍待确认。提出下一项待办的工作建议，并在回答中写出任务版本、引用和交接 SHA-256；遇到版本变化就停止并重新读取。` : "先在任务工作台保存一个任务，再从已保存交接进入此页，可生成绑定任务版本的接续指令。";
  return <div className="space-y-6">
    <DesktopGuide sample={sample} />
    <header className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-widest text-stone-500">D15 — D17 · AI 工具接入</p><h2 className="mt-2 flex items-center gap-3 text-2xl font-semibold text-primary"><Cable />同一份知识，继续工作</h2><p className="mt-3 max-w-3xl text-sm leading-7 text-stone-600">生成 Cursor、Claude Code 的只读 MCP 配置，检查宿主通信，再在两个客户端核对同一任务与引用。</p></div><a className={button} href={`#tasks?mode=${route.mode}`}>返回任务工作台</a></header>
    <div className={`rounded-2xl border p-5 text-sm leading-7 ${sample ? "border-amber-200 bg-amber-50 text-amber-950" : "border-stone-200 bg-white text-stone-600"}`}>{sample ? "配置样例 · 示例路径与资料库 ID 需要替换。公开网页不访问本机、不执行 MCP，也没有真实客户端验收记录。" : "本机配置 · 绑定当前宿主与资料库。复制后合并到项目配置，保留已有 mcpServers；此页不会修改客户端设置。"}</div>
    {error && <p role="alert" className="rounded-xl bg-amber-50 p-4 text-sm text-amber-950">{error}</p>}
    <div className="grid gap-6 xl:grid-cols-2">
      <section className="space-y-5 rounded-2xl border border-stone-200 bg-white p-6"><h3 className="text-lg font-semibold text-primary">1. 生成配置</h3>
        {sample ? <div className="space-y-3"><label className="block text-sm text-primary">路径平台<select aria-label="路径平台" className={field} value={platform} onChange={e => { const selected = e.target.value as "mac" | "windows"; setPlatform(selected); setPaths(examplePaths(selected)); }}><option value="mac">macOS</option><option value="windows">Windows</option></select></label>{([["command", "Python 绝对路径"], ["entry", "工作台入口绝对路径"], ["database", "数据库绝对路径"], ["library", "资料库 ID"]] as const).map(([key, label]) => <label key={key} className="block space-y-1 text-sm text-primary">{label}<input aria-label={label} className={field} value={paths[key]} onChange={e => setPaths(p => ({ ...p, [key]: e.target.value }))} /></label>)}{!example && <p role="alert" className="text-sm text-amber-900">路径必须符合所选系统的绝对路径格式，不能含控制字符或 . / .. 路径段；资料库 ID 为 64 位小写十六进制。</p>}</div> : <><button className={button} disabled={busy} onClick={() => void operation(load)}><RefreshCw size={16} />重新读取本机配置</button>{config && <p className="break-all font-mono text-xs text-stone-500">资料库：{config.libraryId}</p>}</>}
        {shown?.clients.map(c => <article key={c.client} className="space-y-3 rounded-xl border border-stone-200 p-4"><h4 className="font-semibold text-primary">{names[c.client]} · {c.filename}</h4><pre className="max-h-72 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-stone-50 p-3 text-xs leading-6 text-stone-600">{JSON.stringify(c.config, null, 2)}</pre><TextExport label={`${names[c.client]} 配置`} content={JSON.stringify(c.config, null, 2) + "\n"} filename={c.client === "cursor" ? "cursor-mcp.json" : "claude-mcp.json"} disabled={busy} /></article>)}
        <p className="text-xs leading-6 text-stone-500">使用工作台运行时，原 knowledge-mcp 命令不提供任务交接工具。Python 模式需要 knowledge-ykforward[api,mcp]==0.1.0。路径中的空格由 JSON 参数数组保留。</p>
      </section>
      <div className="space-y-6"><section className="space-y-4 rounded-2xl border border-stone-200 bg-white p-6"><h3 className="text-lg font-semibold text-primary">2. 宿主 stdio 自检</h3><p className="text-sm leading-7 text-stone-600">启动固定的只读 MCP 子进程，实际初始化、列工具、检索和读取证据。客户端接入需另行验证。</p><label className="block text-sm text-primary">自检查询<input aria-label="自检查询" className={field} maxLength={256} value={query} disabled={sample || busy} onChange={e => { setQuery(e.target.value); setReport(undefined); }} /></label><button className={button} disabled={sample || busy || !config?.mcpAvailable || !query.trim() || (!!route.taskId && !task)} onClick={() => { setReport(undefined); void operation(async signal => { const result = await diagnose(config!, query, preview, signal, route.taskId, route.revision); if (alive.current) setReport(result); }); }}><Play size={16} />运行真实 stdio 自检</button>{!sample && config && !config.mcpAvailable && <p className="text-sm text-amber-900">当前宿主缺少 MCP 依赖，请安装 [api,mcp] 或重新构建运行时。</p>}
        {report && <div role="status" className="space-y-2 rounded-xl bg-stone-50 p-4 text-sm"><p className="font-semibold text-primary">{report.status === "passed" ? "宿主自检通过" : "宿主自检失败"} · AI 客户端使用仍待验证</p><p>检查：{report.checks.join("、")}</p><p>检索命中：{report.hitCount ?? "未确认"}</p>{report.error && <p>错误：{report.error}。检查依赖、数据库权限与任务索引后重新读取。</p>}{report.task && <p className="break-all font-mono text-xs">交接 SHA-256：{report.task.handoffSha256}</p>}</div>}
        <div className="flex flex-wrap gap-2">{toolNames.map(t => <span key={t} className="rounded-lg bg-stone-100 px-2 py-1 font-mono text-xs text-stone-600">{t}</span>)}</div></section>
      <section className="space-y-4 rounded-2xl border border-stone-200 bg-white p-6"><h3 className="text-lg font-semibold text-primary">3. 两个客户端接续</h3><p className="text-sm leading-7 text-stone-600">Cursor 与 Claude Code 的实际使用验收均待验证。{clients ? clients.clients.map(c => `${names[c.client]} 命令${c.installed ? "已发现" : "未发现"}`).join("；") + "。命令检测不能确认客户端登录、授权或实际调用。" : ""}</p>
        <ol className="list-decimal space-y-3 pl-5 text-sm leading-7 text-stone-600"><li>把配置合并到各自项目文件。Cursor 在 MCP 设置启用 knowledge；Claude Code 按项目提示确认 MCP，并用 /mcp 查看状态。</li><li>分别在两个已登录的客户端打开新会话，使用下方接续指令，实际调用交接、检索与证据工具。</li><li>核对相同任务 ID、版本、资料库、文档 checksum 与交接 SHA-256。记录客户端版本、工具调用和结果；发生版本变化就重新保存并重验。</li><li>继续工作时保留已确认决策，提出待办建议。需要更新任务时回到工作台显式保存。</li></ol>
        <TextExport label="接续指令" content={prompt} filename="knowledge-client-handoff.txt" disabled={!task || busy || sample} /><pre className="max-h-60 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-stone-50 p-4 text-xs leading-6 text-stone-600">{prompt}</pre>{task && <details><summary className="cursor-pointer text-sm text-primary">查看已保存任务交接</summary><pre className="max-h-72 overflow-auto whitespace-pre-wrap break-words p-3 text-xs leading-6">{handoffMarkdown(task)}</pre></details>}
        <p className="flex items-center gap-2 text-xs text-stone-500"><CheckCircle2 size={14} />两端完成实际调用并核对结果后，D17 验收才成立。</p></section></div>
    </div>
  </div>;
}
