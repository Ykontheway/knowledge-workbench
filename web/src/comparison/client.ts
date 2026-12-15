import { workbenchFetch } from "../shared/workbenchFetch";
import type { LibraryIdentity } from "../library/types";
import { readBoundedBytes } from "../shared/readBoundedBytes";
import { validUnicode } from "../shared/validation";
import { MAX_DIFF_BYTES, diffPath, validDiffReference, type DiffReference } from "./route";
import raw from "./sample.generated.json";
export type ChangeKind = "added" | "modified" | "moved" | "removed" | "unchanged";
export interface DiffDocument {readonly id:string;readonly checksum:string;readonly sourceId:string;readonly ingestedAt:string;readonly title:string}
export interface DiffSide {readonly unitId:string;readonly documentId:string;readonly lineageId:string;readonly ordinal:number;readonly startChar:number;readonly endChar:number;readonly contentHash:string;readonly text:string;readonly sectionPath:readonly string[]}
export interface DiffChange {readonly kind:ChangeKind;readonly lineageId:string;readonly old:DiffSide|null;readonly new:DiffSide|null}
export interface DiffData {readonly schemaVersion:1;readonly library:LibraryIdentity;readonly sourceId:string;readonly oldDocument:DiffDocument;readonly newDocument:DiffDocument;readonly counts:Readonly<Record<ChangeKind,number>>;readonly items:readonly DiffChange[];readonly total:number;readonly limit:number;readonly offset:number}
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const text=(v:unknown,max:number):v is string=>typeof v==="string"&&Array.from(v).length<=max&&validUnicode(v);
const count=(v:unknown):v is number=>Number.isSafeInteger(v)&&(v as number)>=0;
const uuid=(v:unknown):v is string=>typeof v==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
const hash=(v:unknown):v is string=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const date=(v:unknown)=>text(v,64)&&Number.isFinite(Date.parse(v));
export const kinds:readonly ChangeKind[]=["added","modified","moved","removed","unchanged"];
export function validateDiff(value:unknown,r:DiffReference,limit=10):DiffData {
  const bad=()=>{throw Error("diff_invalid_response");};
  if(!record(value)||value.schemaVersion!==1||!record(value.library)||!record(value.counts)||!Array.isArray(value.items)||!uuid(value.sourceId))return bad();
  const lib=value.library;
  if(lib.id!==r.libraryId||lib.mode!==r.mode||!text(lib.label,512)||!lib.label||!date(lib.capturedAt)||!count(lib.sourceCount)||!count(lib.documentCount)
    ||(r.mode==="sample"?lib.databasePath!==null:!text(lib.databasePath,4096)||!lib.databasePath)
    ||value.offset!==r.offset||value.limit!==limit||!count(value.total)||value.items.length!==Math.min(limit,Math.max(0,value.total-r.offset))
    ||kinds.some(k=>!count((value.counts as Record<string,unknown>)[k]))||Object.keys(value.counts).length!==kinds.length
    ||kinds.reduce((sum,k)=>sum+(value.counts as Record<string,number>)[k]!,0)!==value.total)return bad();
  for(const [doc,id,checksum] of [[value.oldDocument,r.oldDocumentId,r.oldChecksum],[value.newDocument,r.newDocumentId,r.newChecksum]])if(!record(doc)||doc.id!==id||doc.checksum!==checksum||doc.sourceId!==value.sourceId||!date(doc.ingestedAt)||!text(doc.title,512))return bad();
  const lineages=new Set<string>(),ids={old:new Set<string>(),new:new Set<string>()};
  const pageCounts=Object.fromEntries(kinds.map(k=>[k,0])) as Record<ChangeKind,number>;
  for(const item of value.items){
    if(!record(item)||!kinds.includes(item.kind as ChangeKind)||!uuid(item.lineageId)||lineages.has(item.lineageId))return bad();
    lineages.add(item.lineageId);pageCounts[item.kind as ChangeKind]++;
    for(const name of ["old","new"] as const){
      const side=item[name];if(side===null)continue;
      if(!record(side)||!uuid(side.unitId)||ids[name].has(side.unitId)||side.documentId!==(name==="old"?r.oldDocumentId:r.newDocumentId)||side.lineageId!==item.lineageId
        ||!count(side.ordinal)||!count(side.startChar)||!count(side.endChar)||side.endChar<=side.startChar||!hash(side.contentHash)
        ||!text(side.text,MAX_DIFF_BYTES)||Array.from(side.text).length!==side.endChar-side.startChar||!Array.isArray(side.sectionPath)||side.sectionPath.length>32||!side.sectionPath.every(p=>text(p,512)))return bad();
      ids[name].add(side.unitId);
    }
    if(item.kind==="added"?item.old!==null||item.new===null:item.kind==="removed"?item.new!==null||item.old===null:item.old===null||item.new===null)return bad();
    if(item.old!==null&&item.new!==null){
      const old=item.old as Record<string,unknown>,next=item.new as Record<string,unknown>;
      const same=old.text===next.text,sameSection=JSON.stringify(old.sectionPath)===JSON.stringify(next.sectionPath);
      if((item.kind==="modified"&&same)||(item.kind==="moved"&&(!same||sameSection))||(item.kind==="unchanged"&&(!same||!sameSection)))return bad();
    }
  }
  if(kinds.some(k=>pageCounts[k]>(value.counts as Record<string,number>)[k]!))return bad();
  return value as unknown as DiffData;
}
export async function loadDiff(r:DiffReference,preview:boolean,signal:AbortSignal,limit=10):Promise<DiffData>{
  if(!validDiffReference(r)||!Number.isInteger(limit)||limit<1||limit>100)throw Error("diff_invalid_reference");
  let value:unknown;
  if(r.mode==="sample"){
    const packet=raw.packets.find(p=>p.oldDocument.id===r.oldDocumentId&&p.newDocument.id===r.newDocumentId);
    if(!packet)throw Error("diff_http_404");
    value={...packet,limit,offset:r.offset,items:packet.items.slice(r.offset,r.offset+limit)};
  }else{
    if(preview)throw Error("diff_live_disabled");
    const response=await workbenchFetch(diffPath(r,limit),{signal,method:"GET",credentials:"omit",redirect:"error",headers:{accept:"application/json"}});
    if(!response.ok){await response.body?.cancel();throw Error(`diff_http_${response.status}`);}
    if(!response.headers.get("content-type")?.startsWith("application/json"))throw Error("diff_invalid_response");
    value=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(await readBoundedBytes(response,MAX_DIFF_BYTES)));
  }
  const data=validateDiff(value,r,limit);
  for(const item of data.items)for(const side of [item.old,item.new])if(side){
    const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(side.text));
    if(Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("")!==side.contentHash)throw Error("diff_invalid_response");
  }
  return data;
}
export function diffError(error:unknown){
  const code=error instanceof Error?error.message:"";
  if(["diff_http_404","diff_http_410"].includes(code))return "基准或对照版本已缺失，无法查看差异。请从文档列表重新选择。";
  if(code==="diff_http_409")return "资料库、文档 checksum 或来源不匹配，请重新选择同一来源的两个版本。";
  if(code==="diff_http_413")return "差异计算或段落正文超过本次读取上限，可单独打开文档核对。";
  if(code==="diff_invalid_response")return "差异响应的版本、变更分类或原文校验未通过。";
  return "差异读取未完成，请检查本机 D10 服务后重试。";
}
