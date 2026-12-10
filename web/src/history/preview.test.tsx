// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { webcrypto } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { snapshot } from "../data";
import { documentHash } from "../documents/route";
import { SAMPLE_LIBRARY_ID } from "../evidence/route";
vi.mock("../preview",async()=>({...await vi.importActual<typeof import("../preview")>("../preview"),isReplayPreview:()=>true}));
import App from "../App";
let container:HTMLDivElement, root:Root;
const source=snapshot.sources.find(s=>s.documents.length===3)!, old=source.documents[0]!;
beforeEach(()=>{(globalThis as {IS_REACT_ACT_ENVIRONMENT?:boolean}).IS_REACT_ACT_ENVIRONMENT=true;vi.stubGlobal("crypto",webcrypto);container=document.createElement("div");document.body.append(container);root=createRoot(container);});
afterEach(async()=>{await act(async()=>root.unmount());document.body.innerHTML="";vi.unstubAllGlobals();});
async function settled(){await vi.waitFor(async()=>{await act(async()=>{await new Promise(done=>setTimeout(done,0));});expect(container.querySelectorAll("[role=status]")).toHaveLength(0);});}
async function navigate(hash:string){await act(async()=>{window.location.hash=hash;window.dispatchEvent(new HashChangeEvent("hashchange"));});await settled();}
it("公开 App 版本选择→段落证据→lineage→旧文档可往返，无本机请求",async()=>{
  const transport=vi.fn<typeof fetch>();vi.stubGlobal("fetch",transport);window.history.replaceState(null,"",documentHash(old,{mode:"sample",id:SAMPLE_LIBRARY_ID}));
  await act(async()=>root.render(createElement(App)));await settled();expect(container.textContent).toContain("正在查看：历史版本");
  const select=container.querySelector<HTMLSelectElement>("select[aria-label='选择文档版本']")!;await act(async()=>{select.value=source.head_document_id!;select.dispatchEvent(new Event("change",{bubbles:true}));window.dispatchEvent(new HashChangeEvent("hashchange"));});await settled();expect(container.textContent).toContain("正在查看：当前版本");
  const evidence=[...container.querySelectorAll<HTMLAnchorElement>("a")].find(a=>a.textContent==="查看段落证据")!;await navigate(evidence.hash);expect(container.textContent).toContain("跨版本追溯");expect(container.querySelector("pre")).not.toBeNull();
  const historical=[...container.querySelectorAll<HTMLAnchorElement>("a")].find(a=>a.textContent?.startsWith("查看此文档")&&a.hash.includes(old.id))!;expect(historical).toBeDefined();await navigate(historical.hash);expect(container.textContent).toContain("正在查看：历史版本");expect(container.querySelector("pre")?.textContent).toBe(old.content);
  expect(transport).not.toHaveBeenCalled();expect(container.querySelector("input[type=file],textarea")).toBeNull();
});
it("公开 App 本机文档及证据入口阻断，历史也不发请求",async()=>{
  const transport=vi.fn<typeof fetch>();vi.stubGlobal("fetch",transport);window.history.replaceState(null,"",documentHash(old,{mode:"live",id:"a".repeat(64)}));await act(async()=>root.render(createElement(App)));expect(container.textContent).toContain("此入口不在预览范围");expect(container.querySelector("select")).toBeNull();expect(transport).not.toHaveBeenCalled();
});
