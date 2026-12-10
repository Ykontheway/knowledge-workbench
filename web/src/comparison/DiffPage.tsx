import { useEffect,useState } from "react";
import { ArrowLeft,GitCompareArrows,RefreshCw } from "lucide-react";
import { libraryHash } from "../library/route";
import { documentHash } from "../documents/route";
import { diffHash,type DiffRoute,type DiffReference } from "./route";
import { loadDiff,diffError,kinds,type DiffData } from "./client";
import { ChangeCard,labels } from "./ChangeCard";
const button="inline-flex items-center justify-center gap-2 rounded-xl border border-stone-200 bg-white px-4 py-2.5 text-sm text-primary hover:bg-stone-50 disabled:opacity-50";
export function DiffPage({route,preview}:{route:DiffRoute;preview:boolean}){
  if(route.kind==="invalid"||(preview&&route.mode==="live"))return <div role="alert" className="rounded-2xl bg-amber-50 p-6 text-sm">差异入口不可用，请从文档历史版本重新选择。<a href={libraryHash()} className="ml-3 underline">返回公开资料库</a></div>;
  return <Reader key={`${route.mode}:${route.libraryId}:${route.oldDocumentId}:${route.oldChecksum}:${route.newDocumentId}:${route.newChecksum}:${route.offset}`} reference={route} preview={preview}/>;
}
function Reader({reference,preview}:{reference:DiffReference;preview:boolean}){
  const [reload,setReload]=useState(0),[state,setState]=useState<{data?:DiffData;error?:string}>({});
  const data=state.data,loading=!data&&!state.error;
  const library={id:reference.libraryId,mode:reference.mode},old={id:reference.oldDocumentId,checksum:reference.oldChecksum},next={id:reference.newDocumentId,checksum:reference.newChecksum};
  useEffect(()=>{
    const controller=new AbortController();let disposed=false;
    const timer=setTimeout(()=>controller.abort(),15000);setState({});
    void loadDiff(reference,preview,controller.signal).then(data=>{if(!disposed&&!controller.signal.aborted)setState({data});}).catch(error=>{if(!disposed)setState({error:diffError(error)});}).finally(()=>clearTimeout(timer));
    return()=>{disposed=true;controller.abort();clearTimeout(timer);};
  },[reference,preview,reload]);
  return <div className="mx-auto max-w-6xl space-y-6">
    <section className="space-y-5 rounded-3xl border border-stone-200 bg-white p-6 sm:p-8">
      <a href={documentHash(next,library)} className="inline-flex items-center gap-2 text-sm text-stone-500 underline"><ArrowLeft size={15}/>返回文档历史版本</a>
      <div className="flex flex-wrap items-start justify-between gap-4"><h2 className="flex items-center gap-3 text-3xl font-semibold text-primary"><GitCompareArrows className="text-accent" size={26}/>版本差异</h2><span className="rounded-full bg-blue-50 px-3 py-1.5 text-xs text-blue-800">{reference.mode==="sample"?"公开样例 · 固定差异":"本机文档 · 只读比较"}</span></div>
      <p className="text-sm leading-7 text-stone-600">从基准版本到对照版本查看增删改。比较固定两个文档及其 checksum，资料更新后保留同一比较方向。</p>
      <div className="flex flex-wrap gap-3"><a className={button} href={diffHash(next,old,library)}>交换比较方向</a><button className={button} disabled={loading} onClick={()=>setReload(v=>v+1)}><RefreshCw size={15}/>{loading?"正在读取":"重新核对差异"}</button></div>
      <div className="grid gap-4 sm:grid-cols-2">{[["基准版本",old],["对照版本",next]].map(([label,doc])=>{const d=doc as typeof old;return <div key={String(label)} className="min-w-0 rounded-xl bg-bg-paper p-4 text-sm"><strong>{String(label)}</strong><p className="mt-2 break-all font-mono text-xs leading-6 text-stone-500">文档 {d.id}<br/>checksum {d.checksum}</p><a className="mt-2 inline-flex text-xs text-primary underline" href={documentHash(d,library)}>打开{String(label)}文档</a></div>;})}</div>
    </section>
    {loading&&<p role="status" className="rounded-2xl border border-stone-200 bg-white p-8 text-sm text-stone-500">正在读取版本差异…</p>}
    {state.error&&<div role="alert" className="space-y-4 rounded-2xl bg-amber-50 p-6 text-sm leading-7"><strong>差异读取失败</strong><p>{state.error}</p><button className={button} onClick={()=>setReload(v=>v+1)}>重试差异读取</button><a className={`${button} ml-3`} href={libraryHash({mode:reference.mode,resource:"documents"})}>重新选择文档</a></div>}
    {data&&<>
      <section aria-label="差异概览" className="space-y-5 rounded-2xl border border-stone-200 bg-white p-6 sm:p-8">
        <h3 className="break-words text-xl font-semibold text-primary">{data.newDocument.title}</h3><p className="text-xs leading-6 text-stone-500">{data.library.label} · 来源 {data.sourceId} · 全部 {data.total} 个段落记录</p>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5">{kinds.map(k=><div key={k} className="rounded-xl bg-stone-50 p-4"><dt className="text-xs text-stone-500">{labels[k]}</dt><dd className="mt-2 text-2xl font-semibold text-primary">{data.counts[k]}</dd></div>)}</dl>
        {data.counts.added+data.counts.modified+data.counts.moved+data.counts.removed===0?<p role="status" className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800">两个版本没有段落变更。未变段落可展开核对。</p>:<p className="text-xs leading-6 text-stone-500">绿色标识新增行，红色标识删除行；修改同时展示两侧原文。移动表示章节变化，段落顺序变化本身不算移动。</p>}
      </section>
      <section aria-label="差异段落列表" className="space-y-4">{data.items.length?data.items.map(c=><ChangeCard key={c.lineageId} change={c} oldDocument={data.oldDocument} newDocument={data.newDocument} library={data.library}/>):<p role="status" className="rounded-xl bg-white p-6 text-sm text-stone-500">此页没有差异记录，请返回上一页。</p>}</section>
      <nav aria-label="差异分页" className="flex flex-wrap items-center gap-3 text-sm"><a className={`${button} ${reference.offset===0?"pointer-events-none opacity-50":""}`} aria-disabled={reference.offset===0} href={diffHash(old,next,library,Math.max(0,reference.offset-10))}>上一页</a><span className="text-stone-500">{data.total?Math.min(reference.offset+1,data.total):0}—{Math.min(reference.offset+10,data.total)} / {data.total} 条</span><a className={`${button} ${reference.offset+10>=data.total||reference.offset+10>100000?"pointer-events-none opacity-50":""}`} aria-disabled={reference.offset+10>=data.total||reference.offset+10>100000} href={diffHash(old,next,library,Math.min(100000,reference.offset+10))}>下一页</a></nav>
    </>}
  </div>;
}
