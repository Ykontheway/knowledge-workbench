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
      {preview && <div className="rounded-xl border border-amber-200 bg-amber-50 px-5 py-3 text-xs leading-6 text-amber-900">这里的任务只保存在当前浏览器，可以编辑或重置。检索、证据和版本页使用固定公开语料；导入自己的文件和建立索引需要切换到本机模式。</div>}
      {page === "home" ? (
        <>
          <section className="grid gap-8 rounded-3xl border border-stone-200 bg-white p-6 shadow-sm md:grid-cols-5 md:p-10">
            <div className="space-y-5 md:col-span-3">
              <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-stone-500">
                <span className="h-2 w-2 rounded-full bg-accent" /> KNOWLEDGE WORKBENCH
              </div>
              <h2 className="text-3xl font-semibold leading-tight tracking-tight text-primary sm:text-4xl">先找到原文，<br />再核对版本。</h2>
              <p className="max-w-lg text-sm leading-7 text-stone-600">先用公开样例体验搜索、证据和版本对比；准备好后，再连接本机资料库，导入自己的文件。</p>
              <div className="flex flex-wrap gap-3">
                <a href="#library?mode=sample" className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-medium text-white transition hover:bg-slate-700">浏览样例资料库 <ArrowUpRight size={16} /></a>
                <a href="#tasks?mode=sample" className="inline-flex items-center gap-2 rounded-xl border border-stone-200 px-5 py-3 text-sm font-medium text-primary transition hover:bg-stone-50">看看任务交接 <ArrowUpRight size={16} /></a>
                <a href="#context?mode=sample" className="inline-flex items-center gap-2 rounded-xl border border-stone-200 px-5 py-3 text-sm font-medium text-primary transition hover:bg-stone-50">生成引用上下文 <ArrowUpRight size={16} /></a>
                <a href="#search?mode=sample" className="inline-flex items-center gap-2 rounded-xl border border-stone-200 px-5 py-3 text-sm font-medium text-primary transition hover:bg-stone-50">试试样例搜索 <ArrowUpRight size={16} /></a>
                <a href="#connection" className="inline-flex items-center gap-2 rounded-xl border border-stone-200 px-5 py-3 text-sm font-medium text-primary transition hover:bg-stone-50">{preview ? "了解本机连接" : "检查本机连接"} <PlugZap size={16} /></a>
              </div>
              <p className="text-xs leading-5 text-stone-500">样例数据固定，并保留对应版本；本机功能以当前服务状态为准。</p>
            </div>
            <div className="flex flex-col justify-center rounded-2xl bg-bg-paper p-6 md:col-span-2">
              <div className="flex items-center justify-between border-b border-stone-300 pb-4"><span className="text-xs font-semibold tracking-widest text-stone-500">搜索结果包含什么</span><Layers size={20} className="text-accent" /></div>
              {[
                ["01", "原文", "查看内容最初来自哪篇文档"],
                ["02", "证据", "用引用核对具体段落"],
                ["03", "版本", "比较文档更新前后的差异"],
              ].map(([number, title, note]) => (
                <div key={number} className="flex items-center gap-4 border-b border-stone-200 py-4 last:border-0">
                  <span className="font-mono text-xs text-stone-400">{number}</span><div><div className="text-sm font-semibold text-primary">{title}</div><div className="mt-1 text-xs text-stone-500">{note}</div></div>
                </div>
              ))}
            </div>
          </section>
          <section aria-label="工作台快捷入口">
            <div className="mb-4 flex items-end justify-between"><h3 className="text-lg font-semibold text-primary">从一个场景开始</h3><span className="text-xs text-stone-500">也可以先使用样例数据</span></div>
            <div className="grid gap-4 sm:grid-cols-3">
              <EntryCard href="#library?mode=sample" icon={<Database size={21} />} title="浏览样例资料" description="查看文档来源、历史版本和对应原文。" label="公开样例" />
              <EntryCard href="#tasks?mode=sample" icon={<ClipboardList size={21} />} title="整理一项任务" description="记录结论和待办，生成可复制的交接内容。" label="保存在当前浏览器" />
              <EntryCard href="#diff" icon={<GitCompare size={21} />} title="比较版本差异" description="选择两个版本，查看新增、删除和修改的内容。" label="固定数据" />
            </div>
          </section>
        </>
      ) : (
        <section className="space-y-3"><div className="text-xs font-semibold tracking-widest text-stone-500">LOCAL CONNECTION</div><h2 className="text-3xl font-semibold tracking-tight text-primary">连接本机资料库</h2><p className="max-w-2xl text-sm leading-7 text-stone-600">连接结果来自实时检查。样例数据和个人资料库相互独立，随时可以切回样例。</p></section>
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
        {page === "connection" && <div className="mt-6 border-t border-stone-100 pt-5"><p className="text-sm leading-6 text-stone-600">启动本机服务的方法见项目 README；桌面版可以直接管理服务和选择文件。AI 客户端配置见工具接入页。</p><a href="#tools?mode=sample" className="mt-3 inline-flex items-center gap-2 text-sm font-medium text-primary">查看桌面和 AI 接入指南 <ArrowUpRight size={15} /></a><a href="#replay/guide" className="ml-5 mt-3 inline-flex items-center gap-2 text-sm font-medium text-primary">先浏览只读样例 <ArrowUpRight size={15} /></a></div>}
      </section>
      {page === "connection" && <DiagnosticDetails report={report} preview={preview} />}
      <footer className="flex flex-wrap justify-between gap-3 border-t border-stone-200 pt-5 text-xs text-stone-500"><span>工作台 {WORKBENCH_VERSION} · knowledge-ykforward {EXPECTED_BACKEND_VERSION}</span><span className="inline-flex items-center gap-1.5"><CheckCircle2 size={13} />{preview ? "样例模式 · 任务数据仅保存在当前浏览器" : "只读连接 · 以实际检查结果为准"}</span></footer>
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
