import { useState } from "react";
import { WORKBENCH_VERSION } from "./connection-types";
const key = `knowledge-welcome:${WORKBENCH_VERSION}`;
export function FirstRun({ preview }: { preview: boolean }) {
  const [open, setOpen] = useState(() => { try { return localStorage.getItem(key) !== "seen"; } catch { return true; } });
  if (!open) return <button className="text-sm text-stone-600 underline" onClick={() => setOpen(true)}>重新打开使用引导</button>;
  return <section aria-label="首次使用引导" className="space-y-5 rounded-3xl border border-stone-200 bg-bg-paper p-6 sm:p-8">
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-semibold text-primary">从样例到你的资料库</h2><span className="rounded-full bg-white px-3 py-1 text-xs">Alpha · {WORKBENCH_VERSION}</span></div>
    <p className="text-sm leading-7 text-stone-600">先在样例里搜一段话，看看它出自哪篇文档、哪个版本。也可以打开一项任务，看看交接时该带上哪些资料。要用自己的文件，请在桌面工作台导入，再把带引用的内容交给 AI 工具。</p>
    <ol className="grid gap-4 md:grid-cols-3">{[["1. 找到证据", "浏览样例，检索并核对原文与版本。", "#search?mode=sample", "体验样例检索"], ["2. 继续任务", "编辑公开任务，预览可复制的交接内容。", "#tasks?mode=sample", "体验任务交接"], ["3. 连接 AI 工具", preview ? "了解桌面与 MCP 配置方法。个人资料需在本机使用。" : "检查本机连接，启用本次写入，再导入文件并配置 MCP。", preview ? "#tools?mode=sample" : "#connection", preview ? "了解工具接入" : "准备本机资料库"]].map(([title, text, href, label]) => <li key={title} className="space-y-3 rounded-2xl bg-white p-5"><h3 className="font-semibold text-primary">{title}</h3><p className="text-sm leading-6 text-stone-600">{text}</p><a className="inline-block text-sm font-medium text-primary underline" href={href}>{label}</a></li>)}</ol>
    <p className="text-xs leading-6 text-stone-500">公开预览用的是模拟资料，你对样例任务的修改只保存在当前浏览器。桌面版按平台分别验证，下载前请核对安装包的处理器架构和签名状态。</p>
    <button className="rounded-xl border border-stone-300 px-4 py-2 text-sm" onClick={() => { try { localStorage.setItem(key, "seen"); } catch { /* Storage may be unavailable. */ } setOpen(false); }}>我已了解，进入工作台</button>
  </section>;
}
