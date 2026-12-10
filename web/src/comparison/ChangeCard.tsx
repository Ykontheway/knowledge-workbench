import { diffLines } from "diff";
import type { LibraryIdentity } from "../library/types";
import { evidenceHash } from "../evidence/route";
import type { DiffChange, DiffDocument, DiffSide } from "./client";
export const labels = {added:"新增",modified:"修改",moved:"移动",removed:"删除",unchanged:"未变"};
const tones = {added:"bg-emerald-50 text-emerald-800",modified:"bg-amber-50 text-amber-800",moved:"bg-sky-50 text-sky-800",removed:"bg-rose-50 text-rose-800",unchanged:"bg-stone-100 text-stone-600"};
interface TextPart { readonly value:string; readonly added?:boolean; readonly removed?:boolean }
function Side({side,document,library,direction,parts}:{side:DiffSide|null;document:DiffDocument;library:LibraryIdentity;direction:"old"|"new";parts:readonly TextPart[]}){
  return <div className="min-w-0 space-y-3 rounded-xl border border-stone-200 p-4">
    <h4 className="text-sm font-semibold text-primary">{direction==="old"?"基准版本":"对照版本"}{side&&` · 段落 ${side.ordinal+1}`}</h4>
    {side?<>
      <p className="break-words text-xs leading-6 text-stone-500">{side.sectionPath.join(" / ")||"无标题段落"} · 原文范围 {side.startChar}—{side.endChar}</p>
      <pre className="whitespace-pre-wrap break-words rounded-lg bg-stone-50 p-3 font-sans text-sm leading-7 text-stone-700" aria-label={direction==="old"?"基准段落原文":"对照段落原文"}>{parts.map((part,i)=><span key={i} className={part.added?"bg-emerald-100 text-emerald-900":part.removed?"bg-rose-100 text-rose-900":""}>{part.value}</span>)}</pre>
      <a className="inline-flex rounded-lg border border-stone-200 px-3 py-2 text-xs text-primary hover:bg-stone-50" href={evidenceHash({unitId:side.unitId,documentId:side.documentId,checksum:document.checksum},library)}>打开{direction==="old"?"基准":"对照"}证据</a>
      <details className="text-xs text-stone-500"><summary className="cursor-pointer">段落版本标识</summary><p className="mt-2 break-all font-mono leading-6">知识单元 {side.unitId}<br/>内容 SHA-256 {side.contentHash}</p></details>
    </>:<p className="rounded-lg bg-stone-50 p-4 text-sm text-stone-500">此侧没有该段落</p>}
  </div>;
}
export function ChangeCard({change,oldDocument,newDocument,library}:{change:DiffChange;oldDocument:DiffDocument;newDocument:DiffDocument;library:LibraryIdentity}){
  // 行高亮只解释已分类的变更，两侧保留原文；限制细粒度计算量。
  const oldText=change.old?.text??"",newText=change.new?.text??"";
  const highlight=change.kind!=="moved"&&change.kind!=="unchanged";
  const parts=highlight&&oldText.length*newText.length<=1_000_000?diffLines(oldText,newText):[{value:oldText,removed:true},{value:newText,added:true}];
  const content=<div className="mt-4 grid gap-4 md:grid-cols-2"><Side side={change.old} document={oldDocument} library={library} direction="old" parts={highlight?parts.filter(p=>!p.added):[{value:oldText}]} /><Side side={change.new} document={newDocument} library={library} direction="new" parts={highlight?parts.filter(p=>!p.removed):[{value:newText}]} /></div>;
  return <article className="rounded-2xl border border-stone-200 bg-white p-5 sm:p-6" aria-label={`${labels[change.kind]}段落`}>
    <div className="flex flex-wrap items-start justify-between gap-3"><div><span className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${tones[change.kind]}`}>{labels[change.kind]}</span><p className="mt-3 break-all font-mono text-xs leading-6 text-stone-500">lineage · {change.lineageId}</p></div><p className="text-xs leading-6 text-stone-500">{change.kind==="moved"?"原文一致，所属章节发生变化":change.kind==="modified"?"两侧保留完整段落，变更行以颜色标识":change.kind==="unchanged"?"原文与所属章节均一致":"查看两侧的段落与证据"}</p></div>
    {change.kind==="unchanged"?<details className="mt-4 text-sm text-stone-500"><summary className="cursor-pointer">展开未变段落</summary>{content}</details>:content}
  </article>;
}
