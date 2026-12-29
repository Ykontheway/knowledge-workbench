// @vitest-environment jsdom
import { act,createElement } from "react";
import { createRoot,type Root } from "react-dom/client";
import { webcrypto,createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { URL as NodeURL } from "node:url";
import { afterEach,beforeEach,expect,it,vi } from "vitest";
import { DiffPage } from "./DiffPage";
import { loadDiff,validateDiff } from "./client";
import { diffHash,diffPath,parseDiffRoute,type DiffReference } from "./route";
import { parseEvidenceRoute } from "../evidence/route";
import { loadEvidence } from "../evidence/client";
import { parseHashRoute } from "../management/route";
import { snapshot } from "../data";
import raw from "./sample.generated.json";
const fixture=raw.packets.find(p=>p.counts.added===2&&p.counts.moved===1)!;
const sample:DiffReference={mode:"sample",libraryId:fixture.library.id,oldDocumentId:fixture.oldDocument.id,newDocumentId:fixture.newDocument.id,oldChecksum:fixture.oldDocument.checksum,newChecksum:fixture.newDocument.checksum,offset:0};
const live:DiffReference={...sample,mode:"live",libraryId:"a".repeat(64)};
let container:HTMLDivElement,root:Root;
beforeEach(()=>{(globalThis as {IS_REACT_ACT_ENVIRONMENT?:boolean}).IS_REACT_ACT_ENVIRONMENT=true;vi.stubGlobal("crypto",webcrypto);container=document.createElement("div");document.body.append(container);root=createRoot(container);});
afterEach(async()=>{await act(async()=>root.unmount());document.body.innerHTML="";vi.unstubAllGlobals();});
const packet=()=>({...fixture,limit:10,library:{...fixture.library,id:live.libraryId,mode:"live",databasePath:"中文 资料库.db"}});
const json=(v:unknown,status=200)=>new Response(JSON.stringify(v),{status,headers:{"content-type":"application/json"}});
async function render(reference=sample){await act(async()=>root.render(createElement(DiffPage,{route:{view:"comparison",kind:"detail",...reference},preview:false})));}
async function settled(){for(let i=0;i<30;i++){await act(async()=>{await new Promise(done=>setTimeout(done,10));});if(!container.textContent?.includes("正在读取版本差异…"))break;}expect(container.textContent).not.toContain("正在读取版本差异…");}
it("样例来自固定快照且已知增删改移动数量一致",async()=>{
  expect(raw.snapshotSha256).toBe(createHash("sha256").update(readFileSync(new NodeURL("../../../demo/snapshot.json",import.meta.url))).digest("hex"));
  for(const p of raw.packets){const r={...sample,oldDocumentId:p.oldDocument.id,newDocumentId:p.newDocument.id,oldChecksum:p.oldDocument.checksum,newChecksum:p.newDocument.checksum};expect((await loadDiff(r,true,new AbortController().signal,100)).items).toHaveLength(p.total);}
  for(const source of snapshot.sources)for(const expected of source.diffs){const actual=raw.packets.find(p=>p.oldDocument.id===expected.from_document_id&&p.newDocument.id===expected.to_document_id)!;expect(actual.counts).toEqual(expected.counts);}
});
it("五类差异展示两侧完整原文，行高亮不改变内容",async()=>{
  const transport=vi.fn<typeof fetch>();vi.stubGlobal("fetch",transport);await render();await settled();
  expect(container.textContent).toContain("版本差异");expect(container.querySelectorAll("article")).toHaveLength(10);
  fixture.items.forEach((item,i)=>{const card=container.querySelectorAll("article")[i]!;expect(card.querySelector("pre[aria-label=基准段落原文]")?.textContent??null).toBe(item.old?.text??null);expect(card.querySelector("pre[aria-label=对照段落原文]")?.textContent??null).toBe(item.new?.text??null);});
  expect(container.querySelector("article[aria-label=修改段落] pre span.bg-rose-100")).not.toBeNull();expect(container.querySelector("article[aria-label=修改段落] pre span.bg-emerald-100")).not.toBeNull();expect(container.textContent).toContain("所属章节发生变化");expect(transport).not.toHaveBeenCalled();
});
it("基准和对照证据入口固定原文与真实版本锚点",async()=>{
  await render();await settled();
  for(const link of [...container.querySelectorAll<HTMLAnchorElement>("article a")]){const r=parseEvidenceRoute(link.hash);if(r.kind!=="detail")throw Error("missing_reference");const e=await loadEvidence(r,true,new AbortController().signal);expect(e.evidence.revision_ids.length).toBeGreaterThan(0);expect([sample.oldDocumentId,sample.newDocumentId]).toContain(e.evidence.document_id);}
});
it("交换比较方向固定互换两个版本和 checksum，增删相反",async()=>{
  await render();await settled();const a=[...container.querySelectorAll<HTMLAnchorElement>("a")].find(a=>a.textContent==="交换比较方向")!;const r=parseDiffRoute(a.hash);expect(r).toMatchObject({oldDocumentId:sample.newDocumentId,newDocumentId:sample.oldDocumentId,oldChecksum:sample.newChecksum,newChecksum:sample.oldChecksum,offset:0});
  if(r.kind!=="detail")throw Error("invalid_swap");const swapped=await loadDiff(r,true,new AbortController().signal);expect(swapped.counts.added).toBe(fixture.counts.removed);expect(swapped.counts.removed).toBe(fixture.counts.added);
});
it("同版本显示无变更，未变段落可展开",async()=>{
  await render({...sample,newDocumentId:sample.oldDocumentId,newChecksum:sample.oldChecksum});await settled();expect(container.textContent).toContain("两个版本没有段落变更");expect(container.querySelector("article details")).not.toBeNull();
});
it("分页保留两个版本和方向，空页有提示",async()=>{
  await render({...sample,offset:100});await settled();expect(container.textContent).toContain("此页没有差异记录");const previous=container.querySelector<HTMLAnchorElement>("nav[aria-label=差异分页] a")!;expect(parseDiffRoute(previous.hash)).toMatchObject({...sample,offset:90});
  const first=await loadDiff(sample,true,new AbortController().signal,1),second=await loadDiff({...sample,offset:1},true,new AbortController().signal,1);expect(first.items[0]?.lineageId).not.toBe(second.items[0]?.lineageId);
});
it("真实 GET 绑定两个 checksum 与库，省略浏览器凭据",async()=>{
  const transport=vi.fn<typeof fetch>(async()=>json(packet()));vi.stubGlobal("fetch",transport);await render(live);await settled();expect(transport.mock.calls[0]?.[0]).toBe(diffPath(live));expect(transport.mock.calls[0]?.[1]).toMatchObject({method:"GET",credentials:"omit",redirect:"error"});
});
it("缺失版本显示明确错误并可重试，不保留旧原文",async()=>{
  const transport=vi.fn<typeof fetch>().mockResolvedValueOnce(json({},404)).mockResolvedValueOnce(json(packet()));vi.stubGlobal("fetch",transport);await render(live);await settled();expect(container.querySelector("[role=alert]")?.textContent).toContain("版本已缺失");expect(container.querySelector("article")).toBeNull();
  await act(async()=>[...container.querySelectorAll<HTMLButtonElement>("button")].find(b=>b.textContent==="重试差异读取")!.click());await settled();expect(container.querySelector("article")).not.toBeNull();
});
it("身份、方向、数量、变更分类和 lineage 校验拒绝错响应",()=>{
  const good={...fixture,limit:10};expect(validateDiff(good,sample).total).toBe(10);
  for(const v of [{...good,library:{...good.library,id:"bad"}},{...good,oldDocument:good.newDocument},{...good,sourceId:"bad"},{...good,total:100},{...good,items:good.items.map(i=>({...i,kind:"removed"}))},{...good,items:good.items.map(i=>({...i,lineageId:"bad"}))}])expect(()=>validateDiff(v,sample)).toThrow();
});
it("原文内容 hash 不一致不能显示，HTML 不执行",async()=>{
  const data=packet(),index=data.items.findIndex(i=>i.kind==="modified"),change=data.items[index]!,side=change.new!;
  const body='<script>secret()</script><img src=x onerror=alert(1)>中文🧪\n';const checksum=createHash("sha256").update(body).digest("hex");
  const value={...data,items:data.items.map((c,i)=>i===index?{...c,new:{...side,text:body,endChar:side.startChar+Array.from(body).length,contentHash:checksum}}:c)};
  vi.stubGlobal("fetch",vi.fn<typeof fetch>(async()=>json(value)));await render(live);await settled();expect(container.querySelector("script,img")).toBeNull();expect(container.querySelector("article[aria-label=修改段落] pre[aria-label=对照段落原文]")?.textContent).toBe(body);
  vi.stubGlobal("fetch",vi.fn<typeof fetch>(async()=>json({...value,items:value.items.map((c,i)=>i===index?{...c,new:{...c.new!,contentHash:"0".repeat(64)}}:c)})));await expect(loadDiff(live,false,new AbortController().signal)).rejects.toThrow("diff_invalid_response");
});
it("模式切换后晚到的本机差异不覆盖样例",async()=>{
  let finish!:(v:Response)=>void;vi.stubGlobal("fetch",vi.fn<typeof fetch>(()=>new Promise(done=>{finish=done;})));await render(live);await render(sample);await settled();await act(async()=>finish(json({...packet(),newDocument:{...packet().newDocument,title:"晚到私有资料"}})));expect(container.textContent).not.toContain("晚到私有资料");expect(container.textContent).toContain("公开样例");
});
it("路由拒绝缺失、重复、未知与跨模式参数，公开禁止本机读取",async()=>{
  const hash=diffHash(fixture.oldDocument,fixture.newDocument,{id:fixture.library.id,mode:"sample"});expect(parseHashRoute(hash)).toMatchObject({view:"comparison",kind:"detail",...sample});
  for(const h of [hash+"&offset=0",hash+"&database=private",hash.replace("mode=sample","mode=live"),hash.replace("offset=0","offset=-1"),"#compare/"+sample.newDocumentId])expect(parseDiffRoute(h).kind).toBe("invalid");
  const transport=vi.fn<typeof fetch>();vi.stubGlobal("fetch",transport);await expect(loadDiff(live,true,new AbortController().signal)).rejects.toThrow("diff_live_disabled");expect(transport).not.toHaveBeenCalled();
});
