import { useEffect, useRef, useState } from "react";
import { Archive, Download, HeartPulse } from "lucide-react";
import { desktopApi, type BackupSelection, type VersionInfo } from "./api";
const button = "inline-flex items-center gap-2 rounded-xl border border-stone-200 px-4 py-2 text-sm disabled:opacity-50";

export function MaintenancePanel() {
  const api = desktopApi(), pending = useRef(false);
  const [info, setInfo] = useState<VersionInfo>(), [candidate, setCandidate] = useState<BackupSelection>(), [busy, setBusy] = useState(false), [notice, setNotice] = useState(""), [error, setError] = useState("");
  useEffect(() => { let alive = true; if (api) void api.version().then(v => { if (alive) setInfo(v); }).catch(() => { if (alive) setError("版本信息读取失败。"); }); return () => { alive = false; }; }, [api]);
  if (!api) return null;
  async function run(action: () => Promise<void>) { if (pending.current) return; pending.current = true; setBusy(true); setError(""); setNotice(""); try { await action(); if (api) setInfo(await api.version()); } catch { setError("操作未完成。备份可能损坏、已过期或有其他写入服务运行；请重新选择或导出诊断。恢复失败时会尝试自动回滚，重新检查服务状态后再继续。"); } finally { pending.current = false; setBusy(false); } }
  return <section aria-label="版本、备份与诊断" className="space-y-5 rounded-2xl border border-stone-200 bg-white p-6">
    <div className="flex flex-wrap items-center justify-between gap-3"><h3 className="font-semibold text-primary">版本、备份与诊断</h3><span className="rounded-full bg-stone-100 px-3 py-1 text-xs">{info ? `${info.version} · ${info.platform} / ${info.architecture}` : "读取版本中"}</span></div>
    <p className="text-sm leading-7 text-stone-600">备份包含文档、任务、导入记录及托管原文。备份或恢复期间暂停本工作台服务，完成后恢复原先的运行状态。备份文件包含你的资料，请自行保管。</p>
    <div className="flex flex-wrap gap-3"><button className={button} disabled={busy || !!info?.startupError} onClick={() => void run(async () => { const value = await api.backup(); if (!value.canceled) setNotice("备份已保存，可用于手动升级前的数据保护。"); })}><Download size={16} />导出一致性备份</button><button className={button} disabled={busy || !!info?.startupError} onClick={() => void run(async () => { setCandidate(undefined); const value = await api.inspectBackup(); if (!value.canceled) setCandidate(value); })}><Archive size={16} />选择备份并校验</button><button className={button} disabled={busy} onClick={() => void run(async () => { if (!(await api.diagnostics()).canceled) setNotice("诊断报告已保存，包含服务事件与运行环境检查。"); })}><HeartPulse size={16} />导出诊断报告</button></div>
    {candidate?.report && <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950" role="alert"><strong>备份已校验，等待恢复</strong><p>创建时间：{new Date(candidate.report.createdAt).toLocaleString("zh-CN")} · {candidate.report.counts.documents ?? 0} 个文档版本 · {candidate.report.counts.tasks ?? 0} 个任务 · {candidate.report.counts.jobs ?? 0} 条导入记录</p><p>确认后将以这份备份替换当前资料库及任务。工作台先生成安全恢复点，现有 AI 客户端配置保留。校验结果有效期 5 分钟。</p><div className="flex flex-wrap gap-3"><button className={button} disabled={busy} onClick={() => void run(async () => { const token = candidate.token; setCandidate(undefined); if (!token) throw Error(); await api.restoreBackup(token); setNotice("资料库与任务已恢复。请重新读取打开的资料页面。"); })}>确认恢复当前资料库</button><button className={button} disabled={busy} onClick={() => setCandidate(undefined)}>取消恢复</button></div></div>}
    <details className="space-y-3 text-sm"><summary className="cursor-pointer font-medium text-primary">版本与手动升级</summary><p className="leading-7 text-stone-600">核心包 {info?.coreVersion ?? "0.1.0"} · 数据格式 {info?.dataFormat ?? 1} · {info?.runtime?.frozen ? "内置 Python" : "开发运行时"}。先导出备份，再退出工作台，替换应用并启动新版。保留系统中的应用数据目录，MCP 使用固定入口。</p><p className="leading-7 text-stone-600">首次启动新版会检查数据格式并生成升级前备份；格式不兼容时停止启动。当前 Alpha 采用手动升级，请在发行页确认平台、架构、校验值与签名状态。</p><a className="inline-block underline" href="https://github.com/Ykontheway/knowledge-workbench/releases" target="_blank" rel="noreferrer">查看发行与下载说明</a>{info?.upgradeBackup && <p className="text-emerald-800">本次升级前的恢复点已保存到应用数据目录的 backups 文件夹。</p>}</details>
    {info?.startupError && <p role="alert" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-950">升级或恢复检查未通过，服务已暂停。请保留应用数据与恢复点，导出诊断并参考恢复说明。</p>}
    {(busy || notice) && <p role="status" className="text-sm text-stone-600">{busy ? "正在处理，请等待服务恢复…" : notice}</p>}
    {error && <p role="alert" className="text-sm leading-7 text-amber-950">{error}</p>}
  </section>;
}
