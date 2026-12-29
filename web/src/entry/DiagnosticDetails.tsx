import type { ConnectionReport } from "./connection-types";
import type { CapabilityState } from "./diagnostic-types";

const stateText = { available: "可用", unavailable: "不可用", unknown: "未验证" };
const tone = { available: "bg-emerald-50 text-emerald-700", unavailable: "bg-amber-50 text-amber-800", unknown: "bg-stone-100 text-stone-500" };
function DiagnosticRow({ title, state, detail }: { title: string; state: CapabilityState; detail: string }) {
  return <div className="flex items-start justify-between gap-4 border-b border-stone-100 py-4 last:border-0">
    <div><dt className="text-sm font-medium text-primary">{title}</dt><dd className="mt-1 text-xs leading-5 text-stone-500">{detail}</dd></div>
    <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs ${tone[state]}`}>{stateText[state]}</span>
  </div>;
}
export function DiagnosticDetails({ report, preview }: { report: ConnectionReport | null; preview: boolean }) {
  const runtime = preview ? null : report?.runtime;
  const capabilities = preview ? undefined : report?.capabilities;
  return <section aria-label="运行环境诊断" className="rounded-2xl border border-stone-200 bg-white p-6">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-lg font-semibold text-primary">运行环境诊断</h3><p className="mt-2 text-xs leading-6 text-stone-500">{preview ? "公开样例使用固定数据，不检查访问者电脑。真实环境需在本机运行。" : "接口能力来自本次实际调用；Python 与 FTS5 来自启动时检查，修改运行时后请重启。"}</p></div><span className="rounded-full bg-stone-100 px-3 py-1.5 text-xs text-stone-500">{preview ? "样例体验" : runtime?.frozen ? "内置 Python 小样" : "开发运行时"}</span></div>
    <div className="mt-5 grid gap-6 md:grid-cols-2">
      <dl>
        <DiagnosticRow title="管理读取" state={capabilities?.managementRead ?? "unknown"} detail="检查已授权的管理列表；无数据也可以正常读取。" />
        <DiagnosticRow title="词法检索与上下文" state={capabilities?.lexicalContext ?? "unknown"} detail="执行零字符预算的只读 lexical 检索；不可用时检查服务配置。" />
        <DiagnosticRow title="资料写入与 AI 客户端接入" state="unknown" detail="在后续工单中接入并验收，当前诊断不表示已支持。" />
      </dl>
      <dl>
        <DiagnosticRow title="Python 与服务依赖" state={!runtime ? "unknown" : [runtime.checks.python, runtime.checks.package, runtime.checks.api].every(state => state === "ready") ? "available" : "unavailable"} detail={runtime ? `Python ${runtime.pythonVersion} · ${runtime.platform} / ${runtime.architecture} · Knowledge ${runtime.packageVersion ?? "未安装"}` : "本机通过 dev:local 启动后获得结果；外部服务的运行时未检测。"} />
        <DiagnosticRow title="SQLite FTS5" state={!runtime ? "unknown" : runtime.checks.fts5 === "ready" ? "available" : "unavailable"} detail="在当前 Python 内存库创建全文索引并执行匹配；缺失时换用支持 FTS5 的 Python。" />
        <DiagnosticRow title="MCP 依赖" state={!runtime ? "unknown" : runtime.checks.mcp === "ready" ? "available" : "unavailable"} detail="只检查依赖能否导入；按后续接入要求安装 mcp extra，客户端调用另行验证。" />
      </dl>
    </div>
  </section>;
}
