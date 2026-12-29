import { useEffect, useRef, useState } from "react";
import { FileText, Upload, CheckCircle2, RefreshCw, ArrowUpRight } from "lucide-react";
import { libraryHash } from "../library/route";
import { importCapability, sampleCapability, sampleFilenames, sampleResult, validateFile, importError } from "./client";
import type { ImportCapability, ImportResult } from "./contracts";
import type { ImportRoute } from "./route";
import { createJob, readJob, retryJob, jobPage, jobReason, sampleFailedJob, type ImportJob, type ImportPolicy } from "./jobs-client";
import { ImportHistory } from "./ImportHistory";
import { NativeImport } from "../desktop/NativeImport";

const button = "inline-flex items-center justify-center gap-2 rounded-xl border border-stone-200 bg-white px-4 py-2.5 text-sm text-primary transition hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-50";
export function ImportPage({ route, preview }: { route: ImportRoute; preview: boolean }) {
  if (route.kind === "invalid" || (preview && route.mode === "live")) return <div role="alert" className="rounded-2xl bg-amber-50 p-6">此导入入口不可用。<a href="#import?mode=sample" className="ml-3 underline">查看样例演示</a></div>;
  return <Importer key={`${route.mode}:${preview}`} mode={route.mode} preview={preview} />;
}
function Importer({ mode, preview }: { mode: "sample" | "live"; preview: boolean }) {
  const sample = mode === "sample";
  const [capability, setCapability] = useState<ImportCapability>();
  const [file, setFile] = useState<File>();
  const [sampleName, setSampleName] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<ImportResult>();
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [policy, setPolicy] = useState<ImportPolicy>("version");
  const [items, setItems] = useState<ImportJob[]>(sample ? [sampleFailedJob()] : []);
  const [total, setTotal] = useState(sample ? 1 : 0);
  const [currentJob, setCurrentJob] = useState<ImportJob>();
  const [historyRevision, setHistoryRevision] = useState(0);
  const [historyError, setHistoryError] = useState("");
  const identifier = useRef("");
  const alive = useRef(true), request = useRef<AbortController | undefined>(undefined);
  useEffect(() => { alive.current = true; return () => { alive.current = false; request.current?.abort(); }; }, []);
  useEffect(() => {
    const controller = new AbortController(); let disposed = false;
    setCapability(undefined); setError(""); setResult(undefined);
    const timer = setTimeout(() => controller.abort(), 10_000);
    const promise = sample ? Promise.resolve(sampleCapability()) : importCapability(preview, controller.signal);
    void promise.then(value => { if (!disposed) setCapability(value); }).catch(error => { if (!disposed) setError(importError(error)); }).finally(() => clearTimeout(timer));
    return () => { disposed = true; clearTimeout(timer); controller.abort(); };
  }, [sample, preview, revision]);
  useEffect(() => {
    if (sample || !capability) return;
    let disposed = false, pending = false;
    let controller: AbortController | undefined;
    async function refresh() {
      if (pending || disposed) return;
      pending = true; controller = new AbortController();
      const timeout = setTimeout(() => controller?.abort(), 10_000);
      try {
        const data = await jobPage(capability!, preview, controller.signal);
        if (!disposed) { setItems(data.items); setTotal(data.total); setHistoryError(""); }
      } catch { if (!disposed) setHistoryError("导入记录读取失败，请刷新；旧记录暂不提供重试。请使用 D5 工作台运行时。"); }
      finally { clearTimeout(timeout); pending = false; }
    }
    void refresh();
    const interval = busy ? setInterval(() => void refresh(), 1000) : undefined;
    return () => { disposed = true; controller?.abort(); clearInterval(interval); };
  }, [sample, capability?.library.id, preview, busy, historyRevision]);
  function acceptJob(job: ImportJob) {
    setCurrentJob(job); setResult(job.result ?? undefined); setError(jobReason(job));
    setItems(previous => [job, ...previous.filter(value => value.id !== job.id)].slice(0, 10));
    setHistoryRevision(value => value + 1);
    if (job.result && capability) setCapability({ ...capability, library: job.result.library });
    if (!sample) void importCapability(preview, AbortSignal.timeout(10_000)).then(value => {
      if (alive.current) setCapability(value);
    }).catch(() => { /* 结果记录保留处理时点的数量，重新检查可刷新当前资料库。 */ });
  }
  function selectFile(value?: File) {
    setResult(undefined); setCurrentJob(undefined); setError(""); setFile(undefined); identifier.current = "";
    if (!value) return;
    try { validateFile(value); setFile(value); } catch (error) { setError(importError(error)); }
  }
  async function submit() {
    if (busy || !capability || (!sample && !file) || (sample && !sampleName)) return;
    setBusy(true); setError(""); setResult(undefined);
    const controller = new AbortController(); request.current = controller;
    const timer = setTimeout(() => controller.abort(), 50_000);
    try {
      if (sample) {
        const value = sampleResult(sampleName);
        if (alive.current) { setResult(value); setCapability({ ...capability, library: value.library }); }
      } else {
        identifier.current ||= crypto.randomUUID();
        const job = await createJob(file!, policy, identifier.current, capability, preview, controller.signal);
        if (alive.current) acceptJob(job);
      }
    } catch (error) { if (alive.current) setError(importError(error)); }
    finally { clearTimeout(timer); if (alive.current) setBusy(false); }
  }
  async function retryOne(job: ImportJob) {
    if (busy || !capability || !job.retryable || historyError) return;
    setBusy(true); setError("");
    const controller = new AbortController(); request.current = controller;
    const timeout = setTimeout(() => controller.abort(), 50_000);
    try {
      if (sample) {
        setItems(previous => previous.map(value => value.id === job.id ? { ...value, status: "processing", retryable: false } : value));
        await new Promise(resolve => setTimeout(resolve, 250));
        if (alive.current) acceptJob({ ...job, status: "completed", attempts: job.attempts + 1, error: null, retryable: false, result: sampleResult(job.filename) });
      } else {
        const value = await retryJob(job, capability, preview, controller.signal);
        if (alive.current) acceptJob(value);
      }
    } catch (error) { if (alive.current) setError(importError(error)); }
    finally { clearTimeout(timeout); if (alive.current) setBusy(false); }
  }
  async function queryCurrent() {
    if (!identifier.current || !capability || busy) return;
    setBusy(true);
    const controller = new AbortController(); request.current = controller;
    const timeout = setTimeout(() => controller.abort(), 10_000);
    try { const value = await readJob(identifier.current, capability, preview, controller.signal); if (alive.current) acceptJob(value); }
    catch (error) { if (alive.current) setError(importError(error)); }
    finally { clearTimeout(timeout); if (alive.current) setBusy(false); }
  }
  const name = sample ? sampleName : file?.name;
  return <div className="mx-auto max-w-5xl space-y-6">
    <section className="space-y-5 rounded-3xl border border-stone-200 bg-white p-6 sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4"><div><div className="mb-2 text-xs font-semibold tracking-widest text-stone-500">KNOWLEDGE IMPORT</div><h2 className="text-3xl font-semibold tracking-tight text-primary">导入一份资料</h2></div><span className={`rounded-full px-3 py-1.5 text-xs ${sample ? "bg-blue-50 text-blue-800" : "bg-amber-50 text-amber-900"}`}>{sample ? "公开样例 · 导入演示" : "本机资料 · 单文件导入"}</span></div>
      <p className="max-w-3xl text-sm leading-7 text-stone-600">{sample ? "选择包内固定样例，查看对应的已保存版本与知识单元。演示只读取公开快照，不上传个人文件。" : "选择 Markdown 或 TXT 文件，保存原文副本并生成可追溯的知识单元。首版支持 UTF-8 文本，单个文件最大 1 MiB。"}</p>
      <div className="flex flex-wrap gap-3"><a href="#import?mode=sample" aria-current={sample ? "page" : undefined} className={button}>样例演示</a>{!preview && <a href="#import?mode=live" aria-current={!sample ? "page" : undefined} className={button}>本机导入</a>}<a href={libraryHash({ mode })} className={button}>浏览资料库</a></div>
      {capability && <div aria-label="导入目标资料库" className="rounded-2xl bg-bg-paper p-5 text-sm"><div className="flex flex-wrap justify-between gap-3"><strong className="text-primary">{capability.library.label}</strong><span className="text-stone-500">{capability.library.sourceCount} 个来源 · {capability.library.documentCount} 个文档版本</span></div><p className="mt-3 break-all font-mono text-xs text-stone-500">{capability.library.databasePath ?? "包内公开合成语料"}</p><p className="mt-2 text-xs text-stone-500">资料库标识：{capability.library.id.slice(0, 24)}</p></div>}
    </section>
    <section className="space-y-5 rounded-2xl border border-stone-200 bg-white p-6 sm:p-8" aria-label="文件导入">
      {!sample && <NativeImport disabled={busy || !capability?.enabled} onFile={selectFile} />}
      {!capability && !error && <p role="status" className="text-sm text-stone-500">正在检查导入服务…</p>}
      {!sample && capability && !capability.enabled && <div className="rounded-xl bg-amber-50 p-4 text-sm leading-6 text-amber-900">此服务尚未开启文件导入。请按 README 使用带导入权限的启动方式，然后重新检查。</div>}
      {sample ? <div className="space-y-3"><h3 className="font-semibold text-primary">选择公开样例</h3><div className="flex flex-wrap gap-3">{sampleFilenames.map(filename => <button key={filename} disabled={busy} className={button} onClick={() => { setSampleName(filename); setResult(undefined); setError(""); }}><FileText size={16} />{filename}</button>)}</div></div> : <label className="block space-y-3"><span className="font-semibold text-primary">选择文件</span><input type="file" aria-label="选择 Markdown 或 TXT 文件" accept=".md,.markdown,.txt" disabled={busy || !capability?.enabled} onChange={event => { selectFile(event.target.files?.[0]); event.target.value = ""; }} className="block w-full rounded-2xl border border-dashed border-stone-300 bg-stone-50 p-5 text-sm text-stone-600 file:mr-4 file:rounded-lg file:border-0 file:bg-primary file:px-4 file:py-2 file:text-white disabled:opacity-50" /></label>}
      {!sample && <label className="block space-y-2 text-sm"><span className="font-semibold text-primary">重复导入策略</span><select aria-label="重复导入策略" disabled={busy} value={policy} onChange={event => { setPolicy(event.target.value as ImportPolicy); identifier.current = ""; setResult(undefined); setCurrentJob(undefined); }} className="block rounded-xl border border-stone-200 bg-white px-4 py-3"><option value="version">保留版本：同内容复用，内容变化创建版本</option><option value="skip">同名跳过：已有来源时保留现有内容</option></select><p className="text-xs leading-6 text-stone-500">来源按工作台托管文件名区分。不同文件名可以创建不同来源；选择旧内容可能恢复旧版本。</p></label>}
      {name && <div aria-label="已选文件" className="flex items-start gap-3 rounded-xl bg-stone-50 p-4 text-sm"><FileText size={20} className="shrink-0 text-accent" /><div className="min-w-0"><div className="break-all font-medium text-primary">{name}</div><div className="mt-1 text-xs text-stone-500">{name.toLowerCase().endsWith(".txt") ? "TXT 文本" : "Markdown"}{file ? ` · ${file.size.toLocaleString()} 字节` : " · 固定公开样例"}</div></div></div>}
      <div className="flex flex-wrap items-center gap-3"><button disabled={busy || !capability || !name || (!sample && !capability.enabled)} onClick={() => void submit()} className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-medium text-white transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50">{busy ? <RefreshCw size={16} className="animate-spin" /> : <Upload size={16} />}{busy ? sample ? "正在演示处理…" : "正在上传并导入…" : sample ? "查看样例导入结果" : "开始导入"}</button>{!sample && <button disabled={busy} className={button} onClick={() => setRevision(v => v + 1)}>重新检查</button>}</div>
      {!sample && identifier.current && <button disabled={busy} onClick={() => void queryCurrent()} className={button}>查询本次任务</button>}
      {busy && <p role="status" className="text-sm text-stone-500">{sample ? "正在演示状态切换，结果来自固定公开快照。" : "正在处理所选文件，结果将由本机服务返回。"}</p>}
      {error && <div role="alert" className="space-y-3 rounded-xl bg-amber-50 p-5 text-sm leading-6 text-amber-900"><p>{error}</p><a href={libraryHash({ mode })} className="inline-flex items-center gap-1 underline">查看资料库核对 <ArrowUpRight size={14} /></a></div>}
    </section>
    {result && <section aria-label="导入结果" className="space-y-5 rounded-2xl border border-emerald-200 bg-white p-6 sm:p-8"><div className="flex items-center gap-3"><CheckCircle2 size={24} className="text-emerald-700" /><h3 className="text-xl font-semibold text-primary">{sample ? "样例结果 · 已保存版本" : currentJob?.status === "skipped" ? "同名文件已跳过" : result.document.reverted ? "已恢复已保存版本" : result.document.created ? "文件导入完成" : "已读取已有版本"}</h3></div><p role="status" className="text-sm leading-6 text-stone-600">{sample ? "以下内容来自固定公开快照。" : "导入结果已由服务确认，资料库数量已更新。"}共 {result.document.unitCount} 个知识单元。</p><dl className="grid gap-4 text-xs sm:grid-cols-2"><div><dt className="text-stone-500">文档 ID</dt><dd className="mt-2 break-all font-mono text-primary">{result.document.id}</dd></div><div><dt className="text-stone-500">SHA-256</dt><dd className="mt-2 break-all font-mono text-primary">{result.document.checksum}</dd></div></dl><a href={libraryHash({ mode, resource: "documents", sourceId: result.document.sourceId })} className={button}>查看此来源的文档版本 <ArrowUpRight size={16} /></a></section>}
    {historyError && <p role="alert" className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">{historyError}</p>}
    <ImportHistory items={items} total={total} sample={sample} busy={busy} enabled={sample || (!!capability?.enabled && !historyError)} onRetry={job => void retryOne(job)} onRead={() => { if (sample) { setItems([sampleFailedJob()]); setResult(undefined); setCurrentJob(undefined); setError(""); } else setHistoryRevision(value => value + 1); }} />
  </div>;
}
