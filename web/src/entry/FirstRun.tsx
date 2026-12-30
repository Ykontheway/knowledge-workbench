import { useState } from "react";
import { WORKBENCH_VERSION } from "./connection-types";
const key = `knowledge-welcome:${WORKBENCH_VERSION}`;
export function FirstRun({ preview }: { preview: boolean }) {
  const [open, setOpen] = useState(() => { try { return localStorage.getItem(key) !== "seen"; } catch { return true; } });
  if (!open) return <button className="text-sm text-stone-600 underline" onClick={() => setOpen(true)}>重新打开使用引导</button>;
  return <section aria-label="首次使用引导" className="space-y-5 rounded-3xl border border-stone-200 bg-bg-paper p-6 sm:p-8">
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-semibold text-primary">三步了解 Knowledge Workbench</h2><span className="rounded-full bg-white px-3 py-1 text-xs">Alpha · {WORKBENCH_VERSION}</span></div>
    <p className="text-sm leading-7 text-stone-600">先搜索样例文档，查看原文和版本；也可以打开示例任务，了解交接时需要整理哪些内容。导入自己的文件和配置 AI 工具，需要在本机模式操作。</p>
    <ol className="grid gap-4 md:grid-cols-3">{[["1. 搜索并核对", "用关键词搜索样例，打开证据和对应原文。", "#search?mode=sample", "试试搜索"], ["2. 整理任务交接", "编辑示例任务，预览可以复制给其他人的交接内容。", "#tasks?mode=sample", "查看任务"], ["3. 接入 AI 工具", preview ? "了解 MCP 配置方法；读取个人资料库需要使用本机模式。" : "连接本机服务，授权本次导入，再选择文件并生成 MCP 配置。", preview ? "#tools?mode=sample" : "#connection", preview ? "查看接入方法" : "连接本机资料库"]].map(([title, text, href, label]) => <li key={title} className="space-y-3 rounded-2xl bg-white p-5"><h3 className="font-semibold text-primary">{title}</h3><p className="text-sm leading-6 text-stone-600">{text}</p><a className="inline-block text-sm font-medium text-primary underline" href={href}>{label}</a></li>)}</ol>
    <p className="text-xs leading-6 text-stone-500">公开预览使用模拟资料，对示例任务的修改只保存在当前浏览器。桌面安装包按平台分别验证，下载前请确认处理器架构和签名状态。</p>
    <button className="rounded-xl border border-stone-300 px-4 py-2 text-sm" onClick={() => { try { localStorage.setItem(key, "seen"); } catch { /* Storage may be unavailable. */ } setOpen(false); }}>我已了解，进入工作台</button>
  </section>;
}
