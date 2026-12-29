// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { webcrypto, createHash } from "node:crypto";
import { URL as NodeURL } from "node:url";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { snapshot } from "../data";
import { SAMPLE_LIBRARY_ID, parseEvidenceRoute } from "../evidence/route";
import { documentHash, parseDocumentRoute, type DocumentReference } from "../documents/route";
import { loadEvidence } from "../evidence/client";
import { loadHistory, validateHistory, historyPath, type HistoryData, type HistoryRequest, type UnitItem } from "./client";
import { HistoryPanel } from "./HistoryPanel";
import raw from "./sample.generated.json";
const source = snapshot.sources.find(s => s.documents.length === 3)!;
const old = source.documents[0]!;
const sample: DocumentReference = { mode: "sample", documentId: old.id, checksum: old.checksum, libraryId: SAMPLE_LIBRARY_ID };
const live: DocumentReference = { ...sample, mode: "live", libraryId: "a".repeat(64) };
const request: HistoryRequest = { ...sample, resource: "versions", limit: 10, offset: 0 };
let container: HTMLDivElement, root: Root, fixture: HistoryData;
beforeEach(async () => { (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; vi.stubGlobal("crypto",webcrypto); fixture=await loadHistory(request,true,new AbortController().signal); container=document.createElement("div"); document.body.append(container); root=createRoot(container); });
afterEach(async () => { await act(async()=>root.unmount()); document.body.innerHTML=""; vi.unstubAllGlobals(); });
const json = (value: unknown, status=200) => new Response(JSON.stringify(value),{ status,headers:{"content-type":"application/json"} });
const packet = () => ({ ...fixture, library: { ...fixture.library, id: live.libraryId, mode:"live", databasePath:"中文 资料库.db" } });
async function render(reference=sample, resource: HistoryRequest["resource"]="versions",lineageId?:string) { await act(async()=>root.render(createElement(HistoryPanel,{reference,resource,lineageId,preview:false}))); }
async function settled() { await vi.waitFor(async()=>{await act(async()=>{await new Promise(done=>setTimeout(done,0));});expect(container.textContent).not.toContain("正在读取历史…");}); }
it("真实历史样例覆盖每个文档和 lineage，快照 hash 固定", async()=>{
  expect(raw.snapshotSha256).toBe(createHash("sha256").update(readFileSync(new NodeURL("../../../demo/snapshot.json",import.meta.url))).digest("hex"));
  for (const p of raw.packets) expect(validateHistory(p,{mode:"sample",libraryId:SAMPLE_LIBRARY_ID,documentId:p.documentId,checksum:p.checksum,resource:p.resource as HistoryRequest["resource"],lineageId:p.lineageId??undefined,limit:100,offset:0}).items).toHaveLength(p.total);
});
it("历史文档明确标识且每个版本链接固定 checksum，不发送网络",async()=>{
  const transport=vi.fn<typeof fetch>(); vi.stubGlobal("fetch",transport); await render(); await settled();
  expect(container.textContent).toContain("正在查看：历史版本"); expect(container.textContent).toContain(source.head_document_id);
  for (const d of source.documents) expect(container.querySelector(`a[href='${documentHash(d,{id:SAMPLE_LIBRARY_ID,mode:"sample"})}']`)).not.toBeNull();
  expect(transport).not.toHaveBeenCalled();
});
it("选择版本改变可刷新固定文档路由",async()=>{
  await render();await settled(); const select=container.querySelector("select")!;
  await act(async()=>{select.value=source.head_document_id!;select.dispatchEvent(new Event("change",{bubbles:true}));});
  expect(parseDocumentRoute(window.location.hash)).toMatchObject({documentId:source.head_document_id,kind:"detail"});
});
it("每个历史段落和 lineage 版本均能读原证据，保留真实 revision 锚点",async()=>{
  await render(sample,"units");await settled();const link=[...container.querySelectorAll<HTMLAnchorElement>("a")].find(a=>a.textContent==="查看段落证据")!;
  const route=parseEvidenceRoute(link.hash);if(route.kind!=="detail")throw Error("missing_evidence");
  const evidence=await loadEvidence(route,true,new AbortController().signal);expect(evidence.evidence.revision_ids.length).toBeGreaterThan(0);
  await render(sample,"lineage",evidence.evidence.lineage_id);await settled();expect(container.textContent).toContain("跨版本追溯");
  for(const a of [...container.querySelectorAll<HTMLAnchorElement>("a")].filter(a=>a.textContent==="查看段落证据")) {const r=parseEvidenceRoute(a.hash);if(r.kind!=="detail")throw Error("invalid_link");expect((await loadEvidence(r,true,new AbortController().signal)).evidence.lineage_id).toBe(evidence.evidence.lineage_id);}
});
it("当前过期段落与历史版本区分，回退按服务端 head 标识",async()=>{
  const units=await loadHistory({...request,resource:"units"},true,new AbortController().signal);
  const reverted={...packet(),relation:"current",headDocumentId:old.id,headReverted:true,items:fixture.items.map(i=>({...i,relation:i.documentId===old.id?"current":"historical"}))};
  vi.stubGlobal("fetch",vi.fn<typeof fetch>(async()=>json(reverted)));await render(live);await settled();expect(container.textContent).toContain("正在查看：当前版本");expect(container.textContent).toContain("当前发布来自回退");
  const current={...units,library:packet().library,relation:"current",headDocumentId:old.id,headReverted:true,items:units.items.map(i=>({...i,relation:"current",status:"stale"}))};
  vi.stubGlobal("fetch",vi.fn<typeof fetch>(async()=>json(current)));await render(live,"units");await settled();expect(container.textContent).toContain("当前版本 · 已过期");
});
it("分页在读取中隐藏前页记录，空页和上一页正常",async()=>{
  const many=Array.from({length:11},(_,i)=>({...fixture.items[0]!,documentId:`00000000-0000-0000-0000-${String(i+1).padStart(12,"0")}`,relation:"historical"}));
  const transport=vi.fn<typeof fetch>(async(url)=>{const offset=Number(new URL(String(url),"http://local").searchParams.get("offset"));return json({...packet(),total:11,offset,items:many.slice(offset,offset+10)});});vi.stubGlobal("fetch",transport);
  await render(live);await settled();expect(container.querySelectorAll("li")).toHaveLength(10);
  await act(async()=>[...container.querySelectorAll<HTMLButtonElement>("button")].find(b=>b.textContent==="下一页")!.click());await settled();expect(container.querySelectorAll("li")).toHaveLength(1);expect(container.textContent).toContain("11—11 / 11 条");
  await act(async()=>[...container.querySelectorAll<HTMLButtonElement>("button")].find(b=>b.textContent==="上一页")!.click());await settled();expect(container.querySelectorAll("li")).toHaveLength(10);
  expect((await loadHistory({...request,offset:100},true,new AbortController().signal)).items).toEqual([]);
});
it("本机请求绑定库和文档且省略浏览器凭据",async()=>{
  const transport=vi.fn<typeof fetch>(async()=>json(packet()));vi.stubGlobal("fetch",transport);await render(live);await settled();
  expect(transport.mock.calls[0]?.[0]).toBe(historyPath({...request,...live}));expect(transport.mock.calls[0]?.[1]).toMatchObject({credentials:"omit",redirect:"error",method:"GET"});
});
it("错误身份、source、当前标识和状态组合被拒绝",async()=>{
  for(const value of [{...fixture,checksum:"0".repeat(64)},{...fixture,library:{...fixture.library,id:"b".repeat(64)}},{...fixture,items:[{...fixture.items[0]!,sourceId:"bad"},...fixture.items.slice(1)]},{...fixture,relation:"current"},{...fixture,total:100}]) expect(()=>validateHistory(value,request)).toThrow();
  const u=await loadHistory({...request,resource:"units"},true,new AbortController().signal);expect(()=>validateHistory({...u,items:u.items.map(i=>({...i,status:"active"}))},{...request,resource:"units"})).toThrow();
  const first=u.items[0] as UnitItem;expect(()=>validateHistory({...u,resource:"lineage",lineageId:first.lineageId},{...request,resource:"lineage",lineageId:first.lineageId})).toThrow();
});
it("读取失败可重试，失败不保留版本入口",async()=>{
  const transport=vi.fn<typeof fetch>().mockResolvedValueOnce(json({},409)).mockResolvedValueOnce(json(packet()));vi.stubGlobal("fetch",transport);await render(live);await settled();expect(container.querySelector("[role=alert]")?.textContent).toContain("已变化");expect(container.querySelector("select")).toBeNull();
  await act(async()=>[...container.querySelectorAll<HTMLButtonElement>("button")].find(b=>b.textContent==="重试历史读取")!.click());await settled();expect(container.querySelector("select")).not.toBeNull();
});
it("模式切换阻止晚到本机历史覆盖公开样例",async()=>{
  let finish!:(v:Response)=>void;vi.stubGlobal("fetch",vi.fn<typeof fetch>(()=>new Promise(done=>{finish=done;})));await render(live);await render(sample);await settled();await act(async()=>finish(json(packet())));expect(container.textContent).toContain("历史版本");expect(container.textContent).not.toContain("中文 资料库.db");
});
it("公开模式拒绝本机历史读取且不发请求",async()=>{
  const transport=vi.fn<typeof fetch>();vi.stubGlobal("fetch",transport);await expect(loadHistory({...request,...live},true,new AbortController().signal)).rejects.toThrow("history_live_disabled");expect(transport).not.toHaveBeenCalled();
});
it("跨模式引用、任意分页和非 lineage 参数被拒绝",async()=>{
  for(const r of [{...request,libraryId:"bad"},{...request,limit:101},{...request,offset:-1},{...request,lineageId:old.id},{...request,resource:"lineage" as const}]) await expect(loadHistory(r,true,new AbortController().signal)).rejects.toThrow("history_invalid_reference");
});
