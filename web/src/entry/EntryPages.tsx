import { ArrowUpRight, ClipboardList, CheckCircle2, Database, GitCompare, Layers, PlugZap, RefreshCw, ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";
import { EXPECTED_BACKEND_VERSION, WORKBENCH_VERSION, type ConnectionReport, type ConnectionState } from "./connection-types";
import { useConnection } from "./useConnection";
import { DiagnosticDetails } from "./DiagnosticDetails";
import { ServicePanel } from "../desktop/ServicePanel";
import { MaintenancePanel } from "../desktop/MaintenancePanel";
import { FirstRun } from "./FirstRun";

const copy: Record<ConnectionState, { title: string; description: string }> = {
  ready: { title: "本机服务已连接", description: "服务运行正常，也能读取管理数据。现在可以进入本机只读工作台。" },
  unconfigured: { title: "尚未配置本机连接", description: "使用项目的本机启动命令启动服务后，重新检查连接。你也可以先查看样例。" },
  offline: { title: "暂时无法连接服务", description: "确认本机服务和工作台已启动，再重新检查。样例内容仍可查看。" },
  unauthorized: { title: "服务可达，读取需要授权", description: "请检查启动环境中的访问凭据，重新启动工作台后再检查。" },
  degraded: { title: "服务已启动，管理读取未就绪", description: "请确认已启用只读管理接口，再重新检查连接。" },
  incompatible: { title: "服务版本与工作台不匹配", description: "当前工作台按 knowledge-ykforward 0.1.0 验证，请先使用匹配的服务版本。" },
};

export function EntryPages({ page, preview }: { page: "home" | "connection"; preview: boolean }) {
  const { report, checking, refresh } = useConnection(preview);
  const status = preview
    ? { title: "样例体验，无需连接", description: "使用包内公开合成语料的固定快照和只读回放，个人资料与本机服务不会被访问。" }
    : checking ? { title: "正在检查本机服务", description: "正在确认服务版本与只读管理接口的状态。" }
    : copy[report?.state ?? "unconfigured"];

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      {page === "home" && <FirstRun preview={preview} />}
      {!preview && <ServicePanel />}
      {!preview && page === "connection" && <MaintenancePanel />}
      {preview && <div className="rounded-xl border border-amber-200 bg-amber-50 px-5 py-3 text-xs leading-6 text-amber-900">D13 任务样例支持当前浏览器编辑与重置。知识检索、证据和版本使用固定公开语料；真实任务文件与索引需在本机体验。</div>}
      {page === "home" ? (
        <>
          <section className="grid gap-8 rounded-3xl border border-stone-200 bg-white p-6 shadow-sm md:grid-cols-5 md:p-10">
            <div className="space-y-5 md:col-span-3">
              <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-stone-500">
                <span className="h-2 w-2 rounded-full bg-accent" /> KNOWLEDGE WORKBENCH
              </div>
              <h2 className="text-3xl font-semibold leading-tight tracking-tight text-primary sm:text-4xl">找到原文，<br />核对版本。</h2>
              <p className="max-w-lg text-sm leading-7 text-stone-600">先在样例里搜一段话，看看它出自哪篇文档。要查自己的文件，请连接本机资料库。</p>
              <div className="flex flex-wrap gap-3">
                <a href="#library?mode=sample" className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-medium text-white transition hover:bg-slate-700">浏览样例资料库 <ArrowUpRight size={16} /></a>
                <a href="#tasks?mode=sample" className="inline-flex items-center gap-2 rounded-xl border border-stone-200 px-5 py-3 text-sm font-medium text-primary transition hover:bg-stone-50">体验任务工作台 <ArrowUpRight size={16} /></a>
                <a href="#context?mode=sample" className="inline-flex items-center gap-2 rounded-xl border border-stone-200 px-5 py-3 text-sm font-medium text-primary transition hover:bg-stone-50">体验上下文预览 <ArrowUpRight size={16} /></a>
                <a href="#search?mode=sample" className="inline-flex items-center gap-2 rounded-xl border border-stone-200 px-5 py-3 text-sm font-medium text-primary transition hover:bg-stone-50">体验样例检索 <ArrowUpRight size={16} /></a>
                <a href="#connection" className="inline-flex items-center gap-2 rounded-xl border border-stone-200 px-5 py-3 text-sm font-medium text-primary transition hover:bg-stone-50">{preview ? "了解本机连接" : "检查本机连接"} <PlugZap size={16} /></a>
              </div>
              <p className="text-xs leading-5 text-stone-500">样例内容有明确版本，可以追溯；本机能力以实际服务状态为准。</p>
            </div>
            <div className="flex flex-col justify-center rounded-2xl bg-bg-paper p-6 md:col-span-2">
              <div className="flex items-center justify-between border-b border-stone-300 pb-4"><span className="text-xs font-semibold tracking-widest text-stone-500">一份知识的线索</span><Layers size={20} className="text-accent" /></div>
              {[
                ["01", "原文", "找到信息最初的出处"],
                ["02", "证据", "让每条引用可以核对"],
                ["03", "版本", "知道变化发生在哪里"],
              ].map(([number, title, note]) => (
                <div key={number} className="flex items-center gap-4 border-b border-stone-200 py-4 last:border-0">
                  <span className="font-mono text-xs text-stone-400">{number}</span><div><div className="text-sm font-semibold text-primary">{title}</div><div className="mt-1 text-xs text-stone-500">{note}</div></div>
                </div>
              ))}
            </div>
          </section>
          <section aria-label="工作台快捷入口">
            <div className="mb-4 flex items-end justify-between"><h3 className="text-lg font-semibold text-primary">选择你的起点</h3><span className="text-xs text-stone-500">继承包内工作台能力</span></div>
            <div className="grid gap-4 sm:grid-cols-3">
              <EntryCard href="#library?mode=sample" icon={<Database size={21} />} title="浏览知识样例" description="查看来源、文档版本与对应样例原文。" label="资料库浏览" />
              <EntryCard href="#tasks?mode=sample" icon={<ClipboardList size={21} />} title="继续工作任务" description="编辑、保存任务和状态，随时恢复公开样例。" label="当前浏览器" />
              <EntryCard href="#diff" icon={<GitCompare size={21} />} title="对照版本变化" description="对比两次版本，查看内容增加与修改。" label="固定版本对照" />
            </div>
          </section>
        </>
      ) : (
        <section className="space-y-3"><div className="text-xs font-semibold tracking-widest text-stone-500">LOCAL CONNECTION</div><h2 className="text-3xl font-semibold tracking-tight text-primary">连接你的本机资料库</h2><p className="max-w-2xl text-sm leading-7 text-stone-600">连接状态来自实际检查。样例内容与个人资料库分开，你可以随时返回样例工作台。</p></section>
      )}

      <section aria-label="服务连接状态" className="rounded-2xl border border-stone-200 bg-white p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex gap-4">
            <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${preview || report?.state === "ready" ? "bg-emerald-50 text-emerald-700" : "bg-stone-100 text-stone-500"}`}>{checking ? <RefreshCw size={20} className="animate-spin" /> : preview ? <ShieldCheck size={20} /> : <PlugZap size={20} />}</div>
            <div role="status" aria-live="polite"><h3 className="text-base font-semibold text-primary">{status.title}</h3><p className="mt-2 max-w-2xl text-sm leading-6 text-stone-600">{status.description}</p></div>
          </div>
          {!preview && <button type="button" disabled={checking} onClick={() => void refresh()} className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-stone-200 px-4 py-2.5 text-sm text-primary transition hover:bg-stone-50 disabled:cursor-wait disabled:opacity-60"><RefreshCw size={15} />{checking ? "检查中" : "重新检查"}</button>}
        </div>
        {!preview && report && <ConnectionDetails report={report} />}
        {!preview && report?.state === "ready" && !checking && <a href="#lifecycle/jobs" className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-emerald-700">进入本机只读工作台 <ArrowUpRight size={16} /></a>}
        {!preview && report?.state === "ready" && !checking && <a href="#library?mode=live" className="ml-5 mt-5 inline-flex items-center gap-2 text-sm font-semibold text-emerald-700">浏览本机资料库 <ArrowUpRight size={16} /></a>}
        {!preview && report?.state === "ready" && !checking && <a href="#search?mode=live" className="ml-5 mt-5 inline-flex items-center gap-2 text-sm font-semibold text-emerald-700">检索本机知识 <ArrowUpRight size={16} /></a>}
        {page === "connection" && <div className="mt-6 border-t border-stone-100 pt-5"><p className="text-sm leading-6 text-stone-600">本机运行方法见项目 README；桌面版可管理服务与选择文件。AI 工具使用说明见工具接入页。</p><a href="#tools?mode=sample" className="mt-3 inline-flex items-center gap-2 text-sm font-medium text-primary">桌面与 AI 工具接入向导 <ArrowUpRight size={15} /></a><a href="#replay/guide" className="ml-5 mt-3 inline-flex items-center gap-2 text-sm font-medium text-primary">先探索只读样例 <ArrowUpRight size={15} /></a></div>}
      </section>
      {page === "connection" && <DiagnosticDetails report={report} preview={preview} />}
      <footer className="flex flex-wrap justify-between gap-3 border-t border-stone-200 pt-5 text-xs text-stone-500"><span>工作台 {WORKBENCH_VERSION} · knowledge-ykforward {EXPECTED_BACKEND_VERSION}</span><span className="inline-flex items-center gap-1.5"><CheckCircle2 size={13} />{preview ? "样例模式 · 个人资料保留在本机" : "只读连接 · 以检查结果为准"}</span></footer>
    </div>
  );
}

function ConnectionDetails({ report }: { report: ConnectionReport }) {
  return <dl className="mt-5 grid gap-4 border-t border-stone-100 pt-5 text-xs sm:grid-cols-3">
    <div><dt className="text-stone-500">服务地址</dt><dd className="mt-1 break-all font-mono text-primary">{report.serviceOrigin ?? "未配置"}</dd></div>
    <div><dt className="text-stone-500">服务版本</dt><dd className="mt-1 font-mono text-primary">{report.backendVersion ?? "未获取"}</dd></div>
    <div><dt className="text-stone-500">最近检查</dt><dd className="mt-1 text-primary">{new Date(report.checkedAt).toLocaleTimeString("zh-CN", { hour12: false })}</dd></div>
  </dl>;
}

function EntryCard({ href, icon, title, description, label }: { href: string; icon: ReactNode; title: string; description: string; label: string }) {
  return <a href={href} className="group flex flex-col rounded-2xl border border-stone-200 bg-white p-5 shadow-sm transition hover:border-accent hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent">
    <div className="flex items-center justify-between text-accent">{icon}<ArrowUpRight size={16} className="text-stone-400 transition group-hover:text-primary" /></div>
    <h3 className="mt-5 text-base font-semibold text-primary">{title}</h3><p className="mt-2 flex-1 text-sm leading-6 text-stone-600">{description}</p><span className="mt-5 self-start rounded-full bg-stone-100 px-2.5 py-1 text-xs text-stone-500">{label}</span>
  </a>;
}
