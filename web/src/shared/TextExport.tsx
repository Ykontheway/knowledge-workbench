import { useEffect, useRef, useState } from "react";
import { Copy, Download } from "lucide-react";
import { desktopApi } from "../desktop/api";
export function TextExport({ content, filename, label, disabled = false }: { content: string; filename: string; label: string; disabled?: boolean }) {
  const [busy, setBusy] = useState(false), [notice, setNotice] = useState("");
  const generation = useRef(0), timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => { generation.current++; clearTimeout(timer.current); setBusy(false); setNotice(""); return () => { generation.current++; clearTimeout(timer.current); }; }, [content, disabled]);
  function copy() {
    if (disabled || busy) return;
    const token = ++generation.current; setNotice("");
    const failed = () => { if (token !== generation.current) return; generation.current++; clearTimeout(timer.current); setBusy(false); setNotice("复制未确认，可下载后使用。"); };
    try {
      const desktop = desktopApi();
      if (!desktop && !navigator.clipboard?.writeText) throw Error();
      const result = desktop ? desktop.copyText(content) : navigator.clipboard.writeText(content); setBusy(true); timer.current = setTimeout(failed, 5000);
      void result.then(() => { if (token !== generation.current) return; clearTimeout(timer.current); setBusy(false); setNotice("已复制，可粘贴使用。"); }, failed);
    } catch { failed(); }
  }
  function download() {
    if (disabled) return;
    generation.current++; clearTimeout(timer.current); setBusy(false); let url: string | undefined;
    const anchor = document.createElement("a");
    try { url = URL.createObjectURL(new Blob([content], { type: "text/plain;charset=utf-8", endings: "transparent" })); anchor.href = url; anchor.download = filename; anchor.hidden = true; document.body.append(anchor); anchor.click(); setNotice("已请求下载，请查看浏览器下载列表。"); }
    catch { setNotice("下载未完成，请重试。"); }
    finally { anchor.remove(); if (url) { const created = url; setTimeout(() => URL.revokeObjectURL(created), 1000); } }
  }
  const button = "inline-flex items-center gap-2 rounded-xl border border-stone-200 bg-white px-4 py-2.5 text-sm text-primary hover:bg-stone-50 disabled:opacity-50";
  return <div aria-label={label} className="space-y-3"><div className="flex flex-wrap gap-3"><button type="button" className={button} disabled={disabled || busy} onClick={copy}><Copy size={15} />复制{label}</button><button type="button" className={button} disabled={disabled} onClick={download}><Download size={15} />下载{label}</button></div>{notice && <p role="status" className="text-sm text-stone-600">{notice}</p>}</div>;
}
