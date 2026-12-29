import { useEffect, useRef, useState } from "react";
import { Copy, Download } from "lucide-react";
import type { ContextData } from "./contracts";
import { contextMarkdown, downloadContext } from "./export";

const button = "inline-flex items-center justify-center gap-2 rounded-xl border border-stone-200 bg-white px-4 py-2.5 text-sm text-primary hover:bg-stone-50 disabled:opacity-50";
export function ContextExport({ data }: { data: ContextData }) {
  const [copying, setCopying] = useState(false), [notice, setNotice] = useState(""), [error, setError] = useState("");
  const generation = useRef(0), pendingTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    generation.current++; clearTimeout(pendingTimer.current); setCopying(false); setNotice(""); setError("");
    return () => { generation.current++; clearTimeout(pendingTimer.current); };
  }, [data]);
  const empty = data.packet.blocks.length === 0;
  function copy() {
    if (copying || empty) return;
    const token = ++generation.current;
    setNotice(""); setError("");
    try {
      const markdown = contextMarkdown(data);
      if (!navigator.clipboard?.writeText) throw Error("clipboard_unavailable");
      setCopying(true);
      // 保持在点击调用栈内执行，保留浏览器剪贴板的用户操作条件。
      const promise = navigator.clipboard.writeText(markdown);
      const failed = () => {
        if (token !== generation.current) return;
        generation.current++; clearTimeout(pendingTimer.current); setCopying(false);
        setError("复制未确认，请下载 Markdown 后使用。也可检查浏览器剪贴板权限后重试。");
      };
      pendingTimer.current = setTimeout(failed, 5000);
      void promise.then(() => {
        if (token !== generation.current) return;
        clearTimeout(pendingTimer.current); setCopying(false); setNotice("已复制 Markdown，可粘贴到 AI 工具中使用。");
      }, failed);
    } catch {
      generation.current++; clearTimeout(pendingTimer.current);
      setCopying(false); setError("此浏览器无法复制，请下载 Markdown 后使用。");
    }
  }
  function download() {
    if (empty) return;
    generation.current++; clearTimeout(pendingTimer.current); setCopying(false);
    try { downloadContext(data); setNotice("已请求下载 Markdown，请在浏览器下载列表中查看。"); setError(""); }
    catch { setError("下载未完成，请重试；也可复制 Markdown。"); }
  }
  return <div aria-label="上下文导出" className="space-y-3 border-t border-stone-200 pt-5">
    <div className="flex flex-wrap gap-3"><button type="button" className={button} disabled={empty || copying} onClick={copy}><Copy size={15} />{copying ? "正在复制…" : "复制 Markdown"}</button><button type="button" className={button} disabled={empty} onClick={download}><Download size={15} />下载 Markdown</button></div>
    <p className="text-xs leading-6 text-stone-500">{empty ? "没有选入证据，暂不可导出。请调整查询或预算后重新生成。" : "复制与下载使用同一份内容，包含完整原文、引用标签、来源和版本。导出的 Markdown 额外包含说明及证据清单，长度会超过上下文预算。"}</p>
    {notice && <p role="status" className="text-sm leading-6 text-emerald-800">{notice}</p>}
    {error && <p role="alert" className="rounded-xl bg-amber-50 p-4 text-sm leading-7 text-amber-900">{error}</p>}
  </div>;
}
