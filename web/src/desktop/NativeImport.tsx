import { useEffect, useRef, useState } from "react";
import { FolderOpen, FilePlus } from "lucide-react";
import { desktopApi, type Selection } from "./api";
const button = "inline-flex items-center gap-2 rounded-xl border border-stone-200 bg-white px-4 py-2 text-sm disabled:opacity-50";
export function NativeImport({ disabled, onFile }: { disabled: boolean; onFile(file: File): void }) {
  const api = desktopApi(), alive = useRef(true), pending = useRef(false);
  const [selection, setSelection] = useState<Selection>(), [recent, setRecent] = useState<{ token: string; name: string }[]>([]), [busy, setBusy] = useState(false), [error, setError] = useState("");
  useEffect(() => { alive.current = true; if (api) void api.recent().then(value => { if (alive.current) setRecent(value); }).catch(() => {}); return () => { alive.current = false; }; }, [api]);
  if (!api) return null;
  async function run(operation: () => Promise<void>) {
    if (disabled || pending.current) return; pending.current = true; setBusy(true); setError("");
    try { await operation(); } catch { if (alive.current) setError("文件选择或读取未完成，请重新选择；文件需为非空 Markdown/TXT，每个不超过 1 MiB。"); } finally { pending.current = false; if (alive.current) setBusy(false); }
  }
  async function accept(value: Selection) { if (value.canceled || !alive.current) return; setSelection(value); const items = await api!.recent(); if (alive.current) setRecent(items); }
  return <div className="space-y-4 rounded-2xl border border-dashed border-stone-300 bg-stone-50 p-5" aria-label="原生文件导入" onDragOver={event => { event.preventDefault(); }} onDrop={event => { event.preventDefault(); if (disabled || busy) return; const files = Array.from(event.dataTransfer.files); void run(async () => accept(await api!.drop(files))); }}>
    <div className="flex flex-wrap gap-3"><button type="button" className={button} disabled={disabled || busy} onClick={() => void run(async () => accept(await api!.select("files")))}><FilePlus size={16} />原生选择文件</button><button type="button" className={button} disabled={disabled || busy} onClick={() => void run(async () => accept(await api!.select("directory")))}><FolderOpen size={16} />原生选择目录</button></div>
    <p className="text-xs leading-6 text-stone-500">也可拖入本机文件或目录。目录读取第一层，最多 100 个文件，跳过子目录、链接及同名文件。选择后逐项载入，再点击“导入文件”。</p>
    {recent.length > 0 && <div className="flex flex-wrap items-center gap-2 text-xs"><span>最近目录：</span>{recent.map(item => <button className={button} key={item.token} disabled={disabled || busy} onClick={() => void run(async () => accept(await api!.select("recent", item.token)))}>{item.name}</button>)}</div>}
    {selection && <div className="space-y-2"><p role="status" className="text-sm">待导入 {selection.files.length} 项 · 跳过 {selection.skipped} 项</p><div className="max-h-60 space-y-2 overflow-auto">{selection.files.map(item => <div key={item.token} className="flex items-center justify-between gap-3 rounded-xl bg-white p-3 text-sm"><span className="min-w-0 break-all">{item.name} · {item.size} 字节</span><button className={button} disabled={disabled || busy} onClick={() => void run(async () => { const bytes = await api!.readFile(item.token); if (alive.current) onFile(new File([new Uint8Array(bytes)], item.name, { type: "application/octet-stream" })); })}>载入这一项</button></div>)}</div></div>}
    {error && <p role="alert" className="text-sm text-amber-950">{error}</p>}
  </div>;
}
